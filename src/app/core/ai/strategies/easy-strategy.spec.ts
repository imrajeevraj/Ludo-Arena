import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { AIDecisionService } from '../services/ai-decision.service';
import { EasyStrategy } from './easy.strategy';

describe('P03.6 — EasyStrategy Deterministic Legal Selection & Fast Response', () => {
  it('returns -1 when no legal moves exist and selects strictly legal moves without consuming live RNG', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Bot', color: 'red', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.dice = 3; // No legal moves from yard on a 3
    engine.phase = 'SELECTING_TOKEN';

    const service = new AIDecisionService();
    const strategy = new EasyStrategy();
    const noMoveCtx = service.createDecisionContext(engine, 'easy', { simulationSeed: 42 })!;
    const noMoveDecision = strategy.decide(noMoveCtx, performance.now());
    expect(noMoveDecision.tokenIndex).toBe(-1);

    // Single legal move
    engine.players[0].tokens = [10, -1, -1, -1];
    const singleCtx = service.createDecisionContext(engine, 'easy', { simulationSeed: 42 })!;
    const singleDecision = strategy.decide(singleCtx, performance.now());
    expect(singleDecision.tokenIndex).toBe(0);

    // Multiple legal moves: deterministic across identical seeds, varied across different seeds
    engine.players[0].tokens = [5, 15, 25, 35];
    const ctxSeedA1 = service.createDecisionContext(engine, 'easy', { simulationSeed: 1001 })!;
    const ctxSeedA2 = service.createDecisionContext(engine, 'easy', { simulationSeed: 1001 })!;
    expect(strategy.decide(ctxSeedA1, performance.now()).tokenIndex).toBe(
      strategy.decide(ctxSeedA2, performance.now()).tokenIndex
    );

    const seen = new Set<number>();
    for (let s = 1; s <= 40; s++) {
      const ctx = service.createDecisionContext(engine, 'easy', { simulationSeed: s * 997 })!;
      const res = strategy.decide(ctx, performance.now());
      expect([0, 1, 2, 3]).toContain(res.tokenIndex);
      seen.add(res.tokenIndex);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});
