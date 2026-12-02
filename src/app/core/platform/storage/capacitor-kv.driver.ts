import { Capacitor, registerPlugin } from '@capacitor/core';
import { ALLOW_ADVANTAGE } from '../../../edition';
import { SAVE_STORAGE_KEY } from '../../models/persistence.models';
import { LEGACY_MUTED_KEY, LEGACY_THEME_KEY, PREFS_STORAGE_KEY } from '../../models/preferences.models';
import { NativeKeyValueDriver } from '../platform.models';

interface DurableCheckpointBridge {
  getItem(options: { key: string }): Promise<{ value: string | null; source?: string }>;
  setItem(options: { key: string; value: string }): Promise<{ durable: boolean }>;
  removeItem(options: { key: string }): Promise<{ durable: boolean }>;
}

const DurableCheckpoint = registerPlugin<DurableCheckpointBridge>('DurableCheckpoint');
export const NATIVE_WEBVIEW_MIGRATION_MARKER = 'ludo-arena-native-migrated-v1';

export const ALLOWED_NATIVE_STORAGE_KEYS = new Set<string>([
  SAVE_STORAGE_KEY,
  PREFS_STORAGE_KEY,
  LEGACY_THEME_KEY,
  LEGACY_MUTED_KEY,
  NATIVE_WEBVIEW_MIGRATION_MARKER,
  ALLOW_ADVANTAGE ? 'ludo-arena-career-personal' : 'ludo-arena-career-commercial'
]);

const MAX_SAVE_BYTES = 512 * 1024;
const MAX_PREFS_BYTES = 16 * 1024;
const MAX_CAREER_BYTES = 4 * 1024 * 1024;

export function maxNativeBytesForKey(key: string): number {
  if (key === SAVE_STORAGE_KEY) return MAX_SAVE_BYTES;
  if (key === PREFS_STORAGE_KEY) return MAX_PREFS_BYTES;
  if (key === LEGACY_THEME_KEY || key === LEGACY_MUTED_KEY || key === NATIVE_WEBVIEW_MIGRATION_MARKER) return 16;
  return MAX_CAREER_BYTES;
}

export function assertValidNativeStorageKey(key: unknown): asserts key is string {
  if (typeof key !== 'string' || !ALLOWED_NATIVE_STORAGE_KEYS.has(key)) {
    throw new RangeError('Rejected unapproved native storage key');
  }
}

export function assertValidNativeStoragePayload(key: string, value: unknown): asserts value is string {
  if (typeof value !== 'string') {
    throw new TypeError('Native storage value must be a string');
  }
  const limit = maxNativeBytesForKey(key);
  if (value.length > limit || (value.length * 3 > limit && new TextEncoder().encode(value).byteLength > limit)) {
    throw new RangeError('Native storage payload exceeds maximum allowed size');
  }
}

/**
 * Production native key-value driver (`P06.3`, `P08.07`).
 *
 * Enforces strict key allowlist and UTF-8 payload byte ceilings on the TypeScript trust boundary
 * before crossing into Android's durable checkpoint plugin or the browser-compatible Preferences adapter.
 */
export function createCapacitorKeyValueDriver(): NativeKeyValueDriver {
  if (Capacitor.isNativePlatform()) {
    return {
      backendName: 'android-durable-checkpoint-fsync',
      async getItem(key: string): Promise<string | null> {
        assertValidNativeStorageKey(key);
        const res = await DurableCheckpoint.getItem({ key });
        return typeof res?.value === 'string' ? res.value : null;
      },
      async setItem(key: string, value: string): Promise<void> {
        assertValidNativeStorageKey(key);
        assertValidNativeStoragePayload(key, value);
        await DurableCheckpoint.setItem({ key, value });
      },
      async removeItem(key: string): Promise<void> {
        assertValidNativeStorageKey(key);
        await DurableCheckpoint.removeItem({ key });
      }
    };
  }

  return {
    backendName: 'capacitor-preferences',
    async getItem(key: string): Promise<string | null> {
      assertValidNativeStorageKey(key);
      const { Preferences } = await import('@capacitor/preferences');
      const res = await Preferences.get({ key });
      return typeof res.value === 'string' ? res.value : null;
    },
    async setItem(key: string, value: string): Promise<void> {
      assertValidNativeStorageKey(key);
      assertValidNativeStoragePayload(key, value);
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key, value });
    },
    async removeItem(key: string): Promise<void> {
      assertValidNativeStorageKey(key);
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.remove({ key });
    }
  };
}
