import { MoveEvaluator } from '../engine/move-evaluator';
import { MoveGenerator } from '../engine/move-generator';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import { HARD_STRATEGIC_WEIGHTS } from '../models/ai-configuration.models';
import { AIDecision, AIDecisionContext } from '../models/ai.models';
import { MoveEvaluationBreakdown } from '../models/move-evaluation.models';
import { ExpectimaxEngine } from '../simulation/expectimax-engine';
import { MonteCarloEngine } from '../simulation/monte-carlo-engine';
import { MediumStrategy } from './medium.strategy';

export class ExpertStrategy {
  readonly name = 'expert-hybrid-expectimax-mc';
  private readonly evaluator = new MoveEvaluator(HARD_STRATEGIC_WEIGHTS);

  decide(
    context: AIDecisionContext,
    startTimeMs: number,
    shouldCancel?: () => boolean
  ): AIDecision {
    const legalMoves = context.legalMoves;
    if (legalMoves.length === 0) {
      return {
        tokenIndex: -1,
        strategy: this.name,
        score: 0,
        evaluatedMoves: 0,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, performance.now() - startTimeMs),
        fallbackUsed: false
      };
    }

    const threatAnalyzer = new ThreatAnalyzer(context.diceConfig);
    const candidates = MoveGenerator.generateCandidates(
      context.snapshot,
      context.dice,
      threatAnalyzer,
      context.currentPlayerIndex,
      legalMoves
    );

    const immediateBreakdowns = this.evaluator.evaluateCandidates(
      context.snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer,
      context.currentPlayerIndex
    );

    if (legalMoves.length === 1) {
      const single = immediateBreakdowns[0];
      return {
        tokenIndex: single.tokenIndex,
        strategy: this.name,
        score: single.totalScore,
        evaluatedMoves: 1,
        simulatedNodes: 1,
        computationTimeMs: Math.max(0, performance.now() - startTimeMs),
        fallbackUsed: false,
        breakdown: single,
        allCandidates: Object.freeze(immediateBreakdowns)
      };
    }

    let simulatedNodes = immediateBreakdowns.length;
    let fallbackUsed = false;
    let fallbackReason: string | undefined;

    const sortedByImmediate = [...immediateBreakdowns].sort((a, b) =>
      MediumStrategy.isBetterBreakdown(a, b) ? -1 : 1
    );
    const topImmediate = sortedByImmediate[0].immediateScore;
    const isCloseContest =
      context.searchBudget.maxSimulatedNodes < 100 ||
      topImmediate - sortedByImmediate[1].immediateScore <= 75;

    const expectimaxDepth = Math.min(2, Math.max(1, context.searchBudget.maxDepthPly));
    const finalBreakdowns: MoveEvaluationBreakdown[] = [];

    for (let idx = 0; idx < sortedByImmediate.length; idx++) {
      const breakdown = sortedByImmediate[idx];
      if (!isCloseContest && idx >= 1) {
        finalBreakdowns.push(breakdown);
        continue;
      }
      if (idx >= 2 && context.searchBudget.maxSimulatedNodes >= 100) {
        finalBreakdowns.push(breakdown);
        continue;
      }

      if (
        shouldCancel?.() ||
        simulatedNodes >= context.searchBudget.maxSimulatedNodes ||
        performance.now() - startTimeMs >= context.searchBudget.maxTimeMs
      ) {
        fallbackUsed = true;
        fallbackReason = shouldCancel?.() ? 'SEARCH_CANCELLED' : 'SEARCH_BUDGET_EXCEEDED';
        finalBreakdowns.push(breakdown);
        continue;
      }

      const expRes = ExpectimaxEngine.evaluateCandidateMove({
        snapshot: context.snapshot,
        tokenIndex: breakdown.tokenIndex,
        dice: context.dice,
        rootPlayerId: context.currentPlayerId,
        rootPlayerIndex: context.currentPlayerIndex,
        depthPly: expectimaxDepth,
        budget: context.searchBudget,
        startTimeMs,
        initialNodes: simulatedNodes,
        threatAnalyzer,
        probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
        opponentPolicy: 'threat_aware',
        shouldCancel
      });
      simulatedNodes += expRes.simulatedNodes;
      if (expRes.budgetExceeded) {
        fallbackUsed = true;
        fallbackReason = shouldCancel?.() ? 'SEARCH_CANCELLED' : 'SEARCH_BUDGET_EXCEEDED';
      }

      let mcValue = expRes.expectedValue;
      if (
        !fallbackUsed &&
        context.searchBudget.maxRolloutsPerCandidate > 0 &&
        context.searchBudget.rolloutHorizonTurns > 0
      ) {
        const mcRes = MonteCarloEngine.evaluateCandidateRollouts({
          snapshot: context.snapshot,
          tokenIndex: breakdown.tokenIndex,
          dice: context.dice,
          rootPlayerId: context.currentPlayerId,
          baseSeed: context.simulationSeed,
          budget: context.searchBudget,
          startTimeMs,
          initialNodes: simulatedNodes,
          threatAnalyzer,
          probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
          opponentPolicy: 'threat_aware',
          shouldCancel
        });
        simulatedNodes += mcRes.simulatedNodes;
        mcValue = mcRes.averageValue;
        if (mcRes.budgetExceeded) {
          fallbackUsed = true;
          fallbackReason = shouldCancel?.() ? 'SEARCH_CANCELLED' : 'SEARCH_BUDGET_EXCEEDED';
        }
      }

      const lookaheadContribution = expRes.expectedValue * 0.1 + mcValue * 0.03;
      finalBreakdowns.push({
        ...breakdown,
        lookaheadScore: lookaheadContribution,
        totalScore: breakdown.immediateScore + lookaheadContribution
      });
    }

    let best = finalBreakdowns[0];
    for (let i = 1; i < finalBreakdowns.length; i++) {
      if (MediumStrategy.isBetterBreakdown(finalBreakdowns[i], best)) {
        best = finalBreakdowns[i];
      }
    }

    return {
      tokenIndex: best.tokenIndex,
      strategy: this.name,
      score: best.totalScore,
      evaluatedMoves: finalBreakdowns.length,
      simulatedNodes,
      computationTimeMs: Math.max(0, performance.now() - startTimeMs),
      fallbackUsed,
      ...(fallbackReason ? { fallbackReason } : {}),
      breakdown: best,
      allCandidates: Object.freeze(finalBreakdowns)
    };
  }
}

