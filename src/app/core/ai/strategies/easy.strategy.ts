import { createIsolatedSeededRng } from '../engine/ai-state-snapshot';
import { AIDecision, AIDecisionContext } from '../models/ai.models';

export class EasyStrategy {
  readonly name = 'easy-random-legal';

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

    if (legalMoves.length === 1) {
      return {
        tokenIndex: legalMoves[0],
        strategy: this.name,
        score: 1,
        evaluatedMoves: 1,
        simulatedNodes: 1,
        computationTimeMs: Math.max(0, performance.now() - startTimeMs),
        fallbackUsed: false
      };
    }

    const rng = createIsolatedSeededRng(context.simulationSeed);
    const chosenIdx = Math.min(
      legalMoves.length - 1,
      Math.max(0, Math.floor(rng() * legalMoves.length))
    );

    return {
      tokenIndex: legalMoves[chosenIdx],
      strategy: this.name,
      score: 1 / legalMoves.length,
      evaluatedMoves: legalMoves.length,
      simulatedNodes: legalMoves.length,
      computationTimeMs: Math.max(0, performance.now() - startTimeMs),
      fallbackUsed: false
    };
  }
}
