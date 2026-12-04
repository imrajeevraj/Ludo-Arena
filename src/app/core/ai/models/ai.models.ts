import type { RulesetVersion } from '../../engine/board-routes';
import {
  BoardType,
  DiceConfiguration,
  Difficulty,
  EnginePhase,
  PlayerColor,
  PlayerStatus,
  PlayerType,
  ValidDiceValue
} from '../../models/game.models';
import { MoveEvaluationBreakdown } from './move-evaluation.models';
import { AISearchBudget } from './ai-configuration.models';

/**
 * Extended AI difficulty tier supporting Easy, Medium, Hard, and Expert lookahead search (P03.1, P03.6, P03.7).
 */
export type AIDifficulty = Difficulty | 'expert';

export const VALID_AI_DIFFICULTIES: readonly AIDifficulty[] = Object.freeze([
  'easy',
  'medium',
  'hard',
  'expert'
]);

export function isValidAIDifficulty(value: unknown): value is AIDifficulty {
  return (
    value === 'easy' ||
    value === 'medium' ||
    value === 'hard' ||
    value === 'expert'
  );
}

/**
 * Deeply immutable player state used inside isolated AI simulation snapshots (P03.2).
 */
export interface AIPlayerSnapshot {
  readonly id: number;
  readonly name: string;
  readonly color: PlayerColor;
  readonly type: PlayerType;
  readonly tokens: readonly [number, number, number, number];
  readonly finished: number;
  readonly captured: number;
  readonly status?: PlayerStatus;
}

/**
 * Deeply immutable game-state snapshot for side-effect-free AI analysis and lookahead search (P03.2).
 */
export interface AIStateSnapshot {
  readonly ruleset?: RulesetVersion;
  readonly boardId?: BoardType;
  readonly boardVersion?: number;
  readonly players: readonly AIPlayerSnapshot[];
  readonly currentPlayerIndex: number;
  readonly phase: EnginePhase;
  readonly dice: ValidDiceValue | null;
  readonly consecutiveSixes: number;
  readonly ranking: readonly number[];
  readonly maxConsecutiveSixes: number;
  readonly extraTurnOnCapture: boolean;
}

/**
 * Strongly typed, self-contained decision input contract (P03.1).
 * Contains all authoritative state, disclosed probability tables, search budgets, and session concurrency guards.
 */
export interface AIDecisionContext {
  readonly snapshot: AIStateSnapshot;
  readonly currentPlayerId: number;
  readonly currentPlayerIndex: number;
  readonly currentPlayerColor: PlayerColor;
  readonly dice: ValidDiceValue;
  readonly legalMoves: readonly number[];
  readonly difficulty: AIDifficulty;
  readonly diceConfig: Readonly<DiceConfiguration>;
  readonly maxConsecutiveSixes: number;
  readonly extraTurnOnCapture: boolean;
  readonly searchBudget: Readonly<AISearchBudget>;
  readonly simulationSeed: number;
  readonly sessionId: string;
  readonly turnId: number;
  readonly expectedRevision: number;
  readonly sessionEpoch: number;
}

/**
 * Explainable AI decision output contract (P03.1).
 * Returns a verified legal `tokenIndex` (or `-1` when no legal move exists) without mutating live game state.
 */
export interface AIDecision {
  readonly tokenIndex: number;
  readonly strategy: string;
  readonly score: number;
  readonly evaluatedMoves: number;
  readonly simulatedNodes: number;
  readonly computationTimeMs: number;
  readonly fallbackUsed: boolean;
  readonly fallbackReason?: string;
  readonly breakdown?: MoveEvaluationBreakdown;
  readonly allCandidates?: readonly MoveEvaluationBreakdown[];
}

/**
 * Serializable worker request message for off-main-thread or bounded search execution (P03.8).
 */
export interface AISearchWorkerRequest {
  readonly type: 'COMPUTE_DECISION' | 'CANCEL_SEARCH';
  readonly requestId: number;
  readonly context?: AIDecisionContext;
}

/**
 * Serializable worker response message (P03.8).
 */
export interface AISearchWorkerResponse {
  readonly type: 'DECISION_RESULT' | 'DECISION_ERROR';
  readonly requestId: number;
  readonly sessionId: string;
  readonly turnId: number;
  readonly expectedRevision: number;
  readonly sessionEpoch: number;
  readonly decision?: AIDecision;
  readonly errorMessage?: string;
}
