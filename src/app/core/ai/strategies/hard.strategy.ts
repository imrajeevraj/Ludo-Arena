import { getLookaheadProvider } from '../engine/lookahead-registry';
import { MoveEvaluator } from '../engine/move-evaluator';
import { MoveGenerator } from '../engine/move-generator';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import { HARD_STRATEGIC_WEIGHTS } from '../models/ai-configuration.models';
import { AIDecision, AIDecisionContext } from '../models/ai.models';
import { MoveEvaluationBreakdown } from '../models/move-evaluation.models';
import { MediumStrategy } from './medium.strategy';

export class HardStrategy {
  readonly name = 'hard-strategic-expectimax';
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

    const sorted = [...immediateBreakdowns].sort((a, b) =>
      MediumStrategy.isBetterBreakdown(a, b) ? -1 : 1
    );
    const topImmediate = sorted[0].immediateScore;
    const isCloseContest =
      context.searchBudget.maxSimulatedNodes < 100 ||
      topImmediate - sorted[1].immediateScore <= 55;

    let simulatedNodes = immediateBreakdowns.length;
    let fallbackUsed = false;
    let fallbackReason: string | undefined;
    const lookahead = getLookaheadProvider();
    if (!lookahead) {
      // Lookahead chunk not yet loaded: deterministic tactical-only decision with explicit telemetry
      fallbackUsed = true;
      fallbackReason = 'LOOKAHEAD_NOT_LOADED';
    }

    const enrichedBreakdowns: MoveEvaluationBreakdown[] = [];
    const lookaheadDepth = Math.min(1, Math.max(0, context.searchBudget.maxDepthPly));

    for (let idx = 0; idx < sorted.length; idx++) {
      const breakdown = sorted[idx];
      if (!lookahead || (!isCloseContest && idx >= 1)) {
        enrichedBreakdowns.push(breakdown);
        continue;
      }
      if (
        shouldCancel?.() ||
        simulatedNodes >= context.searchBudget.maxSimulatedNodes ||
        performance.now() - startTimeMs >= context.searchBudget.maxTimeMs
      ) {
        fallbackUsed = true;
        fallbackReason = shouldCancel?.() ? 'SEARCH_CANCELLED' : 'SEARCH_BUDGET_EXCEEDED';
        enrichedBreakdowns.push(breakdown);
        continue;
      }

      const expRes = lookahead.evaluateCandidateMove({
        snapshot: context.snapshot,
        tokenIndex: breakdown.tokenIndex,
        dice: context.dice,
        rootPlayerId: context.currentPlayerId,
        rootPlayerIndex: context.currentPlayerIndex,
        depthPly: lookaheadDepth,
        budget: context.searchBudget,
        startTimeMs,
        initialNodes: simulatedNodes,
        threatAnalyzer,
        probabilityAnalyzer: threatAnalyzer.probabilityAnalyzer,
        opponentPolicy: 'tactical',
        shouldCancel
      });

      simulatedNodes += expRes.simulatedNodes;
      if (expRes.budgetExceeded) {
        fallbackUsed = true;
        fallbackReason = shouldCancel?.() ? 'SEARCH_CANCELLED' : 'SEARCH_BUDGET_EXCEEDED';
      }

      const lookaheadContribution = expRes.expectedValue * 0.16;
      enrichedBreakdowns.push({
        ...breakdown,
        lookaheadScore: lookaheadContribution,
        totalScore: breakdown.immediateScore + lookaheadContribution
      });
    }

    let best = enrichedBreakdowns[0];
    for (let i = 1; i < enrichedBreakdowns.length; i++) {
      if (MediumStrategy.isBetterBreakdown(enrichedBreakdowns[i], best)) {
        best = enrichedBreakdowns[i];
      }
    }

    return {
      tokenIndex: best.tokenIndex,
      strategy: this.name,
      score: best.totalScore,
      evaluatedMoves: enrichedBreakdowns.length,
      simulatedNodes,
      computationTimeMs: Math.max(0, performance.now() - startTimeMs),
      fallbackUsed,
      ...(fallbackReason ? { fallbackReason } : {}),
      breakdown: best,
      allCandidates: Object.freeze(enrichedBreakdowns)
    };
  }
}
