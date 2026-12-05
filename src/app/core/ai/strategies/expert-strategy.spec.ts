import { beforeAll, describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import { ExpectimaxEngine } from '../simulation/expectimax-engine';
import { MonteCarloEngine } from '../simulation/monte-carlo-engine';
import { RolloutPolicy } from '../simulation/rollout-policy';
import { AIDecisionService } from '../services/ai-decision.service';
import { ExpertStrategy } from './expert.strategy';

describe('P03.7 — ExpertStrategy Hybrid Expectimax + Paired CRN Monte Carlo Search', () => {
  const service = new AIDecisionService();
  const strategy = new ExpertStrategy();

  beforeAll(async () => {
    await service.loadAdvancedSearch();
    await service.loadExpertStrategy();
  });

  it('handles 0 legal moves, 1 legal move, and executes deep 2-ply Expectimax + CRN Monte Carlo rollouts', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Expert Bot', color: 'red', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'green', type: 'human', tokens: [2, 33, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    // 0 legal moves
    expect(strategy.decide(service.createDecisionContext(engine, 'expert')!, performance.now()).tokenIndex).toBe(-1);

    // 1 legal move
    engine.players[0].tokens = [12, -1, -1, -1];
    expect(strategy.decide(service.createDecisionContext(engine, 'expert')!, performance.now()).tokenIndex).toBe(0);

    // Multiple legal moves
    engine.players[0].tokens = [12, 48, -1, -1];
    engine.players[1].tokens = [2, 33, -1, -1];
    const ctx = service.createDecisionContext(engine, 'expert', { simulationSeed: 777 })!;
    const decision = strategy.decide(ctx, performance.now());
    expect(decision.tokenIndex).toBe(0);
    expect(decision.simulatedNodes).toBeGreaterThan(20);
    expect(decision.fallbackUsed).toBe(false);

    // Deterministic under identical seed
    const decision2 = strategy.decide(ctx, performance.now());
    expect(decision2.tokenIndex).toBe(decision.tokenIndex);
    expect(decision2.score).toBeCloseTo(decision.score, 6);
  });

  it('supports all 4 simulated opponent rollout policies and terminal board evaluation', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [12, 30, 52, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [2, 15, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [12, 30, 52, -1];
    engine.players[1].tokens = [2, 15, -1, -1];
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    const ctx = service.createDecisionContext(engine, 'expert', { simulationSeed: 99 })!;
    const ta = new ThreatAnalyzer(ctx.diceConfig);
    const rng = () => 0.4;

    for (const policy of ['random', 'legacy_heuristic', 'tactical', 'threat_aware'] as const) {
      const chosen = RolloutPolicy.selectPolicyMove(
        ctx.snapshot,
        3,
        policy,
        ta,
        ta.probabilityAnalyzer,
        rng
      );
      expect([0, 1, 2]).toContain(chosen);
    }

    // Terminal win / loss evaluation in RolloutPolicy & MonteCarloEngine 0-rollout mode
    const terminalWin = {
      ...ctx.snapshot,
      phase: 'GAME_OVER' as const,
      ranking: [1, 2]
    };
    expect(RolloutPolicy.evaluateBoardState(terminalWin, 1, ta)).toBe(6000);
    expect(RolloutPolicy.evaluateBoardState(terminalWin, 2, ta)).toBe(-1500);

    const mcZero = MonteCarloEngine.evaluateCandidateRollouts({
      snapshot: ctx.snapshot,
      tokenIndex: 0,
      dice: 3,
      rootPlayerId: 1,
      baseSeed: 42,
      budget: { ...ctx.searchBudget, maxRolloutsPerCandidate: 0 },
      startTimeMs: performance.now(),
      initialNodes: 0,
      threatAnalyzer: ta,
      probabilityAnalyzer: ta.probabilityAnalyzer
    });
    expect(mcZero.completedRollouts).toBe(1);
  });

  it('gracefully falls back to best verified legal candidate when time or node budget expires', () => {
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'Expert', color: 'red', type: 'computer', tokens: [4, 18, 32, 45], finished: 0, captured: 0 },
      { id: 2, name: 'Human', color: 'yellow', type: 'human', tokens: [6, 20, -1, -1], finished: 0, captured: 0 }
    ]);
    engine.players[0].tokens = [4, 18, 32, 45];
    engine.players[1].tokens = [6, 20, -1, -1];
    engine.dice = 5;
    engine.phase = 'SELECTING_TOKEN';

    const lowBudgetCtx = service.createDecisionContext(engine, 'expert', {
      searchBudget: {
        maxTimeMs: 50,
        maxSimulatedNodes: 8,
        maxDepthPly: 2,
        maxRolloutsPerCandidate: 16,
        rolloutHorizonTurns: 6
      }
    })!;
    const res = strategy.decide(lowBudgetCtx, performance.now());
    expect([0, 1, 2, 3]).toContain(res.tokenIndex);
    expect(res.fallbackUsed).toBe(true);
    expect(res.fallbackReason).toBe('SEARCH_BUDGET_EXCEEDED');

    // Budget expires inside MonteCarlo stage (after depth-1 Expectimax succeeds)
    const mcBudgetCtx = service.createDecisionContext(engine, 'expert', {
      searchBudget: {
        maxTimeMs: 50,
        maxSimulatedNodes: 40,
        maxDepthPly: 1,
        maxRolloutsPerCandidate: 32,
        rolloutHorizonTurns: 6
      }
    })!;
    const mcFallback = strategy.decide(mcBudgetCtx, performance.now());
    expect([0, 1, 2, 3]).toContain(mcFallback.tokenIndex);
    expect(mcFallback.fallbackUsed).toBe(true);

    // Direct ExpectimaxEngine depth-3 + random opponent policy + mid-search cancellation coverage
    const ta = new ThreatAnalyzer(mcBudgetCtx.diceConfig);
    const deepRes = ExpectimaxEngine.evaluateCandidateMove({
      snapshot: mcBudgetCtx.snapshot,
      tokenIndex: 0,
      dice: 5,
      rootPlayerId: 1,
      rootPlayerIndex: 0,
      depthPly: 3,
      budget: { ...mcBudgetCtx.searchBudget, maxSimulatedNodes: 400, maxTimeMs: 250 },
      startTimeMs: performance.now(),
      initialNodes: 0,
      threatAnalyzer: ta,
      probabilityAnalyzer: ta.probabilityAnalyzer,
      opponentPolicy: 'random'
    });
    expect(deepRes.simulatedNodes).toBeGreaterThan(2);

    const cancelledExp = ExpectimaxEngine.evaluateCandidateMove({
      snapshot: mcBudgetCtx.snapshot,
      tokenIndex: 0,
      dice: 5,
      rootPlayerId: 1,
      rootPlayerIndex: 0,
      depthPly: 2,
      budget: { ...mcBudgetCtx.searchBudget, maxSimulatedNodes: 400, maxTimeMs: 250 },
      startTimeMs: performance.now(),
      initialNodes: 0,
      threatAnalyzer: ta,
      probabilityAnalyzer: ta.probabilityAnalyzer,
      shouldCancel: () => true
    });
    expect(cancelledExp.budgetExceeded).toBe(true);
  });
});

