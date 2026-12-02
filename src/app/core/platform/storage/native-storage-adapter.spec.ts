import { Capacitor } from '@capacitor/core';
import { describe, expect, it, vi } from 'vitest';
import { SAVE_STORAGE_KEY } from '../../models/persistence.models';
import { LEGACY_MUTED_KEY, LEGACY_THEME_KEY, PREFS_STORAGE_KEY } from '../../models/preferences.models';
import { MemoryStorageAdapter } from '../../persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../../persistence/resilient-storage.adapter';
import { NativeKeyValueDriver } from '../platform.models';
import { createCapacitorKeyValueDriver } from './capacitor-kv.driver';
import { NATIVE_WEBVIEW_MIGRATION_MARKER, NativeStorageAdapter } from './native-storage.adapter';

function createMemoryNativeDriver(options?: {
  failWrite?: boolean;
  failRemove?: boolean;
  failRead?: boolean;
}): { driver: NativeKeyValueDriver; store: Map<string, string>; state: { failWrite: boolean; failRemove: boolean; failRead: boolean } } {
  const store = new Map<string, string>();
  const state = {
    failWrite: Boolean(options?.failWrite),
    failRemove: Boolean(options?.failRemove),
    failRead: Boolean(options?.failRead)
  };
  return {
    store,
    state,
    driver: {
      backendName: 'mock-native-driver',
      async getItem(key: string) {
        if (state.failRead) throw new Error('Native read error');
        return store.has(key) ? (store.get(key) ?? null) : null;
      },
      async setItem(key: string, value: string) {
        if (state.failWrite) throw new Error('Native write error');
        store.set(key, value);
      },
      async removeItem(key: string) {
        if (state.failRemove) throw new Error('Native remove error');
        store.delete(key);
      }
    }
  };
}

describe('P06.3 — NativeStorageAdapter Read/Write/Remove, Barrier & Failure Degradation', () => {
  it('keeps malformed legacy preferences and applies only the latest queued preference', async () => {
    const {driver, store} = createMemoryNativeDriver();
    const adapter = new NativeStorageAdapter(driver);
    const removeItem = vi.fn();
    const report = await adapter.initialize({
      getItem: key => key === PREFS_STORAGE_KEY ? '{truncated' : null,
      removeItem
    });
    expect(report.migratedPrefsFromWebView).toBe(false);
    expect(removeItem).not.toHaveBeenCalled();
    expect(adapter.isAvailable()).toBe(true);
    const write = vi.spyOn(driver, 'setItem');
    adapter.setItem(PREFS_STORAGE_KEY, 'old');
    adapter.setItem(PREFS_STORAGE_KEY, 'current');
    expect(adapter.getItem(PREFS_STORAGE_KEY).durable).toBe(false);
    await adapter.flushPendingWrites();
    expect(write.mock.calls).toEqual([[PREFS_STORAGE_KEY, 'current']]);
    expect(store.get(PREFS_STORAGE_KEY)).toBe('current');
    expect(adapter.getItem(PREFS_STORAGE_KEY).durable).toBe(true);
  });

  it('enforces explicit initialization barrier before permitting reads/writes and supports full CRUD', async () => {
    const { driver, store } = createMemoryNativeDriver();
    store.set(PREFS_STORAGE_KEY, '{"version":1,"theme":"dark","muted":false,"defaultDifficulty":"hard","defaultMaxConsecutiveSixes":3}');

    const adapter = new NativeStorageAdapter(driver);
    expect(adapter.initialized()).toBe(false);
    expect(adapter.isAvailable()).toBe(false);
    expect(adapter.durable).toBe(false);
    expect(adapter.getItem(PREFS_STORAGE_KEY).ok).toBe(false);
    expect(adapter.setItem('k', 'v').ok).toBe(false);
    expect(adapter.removeItem('k').ok).toBe(false);

    // Single-flight idempotent initialize()
    const [r1, r2] = await Promise.all([adapter.initialize(null), adapter.initialize(null)]);
    expect(r1).toEqual(r2);
    expect(r1.initialized).toBe(true);
    expect(adapter.backendName).toBe('mock-native-driver');
    expect(adapter.initialized()).toBe(true);
    expect(adapter.durable).toBe(true);

    // Preloaded preference is immediately readable synchronously
    const prefRead = adapter.getItem(PREFS_STORAGE_KEY);
    expect(prefRead.ok).toBe(true);
    if (prefRead.ok) {
      expect(prefRead.value).toContain('"theme":"dark"');
    }

    // Write & flush
    const writeRes = adapter.setItem(SAVE_STORAGE_KEY, '{"sessionId":"s1","revision":1}');
    expect(writeRes.ok).toBe(true);
    expect(writeRes.durable).toBe(false);
    expect(adapter.getItem(SAVE_STORAGE_KEY).durable).toBe(false);
    const flushed = await adapter.flushPendingWrites();
    expect(flushed.ok).toBe(true);
    expect(flushed.durable).toBe(true);
    expect(adapter.getItem(SAVE_STORAGE_KEY).durable).toBe(true);
    expect(flushed.confirmedRevision).toBe(1);
    expect(store.get(SAVE_STORAGE_KEY)).toBe('{"sessionId":"s1","revision":1}');

    // Remove & flush
    expect(adapter.removeItem(SAVE_STORAGE_KEY).ok).toBe(true);
    await adapter.flushPendingWrites();
    expect(store.has(SAVE_STORAGE_KEY)).toBe(false);
  });

  it('degrades cleanly to memory-only via ResilientStorageAdapter when async native writes or removals fail (0 save resurrection)', async () => {
    const { driver, store, state } = createMemoryNativeDriver();
    const nativeAdapter = new NativeStorageAdapter(driver);
    const memFallback = new MemoryStorageAdapter();
    const resilient = new ResilientStorageAdapter(nativeAdapter, memFallback);

    const unsub = nativeAdapter.onAsyncFailure((key, code) => {
      resilient.notifyAsyncPrimaryFailure(key, code);
    });

    await nativeAdapter.initialize(null);
    resilient.setItem(SAVE_STORAGE_KEY, '{"sessionId":"s1","revision":1}');
    await nativeAdapter.flushPendingWrites();
    expect(resilient.health().durable).toBe(true);

    // Inject async write failure on revision 2 -> never falsely reported as durably saved after flush!
    state.failWrite = true;
    resilient.setItem(SAVE_STORAGE_KEY, '{"sessionId":"s1","revision":2}');
    const failedFlush = await nativeAdapter.flushPendingWrites();
    expect(failedFlush.ok).toBe(false);
    expect(failedFlush.durable).toBe(false);
    expect(nativeAdapter.failedWrites()).toBe(1);
    expect(resilient.health().durable).toBe(false);
    expect(resilient.health().mode).toBe('memory-only');

    // Memory authority prevents older durable rev 1 from overwriting newer rev 2!
    const readAfterFail = resilient.getItem(SAVE_STORAGE_KEY);
    expect(readAfterFail.ok && readAfterFail.value).toBe('{"sessionId":"s1","revision":2}');
    expect(readAfterFail.durable).toBe(false);

    // Remove while degraded sets tombstone so rev 1 in native store NEVER resurrects!
    resilient.removeItem(SAVE_STORAGE_KEY);
    const readDeleted = resilient.getItem(SAVE_STORAGE_KEY);
    expect(readDeleted.ok && readDeleted.value).toBeNull();
    expect(store.get(SAVE_STORAGE_KEY)).toBe('{"sessionId":"s1","revision":1}');
    unsub();

    // Initialization failure when native read throws
    const broken = new NativeStorageAdapter(createMemoryNativeDriver({ failRead: true }).driver);
    const initFail = await broken.initialize(null);
    expect(initFail.initialized).toBe(false);
    expect(initFail.durableAvailable).toBe(false);

    // Verify default Capacitor fallback driver structure on Web & DurableCheckpoint native branch
    const capDriver = createCapacitorKeyValueDriver();
    expect(capDriver.backendName).toBe('capacitor-preferences');
    await capDriver.setItem(PREFS_STORAGE_KEY, 'hello');
    expect(await capDriver.getItem(PREFS_STORAGE_KEY)).toBe('hello');
    await capDriver.removeItem(PREFS_STORAGE_KEY);
    expect(await capDriver.getItem(PREFS_STORAGE_KEY)).toBeNull();
    await expect(capDriver.setItem('cap-test-key', 'hello')).rejects.toThrow(RangeError);
    await expect(capDriver.getItem('ludo-arena-career-commercial')).rejects.toThrow(RangeError);
    expect((await new NativeStorageAdapter(capDriver).initialize(null)).initialized).toBe(true);
    for (const key of [LEGACY_THEME_KEY, LEGACY_MUTED_KEY, NATIVE_WEBVIEW_MIGRATION_MARKER]) {
      await expect(capDriver.getItem(key)).resolves.toBeNull();
      await expect(capDriver.setItem(key, 'x'.repeat(17))).rejects.toThrow(RangeError);
    }

    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    const nativeCapDriver = createCapacitorKeyValueDriver();
    expect(nativeCapDriver.backendName).toBe('android-durable-checkpoint-fsync');
    await nativeCapDriver.getItem('x').catch(() => undefined);
    await nativeCapDriver.setItem('x', '1').catch(() => undefined);
    await nativeCapDriver.removeItem('x').catch(() => undefined);
    vi.restoreAllMocks();

    // Exercise async removeItem failure + throwing failure listener isolation + non-JSON setItem
    const { driver: remDriver, state: remState } = createMemoryNativeDriver();
    const remAdapter = new NativeStorageAdapter(remDriver);
    remAdapter.onAsyncFailure(() => {
      throw new Error('Listener failure isolated');
    });
    await remAdapter.initialize(null);
    remAdapter.setItem('plain-text-key', 'non-json-value');
    await remAdapter.flushPendingWrites();
    remState.failRemove = true;
    remAdapter.removeItem('plain-text-key');
    const remFlush = await remAdapter.flushPendingWrites();
    expect(remFlush.ok).toBe(false);
    expect(remAdapter.nativeHealthy()).toBe(false);

    // Direct adapter calls while unhealthy return structured READ_FAILED / WRITE_FAILED / REMOVE_FAILED
    expect(remAdapter.getItem('plain-text-key')).toEqual({
      ok: false,
      errorCode: 'READ_FAILED',
      durable: false,
      mode: 'unavailable'
    });
    expect(remAdapter.setItem('plain-text-key', 'v2')).toEqual({
      ok: false,
      errorCode: 'WRITE_FAILED',
      durable: false,
      mode: 'unavailable'
    });
    expect(remAdapter.removeItem('plain-text-key')).toEqual({
      ok: false,
      errorCode: 'REMOVE_FAILED',
      durable: false,
      mode: 'unavailable'
    });
  });

  it('handles interrupted migrations, read-back mismatches, future schema versions, and restricted legacy WebView storage', async () => {
    // 1. In-place V1 migration interrupted when write fails (read-back mismatch)
    const v1Raw = JSON.stringify({
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 6,
      consecutiveSixes: 1,
      maxConsecutiveSixes: 3,
      gameMode: 'classic',
      difficulty: 'hard'
    });
    const mismatchDriver: NativeKeyValueDriver = {
      backendName: 'mismatch-driver',
      getItem: async k => (k === SAVE_STORAGE_KEY ? v1Raw : null),
      setItem: async () => undefined,
      removeItem: async () => undefined
    };
    const interruptedV1 = new NativeStorageAdapter(mismatchDriver);
    const rep1 = await interruptedV1.initialize(null);
    expect(rep1.initialized).toBe(true);
    expect(rep1.migrationInterrupted).toBe(true);
    expect(rep1.migratedSaveFromV1).toBe(false);

    // 2. WebView future schema version (`version: 99`) preserved non-destructively (both durable and interrupted)
    const futureSave = JSON.stringify({ version: 99, sessionId: 'future', revision: 5 });
    const okMem = createMemoryNativeDriver();
    const removedKeys: string[] = [];
    const okFuture = new NativeStorageAdapter(okMem.driver);
    const repFutureOk = await okFuture.initialize({
      getItem: k => (k === SAVE_STORAGE_KEY ? futureSave : null),
      removeItem: k => removedKeys.push(k)
    });
    expect(repFutureOk.migrationInterrupted).toBe(false);
    expect(removedKeys).toEqual([]); // Future version never deleted from legacy storage
    expect(okMem.store.get(SAVE_STORAGE_KEY)).toBe(futureSave);

    const failWriteMem = createMemoryNativeDriver({ failWrite: true });
    const interruptedWebView = new NativeStorageAdapter(failWriteMem.driver);
    const repInterrupted = await interruptedWebView.initialize({
      getItem: k => (k === PREFS_STORAGE_KEY ? '{"version":1}' : k === SAVE_STORAGE_KEY ? futureSave : null),
      removeItem: () => undefined
    });
    expect(repInterrupted.migrationInterrupted).toBe(true);

    // 3. Restricted legacy WebView storage throwing on getItem / removeItem + interrupted V1 WebView save write
    const throwingLegacy = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      }
    };
    const safeAdapter = new NativeStorageAdapter(createMemoryNativeDriver().driver);
    const repThrow = await safeAdapter.initialize(throwingLegacy);
    expect(repThrow.initialized).toBe(true);

    const removeThrowingMem = createMemoryNativeDriver();
    const removeThrowAdapter = new NativeStorageAdapter(removeThrowingMem.driver);
    const repRemThrow = await removeThrowAdapter.initialize({
      getItem: k => (k === PREFS_STORAGE_KEY ? '{"version":1}' : k === SAVE_STORAGE_KEY ? v1Raw : null),
      removeItem: () => {
        throw new Error('Cannot remove legacy item');
      }
    });
    expect(repRemThrow.migratedPrefsFromWebView).toBe(false); // Incomplete legacy preference schema is preserved in the WebView.
    expect(repRemThrow.migratedSaveFromWebView).toBe(true);
  });
});
