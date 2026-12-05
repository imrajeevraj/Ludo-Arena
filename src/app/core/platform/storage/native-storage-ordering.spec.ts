import { ResilientStorageAdapter } from '../../persistence/resilient-storage.adapter';
import { describe, expect, it } from 'vitest';
import { SAVE_STORAGE_KEY } from '../../models/persistence.models';
import { NativeKeyValueDriver } from '../platform.models';
import { NativeStorageAdapter } from './native-storage.adapter';

describe('P06.3 — NativeStorageAdapter Revision Ordering & Out-of-Order Write Protection', () => {
  it('rejects stale out-of-order session revisions and serializes burst writes strictly in order', async () => {
    const persistedWrites: string[] = [];
    const store = new Map<string, string>();

    const slowDriver: NativeKeyValueDriver = {
      backendName: 'slow-serialized-driver',
      async getItem(key) {
        return store.get(key) ?? null;
      },
      async setItem(key, value) {
        await new Promise(resolve => setTimeout(resolve, 4));
        persistedWrites.push(value);
        store.set(key, value);
      },
      async removeItem(key) {
        await new Promise(resolve => setTimeout(resolve, 4));
        store.delete(key);
      }
    };

    const adapter = new NativeStorageAdapter(slowDriver);
    await adapter.initialize(null);

    // Burst revisions 1..5 synchronously while driver is asynchronous
    for (let rev = 1; rev <= 5; rev++) {
      const res = adapter.setItem(
        SAVE_STORAGE_KEY,
        JSON.stringify({ sessionId: 'sess-alpha', revision: rev })
      );
      expect(res.ok).toBe(true);
    }
    expect(adapter.hasPendingWrites()).toBe(true);

    // Attempt stale out-of-order write (revision 3 < current revision 5 for sess-alpha)
    const staleRes = adapter.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ sessionId: 'sess-alpha', revision: 3 })
    );
    expect(staleRes.ok).toBe(false);
    expect(adapter.staleWritesRejected()).toBe(1);

    const flushed = await adapter.flushPendingWrites();
    expect(flushed.ok).toBe(true);
    expect(flushed.pendingCount).toBe(0);
    expect(flushed.confirmedRevision).toBe(5);
    expect(JSON.parse(store.get(SAVE_STORAGE_KEY)!)).toEqual({
      sessionId: 'sess-alpha',
      revision: 5
    });

    // Starting a brand-new sessionId with revision 1 IS permitted
    const newSessionRes = adapter.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ sessionId: 'sess-beta', revision: 1 })
    );
    expect(newSessionRes.ok).toBe(true);
    await adapter.flushPendingWrites();
    expect(JSON.parse(store.get(SAVE_STORAGE_KEY)!).sessionId).toBe('sess-beta');
    expect(adapter.lastConfirmedRevision()).toBe(1);

    const resilient = new ResilientStorageAdapter(adapter);
    const late = resilient.setItem(SAVE_STORAGE_KEY, JSON.stringify({sessionId: 'sess-alpha', revision: 99}));
    expect(late).toMatchObject({ok: false, errorCode: 'STALE_WRITE'});
    expect(resilient.getItem(SAVE_STORAGE_KEY)).toMatchObject({value: JSON.stringify({sessionId: 'sess-beta', revision: 1})});
    expect(adapter.setItem(SAVE_STORAGE_KEY, JSON.stringify({sessionId: 'sess-beta', revision: 1, altered: true})).ok).toBe(false);

    // removeItem followed immediately by setItem before removeItem flushes preserves the new value
    adapter.removeItem(SAVE_STORAGE_KEY);
    adapter.setItem(SAVE_STORAGE_KEY, JSON.stringify({ sessionId: 'sess-gamma', revision: 1 }));
    await adapter.flushPendingWrites();
    expect(JSON.parse(store.get(SAVE_STORAGE_KEY)!)).toEqual({
      sessionId: 'sess-gamma',
      revision: 1
    });
  });
});
