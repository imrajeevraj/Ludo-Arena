import { MoveEvaluator } from '../engine/move-evaluator';
import { MoveGenerator } from '../engine/move-generator';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import { MEDIUM_TACTICAL_WEIGHTS } from '../models/ai-configuration.models';
import { AIDecision, AIDecisionContext } from '../models/ai.models';
import { MoveEvaluationBreakdown } from '../models/move-evaluation.models';

export class MediumStrategy {
  readonly name = 'medium-tactical';
  private readonly evaluator = new MoveEvaluator(MEDIUM_TACTICAL_WEIGHTS);

  decide(context: AIDecisionContext, startTimeMs: number): AIDecision {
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

    const breakdowns = this.evaluator.evaluateCandidates(
      context.snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer,
      context.currentPlayerIndex
    );

    let best: MoveEvaluationBreakdown = breakdowns[0];
    for (let i = 1; i < breakdowns.length; i++) {
      if (MediumStrategy.isBetterBreakdown(breakdowns[i], best)) {
        best = breakdowns[i];
      }
    }

    return {
      tokenIndex: best.tokenIndex,
      strategy: this.name,
      score: best.totalScore,
      evaluatedMoves: breakdowns.length,
      simulatedNodes: breakdowns.length,
      computationTimeMs: Math.max(0, performance.now() - startTimeMs),
      fallbackUsed: false,
      breakdown: best,
      allCandidates: Object.freeze(breakdowns)
    };
  }

  static isBetterBreakdown(a: MoveEvaluationBreakdown, b: MoveEvaluationBreakdown): boolean {
    const diff = a.totalScore - b.totalScore;
    if (Math.abs(diff) > 1e-6) {
      return diff > 0;
    }
    if (a.toPosition !== b.toPosition) {
      return a.toPosition > b.toPosition;
    }
    return a.tokenIndex < b.tokenIndex;
  }
}
