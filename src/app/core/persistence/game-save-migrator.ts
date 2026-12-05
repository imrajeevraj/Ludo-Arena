import { MAX_TURN_HISTORY } from '../engine/ring-buffer';
import {
  PersistedGameV1,
  PersistedGameV2,
  PureMigrationResult
} from '../models/persistence.models';
import { MatchConfiguration } from '../models/session.models';
import {
  hasDangerousPrototypeKeys,
  validatePersistedGameV1,
  validatePersistedGameV2
} from './game-save-validator';

/** Documented deterministic baseline timestamp when a legacy V1 save has an empty history array */
export const LEGACY_V1_DEFAULT_TIMESTAMP = 1700000000000;

/**
 * Deterministic twin-seed 64-bit FNV-1a hex fingerprint (`16` lowercase hex characters).
 * Guarantees that reprocessing the exact same legacy V1 snapshot produces the exact same `sessionId`.
 */
function deterministicV1SessionId(v1: PersistedGameV1): string {
  const canonical = JSON.stringify({
    players: v1.players,
    currentPlayerIndex: v1.currentPlayerIndex,
    phase: v1.phase,
    dice: v1.dice,
    ranking: v1.ranking,
    consecutiveSixes: v1.consecutiveSixes,
    maxConsecutiveSixes: v1.maxConsecutiveSixes ?? 3,
    gameMode: v1.gameMode ?? 'classic',
    advantagePreset: v1.advantagePreset ?? 'strong',
    difficulty: v1.difficulty ?? 'medium',
    customBlueSix: v1.customBlueSix ?? 35,
    customRedSix: v1.customRedSix ?? 8,
    firstHistoryTs: v1.history?.[0]?.timestamp ?? null
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `v1-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function detectSchemaVersion(
  input: unknown
):
  | { kind: 'SUPPORTED'; version: 1 | 2 }
  | { kind: 'UNSUPPORTED'; version: number }
  | { kind: 'INVALID'; reason: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { kind: 'INVALID', reason: 'SNAPSHOT_NOT_OBJECT' };
  }
  if (hasDangerousPrototypeKeys(input)) {
    return { kind: 'INVALID', reason: 'DANGEROUS_OBJECT_KEYS' };
  }
  const version = (input as { version?: unknown }).version;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    return { kind: 'INVALID', reason: 'INVALID_OR_MISSING_VERSION' };
  }
  if (version === 1 || version === 2) {
    return { kind: 'SUPPORTED', version };
  }
  return { kind: 'UNSUPPORTED', version };
}

/**
 * Pure, deterministic, side-effect-free migration pipeline from V1 -> V2 and V2 pass-through (P02.7).
 */
export function migratePersistedGame(input: unknown): PureMigrationResult {
  const detected = detectSchemaVersion(input);
  if (detected.kind === 'INVALID') {
    return { status: 'INVALID_DATA', reason: detected.reason };
  }
  if (detected.kind === 'UNSUPPORTED') {
    return { status: 'UNSUPPORTED_VERSION', version: detected.version };
  }

  if (detected.version === 2) {
    const v2Check = validatePersistedGameV2(input);
    if (!v2Check.valid) {
      return { status: 'INVALID_DATA', reason: v2Check.reason };
    }
    return {
      status: 'SUCCESS',
      snapshot: v2Check.state,
      migratedFromV1: false,
      historyTruncatedCount: 0
    };
  }

  // Validate Legacy Version 1 structure and cross-field invariants
  const v1Check = validatePersistedGameV1(input, { allowOversizedHistoryForMigration: true });
  if (!v1Check.valid) {
    return { status: 'INVALID_DATA', reason: v1Check.reason };
  }

  const v1 = v1Check.state;
  const fullHistory = v1.history!;
  const historyTruncatedCount = Math.max(0, fullHistory.length - MAX_TURN_HISTORY);
  const boundedHistory =
    historyTruncatedCount > 0 ? fullHistory.slice(fullHistory.length - MAX_TURN_HISTORY) : [...fullHistory];

  let createdAt = LEGACY_V1_DEFAULT_TIMESTAMP;
  let updatedAt = LEGACY_V1_DEFAULT_TIMESTAMP;
  if (fullHistory.length > 0) {
    const firstTs = Math.max(0, Math.trunc(fullHistory[0].timestamp));
    const lastTs = Math.max(firstTs, Math.trunc(fullHistory[fullHistory.length - 1].timestamp));
    createdAt = firstTs;
    updatedAt = lastTs;
  }

  const gameMode = v1.gameMode ?? 'classic';
  const advantagePreset = v1.advantagePreset ?? 'strong';
  const customBlue = v1.customBlueSix ?? 35;
  const customRed = v1.customRedSix ?? 8;

  const configuration: MatchConfiguration = {
    players: v1.players.map(p => ({
      id: p.id,
      name: p.name,
      color: p.color,
      type: p.type
    })),
    gameMode,
    advantagePreset,
    difficulty: v1.difficulty ?? 'medium',
    maxConsecutiveSixes: v1.maxConsecutiveSixes ?? 3,
    extraTurnOnCapture: true,
    customProbabilities: {
      blueGreenSixPercent: customBlue,
      redYellowSixPercent: customRed
    }
  };

  const totalCapturesFromPlayers = v1.players.reduce((sum, p) => sum + p.captured, 0);
  const totalMovesEstimate = fullHistory.length;
  const totalSixesFromHistory = fullHistory.filter(h => h.dice === 6).length;

  const candidateV2: PersistedGameV2 = {
    version: 2,
    sessionId: deterministicV1SessionId(v1),
    revision: Math.max(1, fullHistory.length + 1),
    metadata: {
      createdAt,
      updatedAt,
      ...(v1.phase === 'GAME_OVER' ? { completedAt: updatedAt } : {})
    },
    configuration,
    engine: {
      players: v1.players.map(p => ({ ...p, tokens: [...p.tokens] })),
      currentPlayerIndex: v1.currentPlayerIndex,
      phase: v1.phase,
      dice: v1.dice ?? null,
      consecutiveSixes: v1.consecutiveSixes!,
      ranking: [...v1.ranking!],
      history: boundedHistory,
      stats: {
        totalRolls: totalMovesEstimate,
        totalMoves: totalMovesEstimate,
        totalCaptures: totalCapturesFromPlayers,
        totalSixes: totalSixesFromHistory
      }
    },
    presentation: {
      diceDisplayByPlayer: [...v1.diceDisplayByPlayer!]
    }
  };

  validatePersistedGameV2(candidateV2);
  return {
    status: 'SUCCESS',
    snapshot: candidateV2,
    migratedFromV1: true,
    historyTruncatedCount
  };
}
