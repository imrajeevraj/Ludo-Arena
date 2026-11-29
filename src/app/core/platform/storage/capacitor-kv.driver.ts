import { Capacitor, registerPlugin } from '@capacitor/core';
import { NativeKeyValueDriver } from '../platform.models';

interface DurableCheckpointBridge {
  getItem(options: { key: string }): Promise<{ value: string | null; source?: string }>;
  setItem(options: { key: string; value: string }): Promise<{ durable: boolean }>;
  removeItem(options: { key: string }): Promise<{ durable: boolean }>;
}

const DurableCheckpoint = registerPlugin<DurableCheckpointBridge>('DurableCheckpoint');

/**
 * Production native key-value driver (`P06.3`).
 *
 * Uses Ludo Arena's `DurableCheckpoint` native plugin (`fsync` atomic `.tmp -> .json` rename +
 * synchronous `SharedPreferences.commit()`) when available on Android, falling back to dynamically
 * imported `@capacitor/preferences` so Web builds incur zero eager plugin payload.
 */
export function createCapacitorKeyValueDriver(): NativeKeyValueDriver {
  const hasDurablePlugin = (() => {
    try {
      return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DurableCheckpoint');
    } catch {
      return false;
    }
  })();

  if (hasDurablePlugin) {
    return {
      backendName: 'android-durable-checkpoint-fsync',
      async getItem(key: string): Promise<string | null> {
        const res = await DurableCheckpoint.getItem({ key });
        return typeof res?.value === 'string' ? res.value : null;
      },
      async setItem(key: string, value: string): Promise<void> {
        await DurableCheckpoint.setItem({ key, value });
      },
      async removeItem(key: string): Promise<void> {
        await DurableCheckpoint.removeItem({ key });
      }
    };
  }

  return {
    backendName: 'capacitor-preferences',
    async getItem(key: string): Promise<string | null> {
      const { Preferences } = await import('@capacitor/preferences');
      const res = await Preferences.get({ key });
      return typeof res.value === 'string' ? res.value : null;
    },
    async setItem(key: string, value: string): Promise<void> {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key, value });
    },
    async removeItem(key: string): Promise<void> {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.remove({ key });
    }
  };
}
