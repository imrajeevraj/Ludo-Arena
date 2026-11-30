import { Difficulty, GameMode, Player, TurnHistoryEntry } from './game.models';
import {
  AdvantagePreset,
  AggregateMatchStats,
  MatchConfiguration,
  PendingRollCheckpoint,
  StableEnginePhase
} from './session.models';
import { StorageErrorCode, StorageMode } from './storage.models';

export const SAVE_STORAGE_KEY = 'ludo-arena-save';

export interface PersistedGameV1 {
  version: 1;
  players: Player[];
  currentPlayerIndex: number;
  history?: TurnHistoryEntry[];
  ranking?: number[];
  phase: StableEnginePhase;
  dice?: number | null;
  consecutiveSixes?: number;
  maxConsecutiveSixes?: number;
  gameMode?: GameMode;
  advantagePreset?: AdvantagePreset;
  difficulty?: Difficulty;
  customBlueSix?: number;
  customRedSix?: number;
  diceDisplayByPlayer?: [number, number][];
}

export interface PersistedGameV2 {
  version: 2;
  sessionId: string;
  revision: number;
  lastWriterTabId?: string;
  metadata: {
    createdAt: number;
    updatedAt: number;
    completedAt?: number;
  };
  configuration: MatchConfiguration;
  engine: {
    players: Player[];
    currentPlayerIndex: number;
    phase: StableEnginePhase;
    dice: number | null;
    consecutiveSixes: number;
    ranking: number[];
    history: TurnHistoryEntry[];
    pendingRoll?: PendingRollCheckpoint | null;
    stats?: AggregateMatchStats;
  };
  presentation: {
    diceDisplayByPlayer: [number, number][];
  };
}

export type PureMigrationResult =
  | {
      status: 'SUCCESS';
      snapshot: PersistedGameV2;
      migratedFromV1: boolean;
      historyTruncatedCount: number;
    }
  | {
      status: 'INVALID_DATA';
      reason: string;
    }
  | {
      status: 'UNSUPPORTED_VERSION';
      version: number;
    }
  | {
      status: 'MIGRATION_FAILED';
      reason: string;
    };

export type MigrationResult =
  | PureMigrationResult
  | {
      status: 'STORAGE_FAILED';
      snapshot: PersistedGameV2;
      migratedFromV1: boolean;
      errorCode: StorageErrorCode;
      mode: StorageMode;
    };

export type LoadSessionResult =
  | {
      status: 'EMPTY' | 'EDITION_INCOMPATIBLE';
      durable: boolean;
      mode: StorageMode;
    }
  | {
      status: 'SUCCESS';
      snapshot: PersistedGameV2;
      migratedFromV1: boolean;
      migrationPersistedDurably: boolean;
      durable: boolean;
      mode: StorageMode;
    }
  | {
      status: 'UNSUPPORTED_VERSION';
      version: number;
      durable: boolean;
      mode: StorageMode;
    }
  | {
      status: 'CORRUPT_DISCARDED';
      reason: string;
      durable: boolean;
      mode: StorageMode;
    };

export type SaveSessionResult =
  | {
      ok: true;
      durable: boolean;
      mode: StorageMode;
      revision: number;
    }
  | {
      ok: false;
      reason: 'INVALID_SESSION_GUARD' | 'VALIDATION_FAILED' | 'CONFLICT_DETECTED' | 'STORAGE_FAILED';
      detail?: string;
      errorCode?: StorageErrorCode;
      durable: false;
      mode: StorageMode;
    };
