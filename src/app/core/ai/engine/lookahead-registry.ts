import type { ExpectimaxEvaluationResult } from '../simulation/expectimax-engine';
import type { ValidDiceValue } from '../../models/game.models';
import type { ProbabilityAnalyzer } from './probability-analyzer';
import type { ThreatAnalyzer } from './threat-analyzer';
import type { AISearchBudget, SimulatedOpponentPolicy } from '../models/ai-configuration.models';
import type { AIStateSnapshot } from '../models/ai.models';

export interface LookaheadRequest {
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
}

/** Lazily registered stochastic lookahead provider (keeps search code out of the initial bundle, P03.11). */
export interface LookaheadProvider {
  evaluateCandidateMove(request: LookaheadRequest): ExpectimaxEvaluationResult;
}

let provider: LookaheadProvider | null = null;

export function registerLookaheadProvider(next: LookaheadProvider | null): void {
  provider = next;
}

export function getLookaheadProvider(): LookaheadProvider | null {
  return provider;
}
