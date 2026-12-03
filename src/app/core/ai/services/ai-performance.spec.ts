import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { AIDecisionService } from './ai-decision.service';

declare const process: { stdout: { write(message: string): void } };

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

describe('P03.11 — AI Computation Latency, Node Bounds & Cancellation Stress Tests', () => {
  it('meets p95 latency targets across Easy (<=2ms), Medium (<=10ms), Hard (<=50ms), and Expert (<=250ms) and 100 cancellation cycles', async () => {
    const service = new AIDecisionService();
    await service.loadExpertStrategy();
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'P1', color: 'red', type: 'computer', tokens: [4, 19, 33, 47], finished: 0, captured: 1 },
      { id: 2, name: 'P2', color: 'green', type: 'computer', tokens: [2, 16, 28, 51], finished: 0, captured: 0 },
      { id: 3, name: 'P3', color: 'yellow', type: 'computer', tokens: [8, 22, 41, -1], finished: 0, captured: 0 },
      { id: 4, name: 'P4', color: 'blue', type: 'computer', tokens: [0, 14, 37, 53], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [4, 19, 33, 47];
    engine.players[1].tokens = [2, 16, 28, 51];
    engine.players[2].tokens = [8, 22, 41, -1];
    engine.players[3].tokens = [0, 14, 37, 53];
    engine.phase = 'SELECTING_TOKEN';

    const easyTimes: number[] = [];
    const mediumTimes: number[] = [];
    const hardTimes: number[] = [];
    const expertTimes: number[] = [];

    for (let i = 0; i < 60; i++) {
      engine.currentPlayerIndex = i % 4;
      engine.dice = ((i % 6) + 1);

      const easyCtx = service.createDecisionContext(engine, 'easy', { simulationSeed: i + 1 })!;
      const dEasy = service.decideSync(easyCtx);
      expect(engine.legalMoves(engine.dice)).toContain(dEasy.tokenIndex);
      easyTimes.push(dEasy.computationTimeMs);

      const medCtx = service.createDecisionContext(engine, 'medium', { simulationSeed: i + 1 })!;
      const dMed = service.decideSync(medCtx);
      expect(engine.legalMoves(engine.dice)).toContain(dMed.tokenIndex);
      mediumTimes.push(dMed.computationTimeMs);

      const hardCtx = service.createDecisionContext(engine, 'hard', { simulationSeed: i + 1 })!;
      const dHard = service.decideSync(hardCtx);
      expect(engine.legalMoves(engine.dice)).toContain(dHard.tokenIndex);
      expect(dHard.simulatedNodes).toBeLessThanOrEqual(hardCtx.searchBudget.maxSimulatedNodes);
      hardTimes.push(dHard.computationTimeMs);
    }

    for (let i = 0; i < 20; i++) {
      engine.currentPlayerIndex = i % 4;
      engine.dice = ((i % 6) + 1);
      const expCtx = service.createDecisionContext(engine, 'expert', { simulationSeed: i + 100 })!;
      const dExp = service.decideSync(expCtx);
      expect(engine.legalMoves(engine.dice)).toContain(dExp.tokenIndex);
      expect(dExp.simulatedNodes).toBeLessThanOrEqual(expCtx.searchBudget.maxSimulatedNodes);
      expertTimes.push(dExp.computationTimeMs);
    }

    easyTimes.sort((a, b) => a - b);
    mediumTimes.sort((a, b) => a - b);
    hardTimes.sort((a, b) => a - b);
    expertTimes.sort((a, b) => a - b);

    process.stdout.write('AI_LATENCY_MEASUREMENTS ' + JSON.stringify(
      Object.fromEntries(Object.entries({
        easy: easyTimes, medium: mediumTimes, hard: hardTimes, expert: expertTimes
      }).map(([difficulty, times]) => [difficulty, {
        samples: times.length,
        p50Ms: percentile(times, 50),
        p95Ms: percentile(times, 95),
        p99Ms: percentile(times, 99),
        maxMs: times.at(-1)
      }]))
    ) + '\n');

    expect(percentile(easyTimes, 95)).toBeLessThanOrEqual(2.0);
    expect(percentile(mediumTimes, 95)).toBeLessThanOrEqual(10.0);
    expect(percentile(hardTimes, 95)).toBeLessThanOrEqual(50.0);
    expect(percentile(expertTimes, 95)).toBeLessThanOrEqual(250.0);

    // 100 repeated AI initialization and cancellation cycles
    for (let c = 0; c < 100; c++) {
      const ctx = service.createDecisionContext(engine, 'expert', {
        turnId: c,
        simulationSeed: c + 500
      })!;
      const promise = service.decideAsync(ctx, { preferWorker: true });
      service.cancelActiveSearch('STRESS_TEST_CANCEL');
      expect(service.activeSearchCount()).toBe(0);
      void promise;
    }
  });
});
