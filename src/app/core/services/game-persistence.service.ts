import { Injectable, Optional } from '@angular/core';
import {
  LoadSessionResult,
  MigrationResult,
  PersistedGameV2,
  SAVE_STORAGE_KEY,
  SaveSessionResult
} from '../models/persistence.models';
import { ResumableMatchSummary } from '../models/session.models';
import { StorageOperationResult } from '../models/storage.models';
import { MAX_STORED_MATCH_CHARACTERS, parseBoundedJson } from '../persistence/bounded-json';
import { migratePersistedGame } from '../persistence/game-save-migrator';
import { validatePersistedGameV2 } from '../persistence/game-save-validator';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';
import { NativeStorageAdapter } from '../platform/storage/native-storage.adapter';

export function buildResumableSummary(
  snapshot: PersistedGameV2,
  durable: boolean
): ResumableMatchSummary | null {
  if (snapshot.engine.phase === 'GAME_OVER') {
    return null;
  }
  const activePlayer = snapshot.engine.players[snapshot.engine.currentPlayerIndex];
  if (!activePlayer) return null;
  const cfg = snapshot.configuration;
  const modeLabel =
    cfg.gameMode === 'classic'
      ? 'Classic Mode'
      : cfg.advantagePreset === 'mild'
        ? 'Mild Advantage'
        : cfg.advantagePreset === 'custom'
          ? 'Custom Advantage'
          : 'Strong Advantage';
  return {
    ...(cfg.careerEdition ? { careerEdition: cfg.careerEdition } : {}),
    sessionId: snapshot.sessionId,
    revision: snapshot.revision,
    playerCount: snapshot.engine.players.length,
    gameMode: cfg.gameMode,
    modeLabel,
    currentPlayerName: activePlayer.name,
    currentPlayerColor: activePlayer.color,
    phase: snapshot.engine.phase,
    durable,
    updatedAt: snapshot.metadata.updatedAt
  };
}

/**
 * Fault-tolerant match persistence service (`ludo-arena-save`) backed by `ResilientStorageAdapter`
 * (P02.1, P02.3, P02.7, P02.8).
 *
 * Preserves legacy `save()`, `load()`, and `clear()` methods for full backward compatibility with
 * `game-persistence.service.spec.ts` while providing validated V1->V2 migration, concurrency checks,
 * and durability reporting for `GameSessionFacade`.
 */
@Injectable({ providedIn: 'root' })
export class GamePersistenceService {
  readonly storage: ResilientStorageAdapter;

  constructor(
    @Optional() storage?: ResilientStorageAdapter,
    @Optional() private readonly nativeStorage?: NativeStorageAdapter
  ) {
    this.storage = storage ?? new ResilientStorageAdapter();
  }

  get storageHealth() {
    return this.storage.health;
  }

  /**
   * Awaits any queued asynchronous native storage writes (`P06.3 §2` & `§3`).
   * On Web/PWA this resolves immediately with the current synchronous durability state.
   */
  hasPendingNativeWrites(): boolean {
    return this.nativeStorage?.hasPendingWrites() ?? false;
  }

  async flushPendingWrites(): Promise<boolean> {
    if (this.nativeStorage?.initialized()) {
      const res = await this.nativeStorage.flushPendingWrites();
      return res.ok && res.durable && this.storage.health().durable;
    }
    return this.storage.health().durable;
  }

  /**
   * Legacy raw load contract preserved for original baseline unit tests (`game-persistence.service.spec.ts`).
   * Throws `'Saved game data is not valid JSON'` when stored text is malformed JSON.
   */
  load(): unknown | null {
    const readRes = this.storage.getItem(SAVE_STORAGE_KEY);
    if (!readRes.ok || readRes.value === null) {
      return null;
    }
    try {
      return parseBoundedJson(readRes.value, MAX_STORED_MATCH_CHARACTERS);
    } catch (error) {
      throw new Error('Saved game data is not valid JSON', { cause: error });
    }
  }

  /**
   * Legacy raw save contract preserved for backward compatibility; routes safely through `ResilientStorageAdapter`.
   */
  save(state: unknown): StorageOperationResult<void> {
    let serialized: string;
    try {
      serialized = JSON.stringify(state);
    } catch {
      return {
        ok: false,
        errorCode: 'SERIALIZATION_ERROR',
        durable: false,
        mode: this.storage.health().mode
      };
    }
    return this.storage.setItem(SAVE_STORAGE_KEY, serialized);
  }

  /**
   * Clears any saved match snapshot without throwing when storage is restricted.
   */
  clear(): StorageOperationResult<void> {
    return this.storage.removeItem(SAVE_STORAGE_KEY);
  }

  /**
   * Executes the full migration pipeline including durable commit verification (`P02.7 §2` & `§6`),
   * explicitly returning `STORAGE_FAILED` when durable persistence of a migrated V1 snapshot fails
   * (while keeping the migrated V2 snapshot available in session memory and preserving V1 in durable storage).
   */
  migrateAndPersist(input: unknown): MigrationResult {
    const migration = migratePersistedGame(input);
    if (migration.status !== 'SUCCESS') {
      return migration;
    }
    if (!migration.migratedFromV1) {
      return migration;
    }
    const writeRes = this.save(migration.snapshot);
    if (!writeRes.ok || !writeRes.durable) {
      return {
        status: 'STORAGE_FAILED',
        snapshot: migration.snapshot,
        migratedFromV1: true,
        errorCode: writeRes.ok
          ? (this.storage.health().lastErrorCode ?? 'WRITE_FAILED')
          : writeRes.errorCode,
        mode: writeRes.mode
      };
    }
    return migration;
  }

  /**
   * Reads, safely parses, migrates (V1 -> V2 if needed), validates cross-field invariants,
   * and persists the migrated V2 snapshot when safe (P02.7).
   */
  loadValidatedSession(options?: { persistMigratedV1?: boolean }): LoadSessionResult {
    const readRes = this.storage.getItem(SAVE_STORAGE_KEY);
    if (!readRes.ok || readRes.value === null) {
      return {
        status: 'EMPTY',
        durable: readRes.durable,
        mode: readRes.mode
      };
    }

    let parsed: unknown;
    try {
      parsed = parseBoundedJson(readRes.value, MAX_STORED_MATCH_CHARACTERS);
    } catch {
      const clearRes = this.storage.removeItem(SAVE_STORAGE_KEY);
      return {
        status: 'CORRUPT_DISCARDED',
        reason: 'MALFORMED_JSON',
        durable: clearRes.durable,
        mode: clearRes.mode
      };
    }

    if (options?.persistMigratedV1 ?? true) {
      const outcome = this.migrateAndPersist(parsed);
      if (outcome.status === 'UNSUPPORTED_VERSION') {
        // P02.7 §7: Preserve unsupported future-version save untouched; do NOT downgrade or clear!
        return {
          status: 'UNSUPPORTED_VERSION',
          version: outcome.version,
          durable: readRes.durable,
          mode: readRes.mode
        };
      }
      if (outcome.status === 'STORAGE_FAILED') {
        // P02.7 §6: Durable write failed (e.g. QuotaExceeded), so original V1 remains intact in localStorage
        // while migrated V2 is authoritative in memory (`durable: false`)!
        return {
          status: 'SUCCESS',
          snapshot: outcome.snapshot,
          migratedFromV1: true,
          migrationPersistedDurably: false,
          durable: false,
          mode: outcome.mode
        };
      }
      if (outcome.status !== 'SUCCESS') {
        const clearRes = this.storage.removeItem(SAVE_STORAGE_KEY);
        return {
          status: 'CORRUPT_DISCARDED',
          reason: outcome.reason,
          durable: clearRes.durable,
          mode: clearRes.mode
        };
      }
      return {
        status: 'SUCCESS',
        snapshot: outcome.snapshot,
        migratedFromV1: outcome.migratedFromV1,
        migrationPersistedDurably: true,
        durable: outcome.migratedFromV1 ? true : readRes.durable,
        mode: outcome.migratedFromV1 ? 'persistent' : readRes.mode
      };
    }

    const migration = migratePersistedGame(parsed);
    if (migration.status === 'UNSUPPORTED_VERSION') {
      return {
        status: 'UNSUPPORTED_VERSION',
        version: migration.version,
        durable: readRes.durable,
        mode: readRes.mode
      };
    }
    if (migration.status !== 'SUCCESS') {
      const clearRes = this.storage.removeItem(SAVE_STORAGE_KEY);
      return {
        status: 'CORRUPT_DISCARDED',
        reason: migration.reason,
        durable: clearRes.durable,
        mode: clearRes.mode
      };
    }

    return {
      status: 'SUCCESS',
      snapshot: migration.snapshot,
      migratedFromV1: migration.migratedFromV1,
      migrationPersistedDurably: !migration.migratedFromV1,
      durable: readRes.durable,
      mode: readRes.mode
    };
  }

  /**
   * Non-destructive inspection of the current stored snapshot (`hasResumableMatch` backing check).
   * Does not mutate storage or discard unsupported future saves.
   */
  inspectStoredSnapshot(durableOnly = false): {
    resumable: ResumableMatchSummary | null;
    completedSnapshot: PersistedGameV2 | null;
    unsupportedVersion: number | null;
  } {
    const readRes = this.storage.getItem(SAVE_STORAGE_KEY);
    if (!readRes.ok || readRes.value === null || (durableOnly && !readRes.durable)) {
      return { resumable: null, completedSnapshot: null, unsupportedVersion: null };
    }
    let parsed: unknown;
    try {
      parsed = parseBoundedJson(readRes.value, MAX_STORED_MATCH_CHARACTERS);
    } catch {
      return { resumable: null, completedSnapshot: null, unsupportedVersion: null };
    }
    const migration = migratePersistedGame(parsed);
    if (migration.status === 'UNSUPPORTED_VERSION') {
      return { resumable: null, completedSnapshot: null, unsupportedVersion: migration.version };
    }
    if (migration.status !== 'SUCCESS') {
      return { resumable: null, completedSnapshot: null, unsupportedVersion: null };
    }
    if (migration.snapshot.engine.phase === 'GAME_OVER') {
      return { resumable: null, completedSnapshot: migration.snapshot, unsupportedVersion: null };
    }
    return {
      resumable: buildResumableSummary(migration.snapshot, readRes.durable),
      completedSnapshot: null,
      unsupportedVersion: null
    };
  }

  /**
   * Validates and persists a `PersistedGameV2` snapshot with optimistic cross-tab concurrency protection (P02.8).
   */
  saveValidatedSession(
    snapshot: PersistedGameV2,
    options?: {
      allowOverwriteExternal?: boolean;
      hadPriorDurableSaveForSession?: boolean;
      expectedBaseRevision?: number;
      tabId?: string;
    }
  ): SaveSessionResult {
    const validated = validatePersistedGameV2(snapshot);
    if (!validated.valid) {
      return {
        ok: false,
        reason: 'VALIDATION_FAILED',
        detail: validated.reason,
        durable: false,
        mode: this.storage.health().mode
      };
    }

    // Optimistic multi-tab stale-write & anti-resurrection check against durable storage
    if (!options?.allowOverwriteExternal) {
      const durablePeek = this.storage.peekDurableItem(SAVE_STORAGE_KEY);
      if (durablePeek.ok) {
        if (durablePeek.value === null) {
          // If this session was previously written durably by this tab and durable storage is now empty,
          // another tab discarded the match — block automatic stale resurrection!
          if (options?.hadPriorDurableSaveForSession) {
            return {
              ok: false,
              reason: 'CONFLICT_DETECTED',
              detail: 'EXTERNAL_DISCARD',
              durable: false,
              mode: durablePeek.mode
            };
          }
        } else {
          try {
            const remote = parseBoundedJson(durablePeek.value, MAX_STORED_MATCH_CHARACTERS) as {
              version?: unknown;
              sessionId?: unknown;
              revision?: unknown;
              lastWriterTabId?: unknown;
            };
            // Never overwrite an unsupported future version unless user explicitly discards/replaces
            if (typeof remote?.version === 'number' && remote.version > 2) {
              return {
                ok: false,
                reason: 'CONFLICT_DETECTED',
                detail: 'UNSUPPORTED_FUTURE_VERSION_PRESENT',
                durable: false,
                mode: durablePeek.mode
              };
            }
            // If another tab replaced our previously durable session with a brand-new sessionId, block stale overwrite!
            if (
              options?.hadPriorDurableSaveForSession &&
              typeof remote?.sessionId === 'string' &&
              remote.sessionId !== validated.state.sessionId
            ) {
              return {
                ok: false,
                reason: 'CONFLICT_DETECTED',
                detail: 'EXTERNAL_SESSION_REPLACED',
                durable: false,
                mode: durablePeek.mode
              };
            }
            if (
              remote &&
              typeof remote.sessionId === 'string' &&
              typeof remote.revision === 'number' &&
              remote.sessionId === validated.state.sessionId
            ) {
              const writtenByOtherTab =
                Boolean(options?.tabId) &&
                Boolean(remote.lastWriterTabId) &&
                remote.lastWriterTabId !== options?.tabId;
              const remoteExceededBase =
                options?.expectedBaseRevision !== undefined &&
                remote.revision > options.expectedBaseRevision;
              const remoteAtLeastCandidate = remote.revision >= validated.state.revision;

              if (remoteExceededBase || (remoteAtLeastCandidate && writtenByOtherTab)) {
                return {
                  ok: false,
                  reason: 'CONFLICT_DETECTED',
                  detail: 'REMOTE_REVISION_NEWER',
                  durable: false,
                  mode: durablePeek.mode
                };
              }
            }
          } catch {
            // Corrupt remote entry may be safely overwritten by a valid active session
          }
        }
      }
    }

    const writeRes = this.save(validated.state);
    if (!writeRes.ok) {
      if (writeRes.errorCode === 'STALE_WRITE') {
        return {ok: false, reason: 'CONFLICT_DETECTED', detail: 'STALE_NATIVE_CHECKPOINT', durable: false, mode: writeRes.mode};
      }
      return {
        ok: false,
        reason: 'STORAGE_FAILED',
        errorCode: writeRes.errorCode,
        durable: false,
        mode: writeRes.mode
      };
    }

    return {
      ok: true,
      durable: writeRes.durable,
      mode: writeRes.mode,
      revision: validated.state.revision
    };
  }
}
