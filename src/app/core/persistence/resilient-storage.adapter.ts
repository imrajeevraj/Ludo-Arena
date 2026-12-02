import { Inject, Injectable, Optional, signal } from '@angular/core';
import {
  StorageAdapter,
  StorageErrorCode,
  StorageHealth,
  StorageMode,
  StorageOperationResult
} from '../models/storage.models';
import { BrowserStorageAdapter } from './browser-storage.adapter';
import { MAX_STORED_MATCH_CHARACTERS, parseBoundedJson } from './bounded-json';
import { MemoryStorageAdapter } from './memory-storage.adapter';
import { PRIMARY_STORAGE_ADAPTER } from './storage-adapter';

interface KeyAuthorityState {
  /** True when the latest in-memory value is newer than durable storage because a durable write failed */
  memoryAuthoritative: boolean;
  /** True when a logical delete occurred while durable removeItem failed (prevents save resurrection) */
  deletedTombstone: boolean;
}

/**
 * Fault-tolerant storage coordinator (P02.1 / REC-018).
 *
 * Guarantees:
 * 1. Never throws on missing storage, `SecurityError`, `QuotaExceededError`, or failed removals.
 * 2. Automatically falls back to `MemoryStorageAdapter` (`durable: false`, `mode: 'memory-only'`).
 * 3. Tracks per-key authority & deletion tombstones so a failed durable write or failed durable removal
 *    can NEVER cause an older or deleted `localStorage` entry to resurrect on subsequent reads!
 * 4. Safely reconciles tombstones or authoritative in-memory values when durable storage recovers,
 *    extracting version/revision metadata where applicable so a newer external durable snapshot is never
 *    blindly overwritten.
 */
@Injectable({ providedIn: 'root' })
export class ResilientStorageAdapter implements StorageAdapter {
  private readonly primary: StorageAdapter;
  private readonly fallback: MemoryStorageAdapter;
  private readonly authorityByKey = new Map<string, KeyAuthorityState>();
  private readonly healthState = signal<StorageHealth>({
    mode: 'persistent',
    durable: true
  });

  readonly health = this.healthState.asReadonly();

  constructor(
    @Optional() @Inject(PRIMARY_STORAGE_ADAPTER) primary?: StorageAdapter,
    @Optional() fallback?: MemoryStorageAdapter
  ) {
    this.primary = primary ?? new BrowserStorageAdapter();
    this.fallback = fallback ?? new MemoryStorageAdapter();
  }

  get durable(): boolean {
    return this.healthState().durable;
  }

  isAvailable(): boolean {
    return this.primary.isAvailable() || this.fallback.isAvailable();
  }

  /**
   * Notifies `ResilientStorageAdapter` when an asynchronous native primary write or removal
   * rejects after optimistic mirror enqueueing (`P06.3 §2`), immediately downgrading reported
   * durability to `memory-only` and preserving memory authority / deletion tombstones.
   */
  notifyAsyncPrimaryFailure(key: string, errorCode: StorageErrorCode): void {
    const memRes = this.fallback.getItem(key);
    const hasMemValue = memRes.ok && memRes.value !== null;
    this.authorityByKey.set(key, {
      memoryAuthoritative: hasMemValue,
      deletedTombstone: !hasMemValue
    });
    this.recordDegraded('memory-only', errorCode);
  }

  /**
   * Reads directly from durable primary storage WITHOUT masking by memory fallback,
   * used strictly for multi-tab remote revision inspection when durable storage is healthy.
   */
  peekDurableItem(key: string): StorageOperationResult<string | null> {
    return this.primary.getItem(key);
  }

  getItem(key: string): StorageOperationResult<string | null> {
    const auth = this.authorityByKey.get(key);

    // 1. Tombstone check: if key was logically deleted while durable removal failed,
    // attempt to flush the pending removal to primary and NEVER resurrect the deleted value!
    if (auth?.deletedTombstone) {
      const retryRemove = this.primary.removeItem(key);
      if (retryRemove.ok) {
        this.authorityByKey.delete(key);
        this.recordHealthyRead();
        return { ok: true, value: null, durable: true, mode: 'persistent' };
      }
      this.recordDegraded('memory-only', retryRemove.errorCode);
      return { ok: true, value: null, durable: false, mode: 'memory-only' };
    }

    // 2. Authoritative in-memory state check: if a previous durable write failed,
    // memory holds the newer snapshot — never return a stale durable snapshot!
    if (auth?.memoryAuthoritative) {
      const memRes = this.fallback.getItem(key);
      const memVal = memRes.ok ? memRes.value : null;
      if (memVal !== null) {
        const reconciled = this.tryReconcileToPrimary(key, memVal);
        if (reconciled === 'FLUSHED_TO_DURABLE') {
          return { ok: true, value: memVal, durable: true, mode: 'persistent' };
        }
        if (reconciled === 'ADOPTED_NEWER_DURABLE') {
          const latestDurable = this.primary.getItem(key);
          if (latestDurable.ok) {
            this.fallback.setItem(key, latestDurable.value ?? '');
            return { ok: true, value: latestDurable.value, durable: true, mode: 'persistent' };
          }
        }
      }
      return {
        ok: true,
        value: memVal,
        durable: false,
        mode: 'memory-only'
      };
    }

    // 3. Normal primary durable read
    const primaryRes = this.primary.getItem(key);
    if (primaryRes.ok) {
      if (primaryRes.value !== null) {
        this.fallback.setItem(key, primaryRes.value);
      } else {
        this.fallback.removeItem(key);
      }
      this.recordHealthyRead();
      return primaryRes;
    }

    // 4. Primary read failed (e.g. SecurityError) -> fall back to session-local memory
    const memRes = this.fallback.getItem(key);
    if (memRes.ok) {
      this.recordDegraded('memory-only', primaryRes.errorCode);
      return {
        ok: true,
        value: memRes.value,
        durable: false,
        mode: 'memory-only'
      };
    }

    this.recordDegraded('unavailable', primaryRes.errorCode);
    return {
      ok: false,
      errorCode: primaryRes.errorCode,
      durable: false,
      mode: 'unavailable'
    };
  }

  setItem(key: string, value: string): StorageOperationResult<void> {
    const primaryWrite = this.primary.setItem(key, value);
    if (!primaryWrite.ok && primaryWrite.errorCode === 'STALE_WRITE') return primaryWrite;
    const memWrite = this.fallback.setItem(key, value);

    if (primaryWrite.ok) {
      this.authorityByKey.set(key, {
        memoryAuthoritative: false,
        deletedTombstone: false
      });
      if (primaryWrite.durable) {
        this.healthState.set({ mode: 'persistent', durable: true, lastSuccessfulWriteAt: Date.now() });
      }
      return primaryWrite;
    }

    if (memWrite.ok) {
      this.authorityByKey.set(key, {
        memoryAuthoritative: true,
        deletedTombstone: false
      });
      this.recordDegraded('memory-only', primaryWrite.errorCode);
      return {
        ok: true,
        value: undefined,
        durable: false,
        mode: 'memory-only'
      };
    }

    this.recordDegraded('unavailable', primaryWrite.errorCode);
    return {
      ok: false,
      errorCode: primaryWrite.errorCode,
      durable: false,
      mode: 'unavailable'
    };
  }

  removeItem(key: string): StorageOperationResult<void> {
    this.fallback.removeItem(key);
    const primaryRemove = this.primary.removeItem(key);

    if (primaryRemove.ok) {
      this.authorityByKey.delete(key);
      this.recordHealthyRead();
      return primaryRemove;
    }

    // Record deletion tombstone so stale durable value cannot resurrect on subsequent getItem()!
    this.authorityByKey.set(key, {
      memoryAuthoritative: false,
      deletedTombstone: true
    });
    this.recordDegraded('memory-only', primaryRemove.errorCode);
    return {
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    };
  }

  /**
   * Reconciles an authoritative in-memory entry when durable storage becomes available again (P02.1 §4).
   * Compares sessionId & revision metadata so a newer durable snapshot written externally is never
   * blindly overwritten by an older memory snapshot.
   */
  private tryReconcileToPrimary(
    key: string,
    memVal: string
  ): 'FLUSHED_TO_DURABLE' | 'ADOPTED_NEWER_DURABLE' | 'STILL_DEGRADED' {
    const existingDurable = this.primary.getItem(key);
    if (!existingDurable.ok) {
      this.recordDegraded('memory-only', existingDurable.errorCode);
      return 'STILL_DEGRADED';
    }

    if (existingDurable.value !== null) {
      const memMeta = this.extractRevisionMeta(memVal);
      const durMeta = this.extractRevisionMeta(existingDurable.value);
      if (
        memMeta &&
        durMeta &&
        memMeta.sessionId === durMeta.sessionId &&
        durMeta.revision > memMeta.revision
      ) {
        this.authorityByKey.set(key, { memoryAuthoritative: false, deletedTombstone: false });
        this.recordHealthyRead();
        return 'ADOPTED_NEWER_DURABLE';
      }
    }

    const writeRes = this.primary.setItem(key, memVal);
    if (writeRes.ok) {
      this.authorityByKey.set(key, { memoryAuthoritative: false, deletedTombstone: false });
      this.healthState.set({
        mode: 'persistent',
        durable: true,
        lastSuccessfulWriteAt: Date.now()
      });
      return 'FLUSHED_TO_DURABLE';
    }

    this.recordDegraded('memory-only', writeRes.errorCode);
    return 'STILL_DEGRADED';
  }

  private extractRevisionMeta(raw: string): { sessionId: string; revision: number } | null {
    try {
      const parsed = parseBoundedJson(raw, MAX_STORED_MATCH_CHARACTERS) as { sessionId?: unknown; revision?: unknown };
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.sessionId === 'string' &&
        typeof parsed.revision === 'number' &&
        Number.isSafeInteger(parsed.revision)
      ) {
        return { sessionId: parsed.sessionId, revision: parsed.revision };
      }
    } catch {
      // Non-session JSON entry (e.g. preferences); safe to flush memory authority
    }
    return null;
  }

  private recordHealthyRead(): void {
    const prev = this.healthState();
    // Do not claim write durability if the previous error was QUOTA_EXCEEDED until a write actually succeeds
    if (prev.lastErrorCode === 'QUOTA_EXCEEDED' && !prev.durable) {
      return;
    }
    this.healthState.set({
      mode: 'persistent',
      durable: true,
      lastSuccessfulWriteAt: prev.lastSuccessfulWriteAt
    });
  }

  private recordDegraded(mode: StorageMode, errorCode: StorageErrorCode): void {
    const prev = this.healthState();
    this.healthState.set({
      mode,
      durable: false,
      lastErrorCode: errorCode,
      lastSuccessfulWriteAt: prev.lastSuccessfulWriteAt
    });
  }
}
