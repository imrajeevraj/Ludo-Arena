import { beforeAll, describe, expect, it } from 'vitest';
import { getLookaheadProvider, registerLookaheadProvider } from '../engine/lookahead-registry';
import { GameEngine } from '../../engine/game-engine';
import { AIDecisionService } from '../services/ai-decision.service';
import { HardStrategy } from './hard.strategy';

describe('P03.6 — HardStrategy Probability-Aware Threat Evasion & Expectimax Lookahead', () => {
  const service = new AIDecisionService();
  const strategy = new HardStrategy();

  beforeAll(async () => {
    await service.loadAdvancedSearch();
  });

  it('handles 0 legal moves, 1 legal move, and escapes an immediate opponent capture threat on a high-progress token', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Red Bot', color: 'red', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Blue', color: 'blue', type: 'human', tokens: [5, 19, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    // 0 legal moves
    expect(strategy.decide(service.createDecisionContext(engine, 'hard')!, performance.now()).tokenIndex).toBe(-1);

    // 1 legal move
    engine.players[0].tokens = [10, -1, -1, -1];
    expect(strategy.decide(service.createDecisionContext(engine, 'hard')!, performance.now()).tokenIndex).toBe(0);

    // 2 legal moves: escape danger into home lane vs vacate safe square
    engine.players[0].tokens = [46, 8, -1, -1];
    engine.players[1].tokens = [5, 19, -1, -1];
    engine.dice = 6;

    const ctx = service.createDecisionContext(engine, 'hard')!;
    const decision = strategy.decide(ctx, performance.now());
    expect(decision.tokenIndex).toBe(0);
    expect(decision.simulatedNodes).toBeGreaterThan(2);
    expect(decision.fallbackUsed).toBe(false);
  });

  it('prefers capturing a leading opponent near completion over capturing an early opponent token', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Red Bot', color: 'red', type: 'computer', tokens: [7, 24, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [49, 57, 57, -1], finished: 2, captured: 0 },
      { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [1, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [7, 24, -1, -1];
    engine.players[1].tokens = [49, 57, 57, -1];
    engine.players[1].finished = 2;
    engine.players[2].tokens = [1, -1, -1, -1];
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    const ctx = service.createDecisionContext(engine, 'hard')!;
    const decision = strategy.decide(ctx, performance.now());
    expect(decision.tokenIndex).toBe(0);
  });

  it('enforces search budget fallback cleanly when node limit or cancellation triggers', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Red Bot', color: 'red', type: 'computer', tokens: [5, 15, 25, 35], finished: 0, captured: 0 },
      { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [2, 12, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [5, 15, 25, 35];
    engine.players[1].tokens = [2, 12, -1, -1];
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    const tightCtx = service.createDecisionContext(engine, 'hard', {
      searchBudget: { maxSimulatedNodes: 5, maxTimeMs: 50, maxDepthPly: 2 }
    })!;
    const fallbackDecision = strategy.decide(tightCtx, performance.now());
    expect([0, 1, 2, 3]).toContain(fallbackDecision.tokenIndex);
    expect(fallbackDecision.fallbackUsed).toBe(true);
    expect(fallbackDecision.fallbackReason).toBe('SEARCH_BUDGET_EXCEEDED');

    const cancelledDecision = strategy.decide(tightCtx, performance.now(), () => true);
    expect([0, 1, 2, 3]).toContain(cancelledDecision.tokenIndex);
    expect(cancelledDecision.fallbackUsed).toBe(true);
    expect(cancelledDecision.fallbackReason).toBe('SEARCH_CANCELLED');

    const prevProvider = getLookaheadProvider();
    try {
      registerLookaheadProvider(null);
      const unloadedDecision = strategy.decide(tightCtx, performance.now());
      expect([0, 1, 2, 3]).toContain(unloadedDecision.tokenIndex);
      expect(unloadedDecision.fallbackUsed).toBe(true);
      expect(unloadedDecision.fallbackReason).toBe('LOOKAHEAD_NOT_LOADED');
    } finally {
      registerLookaheadProvider(prevProvider);
    }
  });
});

