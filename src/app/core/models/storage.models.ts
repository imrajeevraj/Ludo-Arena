export type StorageMode = 'persistent' | 'memory-only' | 'unavailable';

export type StorageErrorCode =
  | 'SECURITY_ERROR'
  | 'QUOTA_EXCEEDED'
  | 'STORAGE_UNAVAILABLE'
  | 'READ_FAILED'
  | 'STALE_WRITE'
  | 'WRITE_FAILED'
  | 'REMOVE_FAILED'
  | 'SERIALIZATION_ERROR';

export type StorageOperationResult<T = void> =
  | {
      ok: true;
      value: T;
      durable: boolean;
      mode: StorageMode;
    }
  | {
      ok: false;
      errorCode: StorageErrorCode;
      durable: false;
      mode: StorageMode;
    };

export interface StorageHealth {
  mode: StorageMode;
  durable: boolean;
  lastErrorCode?: StorageErrorCode;
  lastSuccessfulWriteAt?: number;
}

/**
 * Platform-independent key-value storage contract (P02.1).
 * Compatible with Web Storage, session-local memory fallback, and future Capacitor/Android native storage.
 */
export interface StorageAdapter {
  readonly durable: boolean;
  isAvailable(): boolean;
  getItem(key: string): StorageOperationResult<string | null>;
  setItem(key: string, value: string): StorageOperationResult<void>;
  removeItem(key: string): StorageOperationResult<void>;
}

export const STORAGE_UNAVAILABLE_WARNING =
  'Device storage is unavailable. You can continue playing, but your game may be lost when you close this app.';
