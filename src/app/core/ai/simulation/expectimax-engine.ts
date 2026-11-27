import { VALID_DICE_FACES, ValidDiceValue } from '../../models/game.models';
import { ProbabilityAnalyzer } from '../engine/probability-analyzer';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import {
  AISearchBudget,
  SimulatedOpponentPolicy
} from '../models/ai-configuration.models';
import { AIStateSnapshot } from '../models/ai.models';
import { RolloutPolicy } from './rollout-policy';
import { SimulationEngine } from './simulation-engine';

export interface ExpectimaxEvaluationResult {
  readonly expectedValue: number;
  readonly simulatedNodes: number;
  readonly budgetExceeded: boolean;
}

export class ExpectimaxEngine {
  private static readonly noopRng = (): number => 0.5;

  static evaluateCandidateMove(params: {
    snapshot: AIStateSnapshot;
    tokenIndex: number;
    dice: ValidDiceValue;
    rootPlayerId: number;
    rootPlayerIndex: number;
    depthPly: number;
    budget: Readonly<AISearchBudget>;
    startTimeMs: number;
    initialNodes: number;
    threatAnalyzer: ThreatAnalyzer;
    probabilityAnalyzer: ProbabilityAnalyzer;
    opponentPolicy?: SimulatedOpponentPolicy;
    shouldCancel?: () => boolean;
  }): ExpectimaxEvaluationResult {
    const tracker = {
      nodes: params.initialNodes + 1,
      budgetExceeded: false
    };

    const moved = SimulationEngine.applyMoveAndResolveTurn(
      params.snapshot,
      params.tokenIndex,
      params.dice
    );

    const value = ExpectimaxEngine.searchChanceNode(
      moved.state,
      params.rootPlayerId,
      params.rootPlayerIndex,
      params.depthPly - 1,
      params.budget,
      params.startTimeMs,
      tracker,
      params.threatAnalyzer,
      params.probabilityAnalyzer,
      params.opponentPolicy ?? 'threat_aware',
      params.shouldCancel
    );

    return {
      expectedValue: value,
      simulatedNodes: tracker.nodes - params.initialNodes,
      budgetExceeded: tracker.budgetExceeded
    };
  }

  private static searchChanceNode(
    snapshot: AIStateSnapshot,
    rootPlayerId: number,
    rootPlayerIndex: number,
    depthRemaining: number,
    budget: Readonly<AISearchBudget>,
    startTimeMs: number,
    tracker: { nodes: number; budgetExceeded: boolean },
    threatAnalyzer: ThreatAnalyzer,
    probabilityAnalyzer: ProbabilityAnalyzer,
    opponentPolicy: SimulatedOpponentPolicy,
    shouldCancel?: () => boolean
  ): number {
    if (snapshot.phase === 'GAME_OVER' || depthRemaining <= 0) {
      return (
        RolloutPolicy.evaluateBoardState(snapshot, rootPlayerId, threatAnalyzer) +
        RolloutPolicy.computeNextTurnOpportunityValue(
          snapshot,
          rootPlayerIndex,
          probabilityAnalyzer
        ) *
          0.45
      );
    }

    if (
      shouldCancel?.() ||
      tracker.nodes >= budget.maxSimulatedNodes ||
      performance.now() - startTimeMs >= budget.maxTimeMs
    ) {
      tracker.budgetExceeded = true;
      return RolloutPolicy.evaluateBoardState(snapshot, rootPlayerId, threatAnalyzer);
    }

    const activePlayerIndex = snapshot.currentPlayerIndex;
    const activePlayer = snapshot.players[activePlayerIndex];
    let expectedValue = 0;

    for (const face of VALID_DICE_FACES) {
      const pFace = probabilityAnalyzer.getFaceProbability(activePlayer.color, face);
      const rollEval = SimulationEngine.evaluateRoll(snapshot, face);
      tracker.nodes++;

      if (rollEval.outcome !== 'SELECTING_TOKEN') {
        expectedValue +=
          pFace *
          RolloutPolicy.evaluateBoardState(rollEval.state, rootPlayerId, threatAnalyzer);
        continue;
      }

      const legalMoves = SimulationEngine.legalMoves(rollEval.state, face, activePlayerIndex);
      if (activePlayer.id === rootPlayerId) {
        let maxBranchVal = -Infinity;
        for (const moveToken of legalMoves) {
          const afterMove = SimulationEngine.applyMoveAndResolveTurn(
            rollEval.state,
            moveToken,
            face
          );
          tracker.nodes++;
          // Tactical quiescence extension: extend to ply 2 when root player chains a bonus turn or captures
          const isTacticalExtension =
            depthRemaining > 1 &&
            (afterMove.captures > 0 ||
              afterMove.finished ||
              afterMove.state.currentPlayerIndex === rootPlayerIndex);
          const childVal = isTacticalExtension
            ? ExpectimaxEngine.searchChanceNode(
                afterMove.state,
                rootPlayerId,
                rootPlayerIndex,
                depthRemaining - 1,
                budget,
                startTimeMs,
                tracker,
                threatAnalyzer,
                probabilityAnalyzer,
                opponentPolicy,
                shouldCancel
              )
            : RolloutPolicy.evaluateBoardState(afterMove.state, rootPlayerId, threatAnalyzer) +
              RolloutPolicy.computeNextTurnOpportunityValue(
                afterMove.state,
                rootPlayerIndex,
                probabilityAnalyzer
              ) *
                0.45;
          if (childVal > maxBranchVal) {
            maxBranchVal = childVal;
          }
        }
        expectedValue += pFace * maxBranchVal;
      } else {
        const oppMove = RolloutPolicy.selectPolicyMove(
          rollEval.state,
          face,
          opponentPolicy,
          threatAnalyzer,
          probabilityAnalyzer,
          ExpectimaxEngine.noopRng
        );
        const afterOppMove = SimulationEngine.applyMoveAndResolveTurn(
          rollEval.state,
          oppMove,
          face
        );
        tracker.nodes++;
        // Extend to ply 2 if opponent captured or earned a bonus turn
        const isTacticalExtension =
          depthRemaining > 1 && (afterOppMove.captures > 0 || face === 6);
        const childVal = isTacticalExtension
          ? ExpectimaxEngine.searchChanceNode(
              afterOppMove.state,
              rootPlayerId,
              rootPlayerIndex,
              depthRemaining - 1,
              budget,
              startTimeMs,
              tracker,
              threatAnalyzer,
              probabilityAnalyzer,
              opponentPolicy,
              shouldCancel
            )
          : RolloutPolicy.evaluateBoardState(afterOppMove.state, rootPlayerId, threatAnalyzer) +
            RolloutPolicy.computeNextTurnOpportunityValue(
              afterOppMove.state,
              rootPlayerIndex,
              probabilityAnalyzer
            ) *
              0.45;
        expectedValue += pFace * childVal;
      }
    }

    return expectedValue;
  }
}
