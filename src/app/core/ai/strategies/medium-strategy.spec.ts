import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { AIDecisionService } from '../services/ai-decision.service';
import { MediumStrategy } from './medium.strategy';

describe('P03.6 — MediumStrategy Multi-Factor Tactical Behavior', () => {
  const service = new AIDecisionService();
  const strategy = new MediumStrategy();

  it('handles 0 legal moves, 1 legal move, exact home completion, and legal captures over ordinary track advancement', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'green', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    // 0 legal moves
    const emptyCtx = service.createDecisionContext(engine, 'medium')!;
    expect(strategy.decide(emptyCtx, performance.now()).tokenIndex).toBe(-1);

    // Token 0 (10 -> 13 lands on Green at Green pos 0 = COMMON_PATH[13], SAFE start square -> 0 captures!)
    // Token 1 (54 -> 57 exact finish!)
    engine.players[0].tokens = [10, 54, -1, -1];
    engine.players[1].tokens = [0, -1, -1, -1];
    const ctx = service.createDecisionContext(engine, 'medium')!;
    const decision = strategy.decide(ctx, performance.now());
    expect(decision.tokenIndex).toBe(1);

    // Legal unprotected capture: Green at pos 2 (COMMON_PATH[15]), Red Token 0 at 12 (12+3=15 captures!), Red Token 1 at 40 (40+3=43)
    engine.players[0].tokens = [12, 40, -1, -1];
    engine.players[1].tokens = [2, -1, -1, -1];
    const captureCtx = service.createDecisionContext(engine, 'medium')!;
    const captureDecision = strategy.decide(captureCtx, performance.now());
    expect(captureDecision.tokenIndex).toBe(0);
  });

  it('uses deterministic tie-breaking by destination progress and token index', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [15, 15, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [15, 15, -1, -1];
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    const ctx = service.createDecisionContext(engine, 'medium')!;
    const d1 = strategy.decide(ctx, performance.now());
    const d2 = strategy.decide(ctx, performance.now());
    expect(d1.tokenIndex).toBe(0);
    expect(d2.tokenIndex).toBe(0);

    // Direct tie-breaker helper check with equal totalScore and different toPosition
    const b1 = { ...d1.breakdown!, totalScore: 50, toPosition: 20, tokenIndex: 1 };
    const b2 = { ...d1.breakdown!, totalScore: 50, toPosition: 10, tokenIndex: 0 };
    expect(MediumStrategy.isBetterBreakdown(b1, b2)).toBe(true);
    expect(MediumStrategy.isBetterBreakdown(b2, b1)).toBe(false);
  });
});
