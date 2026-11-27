import { ValidDiceValue } from '../../models/game.models';
import { createIsolatedSeededRng } from '../engine/ai-state-snapshot';
import { ProbabilityAnalyzer } from '../engine/probability-analyzer';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import {
  AISearchBudget,
  SimulatedOpponentPolicy
} from '../models/ai-configuration.models';
import { AIStateSnapshot } from '../models/ai.models';
import { RolloutPolicy } from './rollout-policy';
import { SimulationEngine } from './simulation-engine';

export interface MonteCarloRolloutResult {
  readonly averageValue: number;
  readonly completedRollouts: number;
  readonly simulatedNodes: number;
  readonly budgetExceeded: boolean;
}

export class MonteCarloEngine {
  static evaluateCandidateRollouts(params: {
    snapshot: AIStateSnapshot;
    tokenIndex: number;
    dice: ValidDiceValue;
    rootPlayerId: number;
    baseSeed: number;
    budget: Readonly<AISearchBudget>;
    startTimeMs: number;
    initialNodes: number;
    threatAnalyzer: ThreatAnalyzer;
    probabilityAnalyzer: ProbabilityAnalyzer;
    opponentPolicy?: SimulatedOpponentPolicy;
    shouldCancel?: () => boolean;
  }): MonteCarloRolloutResult {
    const maxRollouts = Math.max(0, params.budget.maxRolloutsPerCandidate);
    const horizon = Math.max(0, params.budget.rolloutHorizonTurns);

    const initialStep = SimulationEngine.applyMoveAndResolveTurn(
      params.snapshot,
      params.tokenIndex,
      params.dice
    );
    let nodes = 1;

    if (maxRollouts === 0 || horizon === 0 || initialStep.state.phase === 'GAME_OVER') {
      return {
        averageValue: RolloutPolicy.evaluateBoardState(
          initialStep.state,
          params.rootPlayerId,
          params.threatAnalyzer
        ),
        completedRollouts: 1,
        simulatedNodes: nodes,
        budgetExceeded: false
      };
    }

    let totalValue = 0;
    let completedRollouts = 0;
    let budgetExceeded = false;
    const policy = params.opponentPolicy ?? 'threat_aware';

    for (let r = 0; r < maxRollouts; r++) {
      if (
        params.shouldCancel?.() ||
        params.initialNodes + nodes >= params.budget.maxSimulatedNodes ||
        performance.now() - params.startTimeMs >= params.budget.maxTimeMs
      ) {
        budgetExceeded = true;
        break;
      }

      const scenarioSeed = (params.baseSeed + Math.imul(r + 1, 0x9e3779b9)) >>> 0;
      const rng = createIsolatedSeededRng(scenarioSeed);
      let current = initialStep.state;

      for (let step = 0; step < horizon && current.phase !== 'GAME_OVER'; step++) {
        const activePlayer = current.players[current.currentPlayerIndex];
        const sampledDice = params.probabilityAnalyzer.sampleRoll(activePlayer.color, rng);
        const evalRes = SimulationEngine.evaluateRoll(current, sampledDice);
        nodes++;

        if (evalRes.outcome !== 'SELECTING_TOKEN') {
          current = evalRes.state;
          continue;
        }

        const chosenToken = RolloutPolicy.selectPolicyMove(
          evalRes.state,
          sampledDice,
          policy,
          params.threatAnalyzer,
          params.probabilityAnalyzer,
          rng
        );
        const moveRes = SimulationEngine.applyMoveAndResolveTurn(
          evalRes.state,
          chosenToken,
          sampledDice
        );
        nodes++;
        current = moveRes.state;
      }

      totalValue += RolloutPolicy.evaluateBoardState(
        current,
        params.rootPlayerId,
        params.threatAnalyzer
      );
      completedRollouts++;
    }

    const avgValue =
      completedRollouts > 0
        ? totalValue / completedRollouts
        : RolloutPolicy.evaluateBoardState(
            initialStep.state,
            params.rootPlayerId,
            params.threatAnalyzer
          );

    return {
      averageValue: avgValue,
      completedRollouts,
      simulatedNodes: nodes,
      budgetExceeded
    };
  }
}
