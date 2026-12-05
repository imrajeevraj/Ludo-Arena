import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import {
  AIDecisionEngine,
  isExpertStrategyRegistered,
  registerExpertStrategy
} from '../../../app/core/ai/engine/ai-decision-engine';
import {
  AISearchWorkerRequest,
  AISearchWorkerResponse
} from '../../../app/core/ai/models/ai.models';
import {
  AIDecisionService,
  WorkerPortLike
} from '../../../app/core/ai/services/ai-decision.service';
import {
  bindAISearchWorkerScope,
  handleAISearchWorkerMessage,
  resetWorkerCancellationState
} from '../../../app/core/ai/workers/ai-search.worker';
import { GameEngine } from '../../../app/core/engine/game-engine';

describe('P03.8 & Section 8 — AI Session Isolation, Worker Resilience & Stale Decision Rejection', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetWorkerCancellationState();
    const loader = new AIDecisionService();
    await loader.loadAdvancedSearch();
    await loader.loadExpertStrategy();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('never mutates live GameEngine or consumes DiceProbabilityService live RNG during AI search', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;

    let liveRngCalls = 0;
    app.diceService.setRandomSource(() => {
      liveRngCalls++;
      return 0.5;
    });

    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [4, 15, 29, 44], finished: 0, captured: 1 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [7, 22, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [4, 15, 29, 44];
    engine.players[0].captured = 1;
    engine.players[1].tokens = [7, 22, -1, -1];
    engine.dice = 5;
    engine.phase = 'SELECTING_TOKEN';

    const beforeSnapshot = JSON.stringify({
      players: engine.players,
      currentPlayerIndex: engine.currentPlayerIndex,
      phase: engine.phase,
      dice: engine.dice,
      consecutiveSixes: engine.consecutiveSixes,
      ranking: engine.ranking,
      history: engine.history
    });

    for (const diff of ['easy', 'medium', 'hard', 'expert'] as const) {
      const move = app.botPlayer.chooseMove(engine, diff, { simulationSeed: 1234 });
      expect([0, 1, 2, 3]).toContain(move);
    }

    expect(liveRngCalls).toBe(0);
    const afterSnapshot = JSON.stringify({
      players: engine.players,
      currentPlayerIndex: engine.currentPlayerIndex,
      phase: engine.phase,
      dice: engine.dice,
      consecutiveSixes: engine.consecutiveSixes,
      ranking: engine.ranking,
      history: engine.history
    });
    expect(afterSnapshot).toBe(beforeSnapshot);
  });

  it('rejects stale AI decisions across sessionId, revision, sessionEpoch, turnId, player, or phase changes', () => {
    const service = new AIDecisionService();
    service.setDeterministicSeed(12345);
    service.setRandomSource(() => 0.25);

    expect(service.createDecisionContext(null as unknown as GameEngine, 'hard')).toBeNull();

    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [5, 20, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [10, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [5, 20, -1, -1];
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    const ctx = service.createDecisionContext(engine, 'hard', {
      sessionId: 'sess-alpha',
      expectedRevision: 4,
      turnId: 12,
      sessionEpoch: 3
    })!;
    service.setRandomSource(null);
    const ctxFromSeed = service.createDecisionContext(engine, 'hard')!;
    expect(ctxFromSeed.simulationSeed).toBeGreaterThan(0);
    service.setDeterministicSeed(null);

    const decision = service.decideSync(ctx);

    const validLive = {
      engine,
      sessionId: 'sess-alpha',
      revision: 4,
      turnId: 12,
      sessionEpoch: 3
    };
    expect(service.validateDecisionForLiveSession(null, ctx, validLive)).toBe(false);
    expect(service.validateDecisionForLiveSession(decision, ctx, validLive)).toBe(true);
    expect(
      service.validateDecisionForLiveSession(decision, ctx, { ...validLive, sessionId: 'sess-beta' })
    ).toBe(false);
    expect(
      service.validateDecisionForLiveSession(decision, ctx, { ...validLive, revision: 5 })
    ).toBe(false);
    expect(
      service.validateDecisionForLiveSession(decision, ctx, { ...validLive, sessionEpoch: 4 })
    ).toBe(false);
    expect(
      service.validateDecisionForLiveSession(decision, ctx, { ...validLive, turnId: 13 })
    ).toBe(false);

    engine.phase = 'WAITING_FOR_ROLL';
    expect(service.validateDecisionForLiveSession(decision, ctx, validLive)).toBe(false);
    engine.phase = 'SELECTING_TOKEN';

    engine.dice = 6;
    expect(service.validateDecisionForLiveSession(decision, ctx, validLive)).toBe(false);
    engine.dice = 3;

    engine.currentPlayerIndex = 1;
    expect(service.validateDecisionForLiveSession(decision, ctx, validLive)).toBe(false);
  });

  it('handles worker execution, worker scope binding, worker errors, worker cancellation, and security validation cleanly', async () => {
    const service = new AIDecisionService();
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [5, 20, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [10, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [5, 20, -1, -1];
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    const ctx = service.createDecisionContext(engine, 'expert')!;

    // 1. Direct worker message handler & scope binding validation
    expect(handleAISearchWorkerMessage(null)).toBeNull();
    expect(handleAISearchWorkerMessage({ requestId: 'bad' })).toBeNull();
    const polluted = JSON.parse('{"type":"COMPUTE_DECISION","requestId":1,"__proto__":{"bad":1}}');
    expect(handleAISearchWorkerMessage(polluted)?.type).toBe('DECISION_ERROR');
    expect(
      handleAISearchWorkerMessage({ type: 'UNKNOWN' as 'COMPUTE_DECISION', requestId: 2 })?.type
    ).toBe('DECISION_ERROR');

    let postedFromScope: unknown = null;
    let boundListener: ((ev: MessageEvent) => void) | null = null;
    bindAISearchWorkerScope({
      postMessage: msg => {
        postedFromScope = msg;
      },
      addEventListener: (_type, listener) => {
        boundListener = listener;
      }
    });
    expect(boundListener).not.toBeNull();
    boundListener!({
      data: { type: 'COMPUTE_DECISION', requestId: 5, context: ctx }
    } as MessageEvent);
    expect((postedFromScope as AISearchWorkerResponse)?.type).toBe('DECISION_RESULT');

    // 2. Worker cancellation message
    expect(handleAISearchWorkerMessage({ type: 'CANCEL_SEARCH', requestId: 10 })).toBeNull();
    const cancelledWorkerRes = handleAISearchWorkerMessage({
      type: 'COMPUTE_DECISION',
      requestId: 9,
      context: ctx
    });
    expect(cancelledWorkerRes?.decision?.fallbackUsed).toBe(true);
    expect(cancelledWorkerRes?.decision?.fallbackReason).toBe('SEARCH_CANCELLED');
    resetWorkerCancellationState();

    // 3. Simulated failing Worker Port falls back deterministically to main-thread legal move
    const failingWorkerPort: WorkerPortLike = {
      onmessage: null,
      onerror: null,
      postMessage(_msg: AISearchWorkerRequest) {
        setTimeout(() => {
          this.onerror?.({ message: 'Simulated Worker Crash' } as ErrorEvent);
        }, 1);
      },
      terminate() {}
    };
    service.setWorkerFactory(() => failingWorkerPort);
    const recoveredDecision = await service.decideAsync(ctx, { preferWorker: true });
    expect(recoveredDecision).not.toBeNull();
    expect([0, 1]).toContain(recoveredDecision!.tokenIndex);

    // 4. Simulated responsive Worker Port returns worker result
    const goodWorkerPort: WorkerPortLike = {
      onmessage: null,
      onerror: null,
      postMessage(msg: AISearchWorkerRequest) {
        const res = handleAISearchWorkerMessage(msg);
        if (res) {
          setTimeout(() => {
            this.onmessage?.({ data: res } as MessageEvent<AISearchWorkerResponse>);
          }, 1);
        }
      },
      terminate() {}
    };
    service.setWorkerFactory(() => goodWorkerPort);
    const workerDecision = await service.decideAsync(ctx, { preferWorker: true });
    expect(workerDecision).not.toBeNull();
    expect([0, 1]).toContain(workerDecision!.tokenIndex);

    // 5. Worker factory returning null falls back cleanly
    service.setWorkerFactory(() => null);
    const nullPortDecision = await service.decideAsync(ctx, { preferWorker: true });
    expect(nullPortDecision).not.toBeNull();

    // 6. AIDecisionEngine security guards against prototype pollution, invalid snapshot, & invalid difficulty
    const aiEngine = new AIDecisionEngine();
    const pollutedCtx = JSON.parse('{"__proto__":{"polluted":true}}');
    expect(aiEngine.decide(pollutedCtx).tokenIndex).toBe(-1);

    // Expert not loaded -> deterministic Hard fallback with explicit reason; then lazy load succeeds
    registerExpertStrategy(null);
    const unloaded = aiEngine.decide({ ...ctx, difficulty: 'expert' });
    expect(unloaded.fallbackReason).toBe('EXPERT_STRATEGY_NOT_LOADED');
    expect([0, 1]).toContain(unloaded.tokenIndex);
    expect(isExpertStrategyRegistered()).toBe(false);
    await service.loadExpertStrategy();
    expect(isExpertStrategyRegistered()).toBe(true);
    await service.loadExpertStrategy(); // idempotent
    expect(aiEngine.decide({ ...ctx, difficulty: 'expert' }).strategy).toBe('expert-hybrid-expectimax-mc');
    expect(
      aiEngine.decide({ ...ctx, dice: 9 as 6 }).fallbackReason
    ).toBe('INVALID_SNAPSHOT_OR_DICE');
    expect(
      aiEngine.decide(ctx, () => true).fallbackReason
    ).toBe('SEARCH_CANCELLED');

    const invalidDiffDecision = aiEngine.decide({
      ...ctx,
      difficulty: 'grandmaster' as 'hard'
    });
    expect([0, 1]).toContain(invalidDiffDecision.tokenIndex);
    expect(invalidDiffDecision.fallbackUsed).toBe(true);
    expect(invalidDiffDecision.fallbackReason).toBe('INVALID_DIFFICULTY_DEFAULTED_TO_MEDIUM');

    service.ngOnDestroy();
  });
});


