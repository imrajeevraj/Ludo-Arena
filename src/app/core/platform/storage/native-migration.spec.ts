import { describe, expect, it } from 'vitest';
import { PersistedGameV1, SAVE_STORAGE_KEY } from '../../models/persistence.models';
import { LEGACY_THEME_KEY, PREFS_STORAGE_KEY } from '../../models/preferences.models';
import { NativeKeyValueDriver } from '../platform.models';
import { NATIVE_WEBVIEW_MIGRATION_MARKER, NativeStorageAdapter } from './native-storage.adapter';

const SAMPLE_V1_SAVE: PersistedGameV1 = {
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
};

describe('P06.3 §4 — Native Save & Preferences Migration (V1/V2, Interrupted Retry & Future Schema)', () => {
  it('migrates legacy WebView V1 save & preferences to native storage and deletes legacy keys ONLY after read-back verification', async () => {
    const nativeMap = new Map<string, string>();
    const legacyWebMap = new Map<string, string>([
      [LEGACY_THEME_KEY, 'dark'],
      [SAVE_STORAGE_KEY, JSON.stringify(SAMPLE_V1_SAVE)]
    ]);

    let failWrites = true;
    const driver: NativeKeyValueDriver = {
      backendName: 'migration-driver',
      async getItem(k) {
        return nativeMap.get(k) ?? null;
      },
      async setItem(k, v) {
        if (failWrites) throw new Error('Simulated disk full during migration');
        nativeMap.set(k, v);
      },
      async removeItem(k) {
        nativeMap.delete(k);
      }
    };

    const fakeWebStorage = {
      getItem: (k: string) => legacyWebMap.get(k) ?? null,
      removeItem: (k: string) => {
        legacyWebMap.delete(k);
      }
    };

    // Attempt 1: Native write fails -> legacy WebView data MUST remain intact!
    const interruptedAdapter = new NativeStorageAdapter(driver);
    const rep1 = await interruptedAdapter.initialize(fakeWebStorage);
    expect(rep1.migrationInterrupted).toBe(true);
    expect(legacyWebMap.has(SAVE_STORAGE_KEY)).toBe(true);
    expect(legacyWebMap.has(LEGACY_THEME_KEY)).toBe(true);
    expect(nativeMap.has(NATIVE_WEBVIEW_MIGRATION_MARKER)).toBe(false);

    // Attempt 2: Native storage recovers -> V1 save is migrated to V2, verified, and legacy keys cleaned up!
    failWrites = false;
    const healthyAdapter = new NativeStorageAdapter(driver);
    const rep2 = await healthyAdapter.initialize(fakeWebStorage);
    expect(rep2.initialized).toBe(true);
    expect(rep2.migratedSaveFromWebView).toBe(true);
    expect(rep2.migratedSaveFromV1).toBe(true);
    expect(rep2.migratedPrefsFromWebView).toBe(true);
    expect(rep2.migrationInterrupted).toBe(false);

    expect(legacyWebMap.has(SAVE_STORAGE_KEY)).toBe(false);
    expect(legacyWebMap.has(LEGACY_THEME_KEY)).toBe(false);
    expect(nativeMap.get(NATIVE_WEBVIEW_MIGRATION_MARKER)).toBe('true');

    const migratedV2 = JSON.parse(nativeMap.get(SAVE_STORAGE_KEY)!);
    expect(migratedV2.version).toBe(2);
    expect(migratedV2.engine.dice).toBe(6);
  });

  it('upgrades in-place native V1 save and preserves unsupported future schema versions non-destructively', async () => {
    const nativeMap = new Map<string, string>([[SAVE_STORAGE_KEY, JSON.stringify(SAMPLE_V1_SAVE)]]);
    const driver: NativeKeyValueDriver = {
      backendName: 'in-place-v1-driver',
      async getItem(k) {
        return nativeMap.get(k) ?? null;
      },
      async setItem(k, v) {
        nativeMap.set(k, v);
      },
      async removeItem(k) {
        nativeMap.delete(k);
      }
    };

    const adapter1 = new NativeStorageAdapter(driver);
    const r1 = await adapter1.initialize(null);
    expect(r1.migratedSaveFromV1).toBe(true);
    expect(JSON.parse(nativeMap.get(SAVE_STORAGE_KEY)!).version).toBe(2);

    // Unsupported future version in WebView is copied non-destructively without deleting legacy copy
    const futureNative = new Map<string, string>();
    const futureLegacy = new Map<string, string>([
      [PREFS_STORAGE_KEY, '{"version":1,"theme":"light","muted":false,"defaultDifficulty":"medium","defaultMaxConsecutiveSixes":3}'],
      [SAVE_STORAGE_KEY, JSON.stringify({ version: 7 })]
    ]);
    const futureAdapter = new NativeStorageAdapter({
      backendName: 'future-driver',
      async getItem(k) {
        return futureNative.get(k) ?? null;
      },
      async setItem(k, v) {
        futureNative.set(k, v);
      },
      async removeItem(k) {
        futureNative.delete(k);
      }
    });

    const r2 = await futureAdapter.initialize({
      getItem: k => futureLegacy.get(k) ?? null,
      removeItem: k => {
        futureLegacy.delete(k);
      }
    });
    expect(r2.initialized).toBe(true);
    expect(JSON.parse(futureNative.get(SAVE_STORAGE_KEY)!).version).toBe(7);
    expect(futureLegacy.has(SAVE_STORAGE_KEY)).toBe(true);

    // Malformed native JSON & malformed/throwing legacy WebView storage never crash initialize()
    const malformedNative = new Map<string, string>([[SAVE_STORAGE_KEY, '{bad-native-json']]);
    const malformedAdapter = new NativeStorageAdapter({
      backendName: 'malformed-driver',
      getItem: async k => malformedNative.get(k) ?? null,
      setItem: async (k, v) => {
        malformedNative.set(k, v);
      },
      removeItem: async k => {
        malformedNative.delete(k);
      }
    });
    const r3 = await malformedAdapter.initialize({
      getItem: k => {
        if (k === PREFS_STORAGE_KEY) throw new Error('SecurityError');
        return '{bad-legacy-json';
      },
      removeItem: () => {}
    });
    expect(r3.initialized).toBe(true);
  });
});
