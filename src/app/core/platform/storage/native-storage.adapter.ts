import { Inject, Injectable, Optional, computed, signal } from '@angular/core';
import { SAVE_STORAGE_KEY } from '../../models/persistence.models';
import {
  LEGACY_MUTED_KEY,
  LEGACY_THEME_KEY,
  PREFS_STORAGE_KEY
} from '../../models/preferences.models';
import {
  StorageAdapter,
  StorageErrorCode,
  StorageOperationResult
} from '../../models/storage.models';
import { migratePersistedGame } from '../../persistence/game-save-migrator';
import { MAX_STORED_MATCH_CHARACTERS, parseBoundedJson } from '../../persistence/bounded-json';
import { NATIVE_KV_DRIVER, NativeKeyValueDriver } from '../platform.models';
import { createCapacitorKeyValueDriver, NATIVE_WEBVIEW_MIGRATION_MARKER } from './capacitor-kv.driver';

import { isValidPreferencesObject } from '../../persistence/preferences-validator';

export { NATIVE_WEBVIEW_MIGRATION_MARKER } from './capacitor-kv.driver';

const PRELOADED_KEYS = [
  PREFS_STORAGE_KEY,
  SAVE_STORAGE_KEY,
  LEGACY_THEME_KEY,
  LEGACY_MUTED_KEY,
  NATIVE_WEBVIEW_MIGRATION_MARKER
] as const;

export interface NativeStorageInitReport {
  readonly initialized: boolean;
  readonly backendName: string;
  readonly durableAvailable: boolean;
  readonly migratedSaveFromWebView: boolean;
  readonly migratedSaveFromV1: boolean;
  readonly migratedPrefsFromWebView: boolean;
  readonly migrationInterrupted: boolean;
  readonly durationMs: number;
}

interface RevisionMeta {
  readonly sessionId: string;
  readonly revision: number;
}

function extractSessionRevision(raw: string): RevisionMeta | null {
  try {
    const parsed = parseBoundedJson(raw, MAX_STORED_MATCH_CHARACTERS) as { sessionId?: unknown; revision?: unknown };
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof parsed.sessionId === 'string' &&
      parsed.sessionId.length > 0 &&
      typeof parsed.revision === 'number' &&
      Number.isSafeInteger(parsed.revision) &&
      parsed.revision >= 0
    ) {
      return { sessionId: parsed.sessionId, revision: parsed.revision };
    }
  } catch {
    // Non-session JSON value (e.g. preferences)
  }
  return null;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Hybrid Android-Native Storage Adapter (`P06.3` / `REC-032`).
 *
 * Architectural Guarantees:
 * 1. Explicit Initialization Barrier (`initialize()`): Preloads `ludo-arena-prefs` and `ludo-arena-save`
 *    into a preloaded reactive mirror BEFORE Angular mounts `App`, eliminating startup races.
 * 2. Verified One-Time WebView Legacy Migration: Migrates V1/V2 saves & preferences present in the
 *    Android WebView's `localStorage` into native storage, verifying read-back durability BEFORE
 *    removing the legacy WebView entry.
 * 3. Revision-Aware Serialized Write Queue: Enforces monotonic per-session revision ordering (`0` stale
 *    overwrites) and executes native writes sequentially on a FIFO Promise chain.
 * 4. Honest Durability Accounting: Distinguishes queued writes (`pendingWriteCount() > 0`) from confirmed
 *    native commits (`flushPendingWrites()`), and immediately notifies `ResilientStorageAdapter` if an
 *    asynchronous native write or removal rejects.
 */
@Injectable({ providedIn: 'root' })
export class NativeStorageAdapter implements StorageAdapter {
  private readonly driver: NativeKeyValueDriver;
  private readonly mirror = new Map<string, string>();
  private readonly pendingByKey = new Map<string, symbol>();
  private readonly retiredSaveSessions = new Set<string>();
  private readonly revisionByKey = new Map<string, RevisionMeta>();
  private readonly asyncFailureListeners = new Set<
    (key: string, errorCode: StorageErrorCode) => void
  >();

  private initPromise: Promise<NativeStorageInitReport> | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private lastWriteBatchOk = true;

  private readonly initializedSignal = signal<boolean>(false);
  private readonly nativeHealthySignal = signal<boolean>(true);
  private readonly pendingWriteCountSignal = signal<number>(0);
  private readonly lastConfirmedRevisionSignal = signal<number>(0);
  private readonly staleWritesRejectedSignal = signal<number>(0);
  private readonly failedWritesSignal = signal<number>(0);
  private readonly lastWriteLatencyMsSignal = signal<number>(0);

  readonly initialized = this.initializedSignal.asReadonly();
  readonly nativeHealthy = this.nativeHealthySignal.asReadonly();
  readonly pendingWriteCount = this.pendingWriteCountSignal.asReadonly();
  readonly hasPendingWrites = computed<boolean>(() => this.pendingWriteCountSignal() > 0);
  readonly lastConfirmedRevision = this.lastConfirmedRevisionSignal.asReadonly();
  readonly staleWritesRejected = this.staleWritesRejectedSignal.asReadonly();
  readonly failedWrites = this.failedWritesSignal.asReadonly();
  readonly lastWriteLatencyMs = this.lastWriteLatencyMsSignal.asReadonly();

  constructor(@Optional() @Inject(NATIVE_KV_DRIVER) driver?: NativeKeyValueDriver) {
    this.driver = driver ?? createCapacitorKeyValueDriver();
  }

  get backendName(): string {
    return this.driver.backendName;
  }

  get durable(): boolean {
    return this.initializedSignal() && this.nativeHealthySignal();
  }

  isAvailable(): boolean {
    return this.initializedSignal() && this.nativeHealthySignal();
  }

  onAsyncFailure(listener: (key: string, errorCode: StorageErrorCode) => void): () => void {
    this.asyncFailureListeners.add(listener);
    return () => this.asyncFailureListeners.delete(listener);
  }

  /**
   * Explicit startup barrier awaited by `provideAppInitializer` on Android (`P06.3 §2`).
   */
  initialize(
    legacyWebStorage?: Pick<Storage, 'getItem' | 'removeItem'> | null
  ): Promise<NativeStorageInitReport> {
    if (!this.initPromise) {
      this.initPromise = this.performInitialization(legacyWebStorage);
    }
    return this.initPromise;
  }

  getItem(key: string): StorageOperationResult<string | null> {
    if (!this.initializedSignal() || !this.nativeHealthySignal()) {
      return {
        ok: false,
        errorCode: !this.initializedSignal() ? 'STORAGE_UNAVAILABLE' : 'READ_FAILED',
        durable: false,
        mode: 'unavailable'
      };
    }
    const value = this.mirror.has(key) ? (this.mirror.get(key) ?? null) : null;
    return {
      ok: true,
      value,
      durable: !this.pendingByKey.has(key),
      mode: 'persistent'
    };
  }

  setItem(key: string, value: string): StorageOperationResult<void> {
    if (!this.initializedSignal() || !this.nativeHealthySignal()) {
      return {
        ok: false,
        errorCode: !this.initializedSignal() ? 'STORAGE_UNAVAILABLE' : 'WRITE_FAILED',
        durable: false,
        mode: 'unavailable'
      };
    }

    const candidateMeta = extractSessionRevision(value);
    const currentMeta = this.revisionByKey.get(key);
    const sameSession = candidateMeta && currentMeta && candidateMeta.sessionId === currentMeta.sessionId;
    const staleRevision = sameSession && (candidateMeta.revision < currentMeta.revision ||
      (candidateMeta.revision === currentMeta.revision && value !== this.mirror.get(key)));
    if (candidateMeta && (staleRevision || (key === SAVE_STORAGE_KEY && this.retiredSaveSessions.has(candidateMeta.sessionId)))) {
      this.staleWritesRejectedSignal.update(n => n + 1);
      return {
        ok: false,
        errorCode: 'STALE_WRITE',
        durable: false,
        mode: 'persistent'
      };
    }

    if (key === SAVE_STORAGE_KEY && currentMeta && candidateMeta && !sameSession) {
      this.retiredSaveSessions.add(currentMeta.sessionId);
    }
    this.mirror.set(key, value);
    if (candidateMeta) {
      this.revisionByKey.set(key, candidateMeta);
    } else {
      this.revisionByKey.delete(key);
    }

    this.enqueueNativeOperation(key, 'set', value, candidateMeta);

    return {
      ok: true,
      value: undefined,
      durable: false,
      mode: 'persistent'
    };
  }

  removeItem(key: string): StorageOperationResult<void> {
    if (!this.initializedSignal() || !this.nativeHealthySignal()) {
      return {
        ok: false,
        errorCode: !this.initializedSignal() ? 'STORAGE_UNAVAILABLE' : 'REMOVE_FAILED',
        durable: false,
        mode: 'unavailable'
      };
    }

    const previous = this.revisionByKey.get(key);
    if (key === SAVE_STORAGE_KEY && previous) this.retiredSaveSessions.add(previous.sessionId);
    this.mirror.delete(key);
    this.revisionByKey.delete(key);
    this.enqueueNativeOperation(key, 'remove', undefined, null);

    return {
      ok: true,
      value: undefined,
      durable: false,
      mode: 'persistent'
    };
  }

  /**
   * Awaits completion of all in-flight serialized native writes and confirms whether every write
   * was durably committed to native Android storage (`P06.3 §2` & `§3`).
   */
  async flushPendingWrites(): Promise<{
    ok: boolean;
    durable: boolean;
    pendingCount: number;
    confirmedRevision: number;
  }> {
    await this.writeChain;
    const ok = this.nativeHealthySignal() && this.lastWriteBatchOk;
    return {
      ok,
      durable: ok && this.initializedSignal(),
      pendingCount: this.pendingWriteCountSignal(),
      confirmedRevision: this.lastConfirmedRevisionSignal()
    };
  }

  private enqueueNativeOperation(
    key: string,
    kind: 'set' | 'remove',
    value: string | undefined,
    meta: RevisionMeta | null
  ): void {
    this.pendingWriteCountSignal.update(n => n + 1);
    const operation = Symbol();
    this.pendingByKey.set(key, operation);
    const expectedSnapshotValue = value;

    this.writeChain = this.writeChain
      .then(async () => {
        const t0 = nowMs();
        try {
          if (kind === 'set' && expectedSnapshotValue !== undefined) {
            // Skip superseded intermediate payload for same session if a newer revision already entered mirror,
            // UNLESS this is the latest value currently in mirror or a different sessionId!
            const latestMirror = this.mirror.get(key);
            if (latestMirror !== undefined && latestMirror !== expectedSnapshotValue) {
              if (!meta) {
                // Superseded intermediate preference/key write: latest queued entry will persist final value
                return;
              }
              const latestMeta = extractSessionRevision(latestMirror);
              if (
                latestMeta &&
                meta.sessionId === latestMeta.sessionId &&
                latestMeta.revision > meta.revision
              ) {
                return;
              }
            }
            await this.driver.setItem(key, expectedSnapshotValue);
            if (meta) {
              this.lastConfirmedRevisionSignal.set(meta.revision);
            }
          } else if (kind === 'remove') {
            // Only remove if a newer setItem hasn't re-populated the key while queued
            if (!this.mirror.has(key)) {
              await this.driver.removeItem(key);
            }
          }
          this.lastWriteLatencyMsSignal.set(Number((nowMs() - t0).toFixed(2)));
          this.lastWriteBatchOk = true;
        } catch {
          this.lastWriteBatchOk = false;
          this.nativeHealthySignal.set(false);
          this.failedWritesSignal.update(n => n + 1);
          const code: StorageErrorCode = kind === 'remove' ? 'REMOVE_FAILED' : 'WRITE_FAILED';
          for (const cb of this.asyncFailureListeners) {
            try {
              cb(key, code);
            } catch {
              // Listener errors never escape
            }
          }
        } finally {
          if (this.pendingByKey.get(key) === operation) this.pendingByKey.delete(key);
          this.pendingWriteCountSignal.update(n => Math.max(0, n - 1));
        }
      })
      .catch(() => undefined);
  }

  private async performInitialization(
    legacyWebStorage?: Pick<Storage, 'getItem' | 'removeItem'> | null
  ): Promise<NativeStorageInitReport> {
    const start = nowMs();
    let migratedSaveFromWebView = false;
    let migratedSaveFromV1 = false;
    let migratedPrefsFromWebView = false;
    let migrationInterrupted = false;

    try {
      for (const key of PRELOADED_KEYS) {
        const raw = await this.driver.getItem(key);
        if (typeof raw === 'string') {
          this.mirror.set(key, raw);
          const meta = extractSessionRevision(raw);
          if (meta) {
            this.revisionByKey.set(key, meta);
            if (meta.revision > this.lastConfirmedRevisionSignal()) {
              this.lastConfirmedRevisionSignal.set(meta.revision);
            }
          }
        }
      }

      // Migrate in-place native V1 save if present
      const existingNativeSave = this.mirror.get(SAVE_STORAGE_KEY);
      if (existingNativeSave !== undefined) {
        try {
          const parsedNative = JSON.parse(existingNativeSave) as unknown;
          const mig = migratePersistedGame(parsedNative);
          if (mig.status === 'SUCCESS' && mig.migratedFromV1) {
            const v2Json = JSON.stringify(mig.snapshot);
            const ok = await this.writeAndVerifyDurable(SAVE_STORAGE_KEY, v2Json);
            if (ok) {
              this.mirror.set(SAVE_STORAGE_KEY, v2Json);
              this.revisionByKey.set(SAVE_STORAGE_KEY, {
                sessionId: mig.snapshot.sessionId,
                revision: mig.snapshot.revision
              });
              this.lastConfirmedRevisionSignal.set(mig.snapshot.revision);
              migratedSaveFromV1 = true;
            } else {
              migrationInterrupted = true;
            }
          }
        } catch {
          // Leave corrupt handling to GamePersistenceService.loadValidatedSession()
        }
      }

      // One-time WebView localStorage -> Native Storage migration when legacy data exists in WebView (`P06.3 §4`)
      if (legacyWebStorage && !this.mirror.has(NATIVE_WEBVIEW_MIGRATION_MARKER)) {
        const legacyRes = await this.migrateFromLegacyWebViewStorage(legacyWebStorage);
        migratedSaveFromWebView = legacyRes.migratedSave;
        migratedSaveFromV1 = migratedSaveFromV1 || legacyRes.migratedFromV1;
        migratedPrefsFromWebView = legacyRes.migratedPrefs;
        migrationInterrupted = migrationInterrupted || legacyRes.interrupted;

        if (!legacyRes.interrupted) {
          const markerOk = await this.writeAndVerifyDurable(
            NATIVE_WEBVIEW_MIGRATION_MARKER,
            'true'
          );
          if (markerOk) {
            this.mirror.set(NATIVE_WEBVIEW_MIGRATION_MARKER, 'true');
          }
        }
      }

      this.nativeHealthySignal.set(true);
      this.initializedSignal.set(true);
      return {
        initialized: true,
        backendName: this.driver.backendName,
        durableAvailable: true,
        migratedSaveFromWebView,
        migratedSaveFromV1,
        migratedPrefsFromWebView,
        migrationInterrupted,
        durationMs: Number((nowMs() - start).toFixed(2))
      };
    } catch {
      this.nativeHealthySignal.set(false);
      this.initializedSignal.set(false);
      return {
        initialized: false,
        backendName: this.driver.backendName,
        durableAvailable: false,
        migratedSaveFromWebView: false,
        migratedSaveFromV1: false,
        migratedPrefsFromWebView: false,
        migrationInterrupted: true,
        durationMs: Number((nowMs() - start).toFixed(2))
      };
    }
  }

  private async migrateFromLegacyWebViewStorage(
    legacy: Pick<Storage, 'getItem' | 'removeItem'>
  ): Promise<{
    migratedSave: boolean;
    migratedFromV1: boolean;
    migratedPrefs: boolean;
    interrupted: boolean;
  }> {
    let migratedSave = false;
    let migratedFromV1 = false;
    let migratedPrefs = false;
    let interrupted = false;

    // 1. Preferences migration (only if native prefs not yet present)
    if (!this.mirror.has(PREFS_STORAGE_KEY)) {
      for (const prefKey of [PREFS_STORAGE_KEY, LEGACY_THEME_KEY, LEGACY_MUTED_KEY]) {
        let rawLegacy: string | null = null;
        try {
          rawLegacy = legacy.getItem(prefKey);
        } catch {
          interrupted = true;
        }
        if (rawLegacy !== null && !this.mirror.has(prefKey)) {
          try {
            if (prefKey === PREFS_STORAGE_KEY && !isValidPreferencesObject(JSON.parse(rawLegacy))) continue;
            if (prefKey === LEGACY_THEME_KEY && !['light', 'dark'].includes(rawLegacy)) continue;
            if (prefKey === LEGACY_MUTED_KEY && !['true', 'false'].includes(rawLegacy)) continue;
          } catch {
            continue;
          }
          const ok = await this.writeAndVerifyDurable(prefKey, rawLegacy);
          if (ok) {
            this.mirror.set(prefKey, rawLegacy);
            migratedPrefs = true;
            try {
              legacy.removeItem(prefKey);
            } catch {
              // Safe to ignore legacy cleanup restriction after durable copy succeeded
            }
          } else {
            interrupted = true;
          }
        }
      }
    }

    // 2. Match save migration (only if native save not yet present)
    if (!this.mirror.has(SAVE_STORAGE_KEY)) {
      let rawSave: string | null = null;
      try {
        rawSave = legacy.getItem(SAVE_STORAGE_KEY);
      } catch {
        interrupted = true;
      }
      if (rawSave !== null) {
        try {
          const parsed = JSON.parse(rawSave) as unknown;
          const mig = migratePersistedGame(parsed);
          if (mig.status === 'SUCCESS') {
            const targetPayload = JSON.stringify(mig.snapshot);
            const ok = await this.writeAndVerifyDurable(SAVE_STORAGE_KEY, targetPayload);
            if (ok) {
              this.mirror.set(SAVE_STORAGE_KEY, targetPayload);
              this.revisionByKey.set(SAVE_STORAGE_KEY, {
                sessionId: mig.snapshot.sessionId,
                revision: mig.snapshot.revision
              });
              this.lastConfirmedRevisionSignal.set(mig.snapshot.revision);
              migratedSave = true;
              migratedFromV1 = mig.migratedFromV1;
              // Remove legacy WebView save ONLY AFTER verified durable native write!
              try {
                legacy.removeItem(SAVE_STORAGE_KEY);
              } catch {
                // Ignore restricted legacy cleanup
              }
            } else {
              interrupted = true;
            }
          } else if (mig.status === 'UNSUPPORTED_VERSION') {
            // Preserve future-version save non-destructively without deleting legacy copy
            const ok = await this.writeAndVerifyDurable(SAVE_STORAGE_KEY, rawSave);
            if (ok) {
              this.mirror.set(SAVE_STORAGE_KEY, rawSave);
            } else {
              interrupted = true;
            }
          }
        } catch {
          // Malformed legacy JSON: leave untouched or ignore without crashing startup
        }
      }
    }

    return { migratedSave, migratedFromV1, migratedPrefs, interrupted };
  }

  private async writeAndVerifyDurable(key: string, expectedValue: string): Promise<boolean> {
    try {
      await this.driver.setItem(key, expectedValue);
      const readBack = await this.driver.getItem(key);
      return readBack === expectedValue;
    } catch {
      return false;
    }
  }
}
