import type { RulesetVersion } from '../engine/board-routes';
import {
  BoardType,
  Difficulty,
  GameMode,
  Player,
  PlayerColor,
  PlayerType,
  TurnHistoryEntry,
  ValidDiceValue
} from './game.models';

export type SessionLifecycle =
  | 'NONE'
  | 'CONFIGURING'
  | 'ACTIVE'
  | 'PAUSED'
  | 'COMPLETED'
  | 'DISCARDED';

export type AdvantagePreset = 'mild' | 'strong' | 'custom';
export type StableEnginePhase = 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN' | 'GAME_OVER';

export interface PlayerDescriptor {
  readonly id: number;
  readonly name: string;
  readonly color: PlayerColor;
  readonly type: PlayerType;
  readonly difficulty?: Difficulty;
}

export interface CustomDiceConfiguration {
  readonly blueGreenSixPercent: number;
  readonly redYellowSixPercent: number;
}

export type CareerEdition = 'personal' | 'commercial';
export type MoveOrigin = PlayerType | 'automatic';

export const SEAT_METRICS = [
  'rolls', 'sixes', 'automatic', 'manual', 'computer', 'releases', 'distance',
  'captureMoves', 'captures', 'captured', 'finishes', 'captureBonuses', 'homeBonuses', 'sixBonuses'
] as const;
export type SeatMetrics = Record<(typeof SEAT_METRICS)[number], number>;

export function emptySeatMetrics(): SeatMetrics {
  return Object.fromEntries(SEAT_METRICS.map(key => [key, 0])) as SeatMetrics;
}

export interface MatchConfiguration {
  readonly boardId?: BoardType;
  readonly boardVersion?: number;
  readonly careerEdition?: CareerEdition;
  readonly careerHardAi?: boolean;
  readonly profileIds?: readonly (string | null)[];
  readonly ruleset?: RulesetVersion;
  readonly players: readonly PlayerDescriptor[];
  readonly gameMode: GameMode;
  readonly advantagePreset: AdvantagePreset;
  readonly difficulty: Difficulty;
  readonly maxConsecutiveSixes: number;
  readonly extraTurnOnCapture: boolean;
  readonly customProbabilities?: CustomDiceConfiguration;
}

/**
 * Authoritative roll checkpoint (P02.3 §5 & P02.8 §3):
 * Recorded immediately when a dice roll is generated so closing/reloading mid-animation
 * deterministically resolves the exact roll instead of enabling reroll exploitation.
 */
export interface PendingRollCheckpoint {
  readonly playerId: number;
  readonly dice: ValidDiceValue;
}

export interface AggregateMatchStats {
  totalRolls: number;
  totalMoves: number;
  totalCaptures: number;
  totalSixes: number;
}

export interface GameEngineSnapshot {
  players: Player[];
  currentPlayerIndex: number;
  phase: StableEnginePhase;
  dice: number | null;
  consecutiveSixes: number;
  ranking: number[];
  history: TurnHistoryEntry[];
  pendingRoll?: PendingRollCheckpoint | null;
  stats?: AggregateMatchStats;
  accounting?: SeatMetrics[];
}

export interface GameSessionState {
  sessionId: string;
  revision: number;
  lifecycle: SessionLifecycle;
  configuration: MatchConfiguration;
  engineSnapshot: GameEngineSnapshot;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface ResumableMatchSummary {
  careerEdition?: CareerEdition;
  sessionId: string;
  revision: number;
  playerCount: number;
  gameMode: GameMode;
  modeLabel: string;
  currentPlayerName: string;
  currentPlayerColor: PlayerColor;
  phase: 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN';
  durable: boolean;
  updatedAt: number;
}

export interface MultiTabConflict {
  kind: 'EXTERNAL_UPDATE' | 'EXTERNAL_DISCARD' | 'STALE_WRITE_BLOCKED';
  sessionId: string;
  localRevision: number;
  remoteRevision: number | null;
  detectedAt: number;
  message: string;
}
