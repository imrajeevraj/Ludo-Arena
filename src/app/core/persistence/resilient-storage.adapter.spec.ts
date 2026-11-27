import { describe, expect, it } from 'vitest';
import { StorageAdapter, StorageErrorCode } from '../models/storage.models';
import { MemoryStorageAdapter } from './memory-storage.adapter';
import { ResilientStorageAdapter } from './resilient-storage.adapter';

class ControllableDurableStorage implements StorageAdapter {
  readonly durable = true;
  readonly data = new Map<string, string>();
  failReads: StorageErrorCode | null = null;
  failWrites: StorageErrorCode | null = null;
  failRemoves: StorageErrorCode | null = null;

  isAvailable(): boolean {
    return this.failReads === null;
  }

  getItem(key: string) {
    if (this.failReads) {
      return { ok: false as const, errorCode: this.failReads, durable: false as const, mode: 'unavailable' as const };
    }
    return {
      ok: true as const,
      value: this.data.has(key) ? this.data.get(key)! : null,
      durable: true,
      mode: 'persistent' as const
    };
  }

  setItem(key: string, value: string) {
    if (this.failWrites) {
      return { ok: false as const, errorCode: this.failWrites, durable: false as const, mode: 'unavailable' as const };
    }
    this.data.set(key, value);
    return { ok: true as const, value: undefined, durable: true, mode: 'persistent' as const };
  }

  removeItem(key: string) {
    if (this.failRemoves) {
      return { ok: false as const, errorCode: this.failRemoves, durable: false as const, mode: 'unavailable' as const };
    }
    this.data.delete(key);
    return { ok: true as const, value: undefined, durable: true, mode: 'persistent' as const };
  }
}

describe('P02.1 — ResilientStorageAdapter Fallback, Tombstone & Reconciliation Suite (REC-018)', () => {
  it('writes durably when healthy and degrades automatically to memory-only on QuotaExceededError', () => {
    const primary = new ControllableDurableStorage();
    const fallback = new MemoryStorageAdapter();
    const resilient = new ResilientStorageAdapter(primary, fallback);

    const firstWrite = resilient.setItem(
      'ludo-arena-save',
      JSON.stringify({ sessionId: 's1', revision: 1 })
    );
    expect(firstWrite.durable).toBe(true);
    expect(resilient.health().mode).toBe('persistent');

    // Simulate quota failure on next write: memory must hold rev 2 and never return stale durable rev 1!
    primary.failWrites = 'QUOTA_EXCEEDED';
    const secondWrite = resilient.setItem(
      'ludo-arena-save',
      JSON.stringify({ sessionId: 's1', revision: 2 })
    );
    expect(secondWrite).toEqual({
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    });
    expect(resilient.health().durable).toBe(false);
    expect(resilient.health().lastErrorCode).toBe('QUOTA_EXCEEDED');

    // Reading while primary reads still work must return authoritative memory rev 2, NOT stale durable rev 1!
    const readWhileQuotaFull = resilient.getItem('ludo-arena-save');
    expect(readWhileQuotaFull.ok).toBe(true);
    if (readWhileQuotaFull.ok) {
      expect(JSON.parse(readWhileQuotaFull.value!)).toEqual({ sessionId: 's1', revision: 2 });
      expect(readWhileQuotaFull.durable).toBe(false);
    }

    // Once quota recovers, reading reconciles authoritative memory rev 2 into durable storage!
    primary.failWrites = null;
    const reconciledRead = resilient.getItem('ludo-arena-save');
    expect(reconciledRead.ok && reconciledRead.durable).toBe(true);
    expect(JSON.parse(primary.data.get('ludo-arena-save')!)).toEqual({ sessionId: 's1', revision: 2 });
  });

  it('prevents older memory state from overwriting a newer durable revision on recovery', () => {
    const primary = new ControllableDurableStorage();
    const fallback = new MemoryStorageAdapter();
    const resilient = new ResilientStorageAdapter(primary, fallback);

    primary.failWrites = 'QUOTA_EXCEEDED';
    resilient.setItem('ludo-arena-save', JSON.stringify({ sessionId: 's1', revision: 2 }));

    // Another tab managed to commit revision 5 to durable storage, and quota clears
    primary.data.set('ludo-arena-save', JSON.stringify({ sessionId: 's1', revision: 5 }));
    primary.failWrites = null;

    const readRes = resilient.getItem('ludo-arena-save');
    expect(readRes.ok).toBe(true);
    if (readRes.ok) {
      expect(readRes.durable).toBe(true);
      expect(JSON.parse(readRes.value!)).toEqual({ sessionId: 's1', revision: 5 });
    }
  });

  it('prevents resurrection of a discarded game after a failed durable removeItem via deletion tombstone', () => {
    const primary = new ControllableDurableStorage();
    const fallback = new MemoryStorageAdapter();
    const resilient = new ResilientStorageAdapter(primary, fallback);

    resilient.setItem('ludo-arena-save', JSON.stringify({ sessionId: 's1', revision: 3 }));
    expect(primary.data.has('ludo-arena-save')).toBe(true);

    // Durable removeItem fails!
    primary.failRemoves = 'REMOVE_FAILED';
    const removeRes = resilient.removeItem('ludo-arena-save');
    expect(removeRes).toEqual({
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    });
    // Raw durable map still has the stale entry, but getItem MUST return null (never resurrect!)
    expect(primary.data.has('ludo-arena-save')).toBe(true);
    const readAfterFailedRemove = resilient.getItem('ludo-arena-save');
    expect(readAfterFailedRemove).toEqual({
      ok: true,
      value: null,
      durable: false,
      mode: 'memory-only'
    });

    // When durable remove recovers, getItem flushes the tombstone and deletes the stale durable entry
    primary.failRemoves = null;
    const readAfterRecovery = resilient.getItem('ludo-arena-save');
    expect(readAfterRecovery).toEqual({
      ok: true,
      value: null,
      durable: true,
      mode: 'persistent'
    });
    expect(primary.data.has('ludo-arena-save')).toBe(false);
  });

  it('falls back to memory-only when primary read throws SecurityError and reports unavailable if both fail', () => {
    const primary = new ControllableDurableStorage();
    const fallback = new MemoryStorageAdapter(4, 10);
    const resilient = new ResilientStorageAdapter(primary, fallback);

    primary.failReads = 'SECURITY_ERROR';
    primary.failWrites = 'SECURITY_ERROR';

    const writeRes = resilient.setItem('k', 'hello');
    expect(writeRes.ok && !writeRes.durable).toBe(true);

    const readRes = resilient.getItem('k');
    expect(readRes).toEqual({
      ok: true,
      value: 'hello',
      durable: false,
      mode: 'memory-only'
    });

    // Oversized write fails both primary and bounded fallback -> mode='unavailable'
    const bothFailed = resilient.setItem('huge', '0123456789abcdef');
    expect(bothFailed).toEqual({
      ok: false,
      errorCode: 'SECURITY_ERROR',
      durable: false,
      mode: 'unavailable'
    });
    expect(resilient.health().mode).toBe('unavailable');
  });
});
