import { Inject, Injectable, InjectionToken, Optional } from '@angular/core';
import { StorageAdapter, StorageErrorCode, StorageOperationResult } from '../models/storage.models';

export const BROWSER_STORAGE_GETTER = new InjectionToken<() => Storage | undefined>(
  'BROWSER_STORAGE_GETTER'
);

function classifyStorageError(error: unknown, fallback: StorageErrorCode): StorageErrorCode {
  if (error && typeof error === 'object') {
    const name = 'name' in error ? String((error as { name?: unknown }).name) : '';
    const code = 'code' in error ? Number((error as { code?: unknown }).code) : 0;
    if (name === 'SecurityError' || code === 18) {
      return 'SECURITY_ERROR';
    }
    if (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      code === 22 ||
      code === 1014
    ) {
      return 'QUOTA_EXCEEDED';
    }
  }
  return fallback;
}

/**
 * Protected browser LocalStorage adapter (P02.1 / REC-018).
 * Guards property lookup (`globalThis.localStorage`), `getItem`, `setItem`, and `removeItem`
 * so `SecurityError`, `QuotaExceededError`, or missing Web Storage never escape as uncaught exceptions.
 */
@Injectable({ providedIn: 'root' })
export class BrowserStorageAdapter implements StorageAdapter {
  readonly durable = true;
  private readonly storageGetter: () => Storage | undefined;

  constructor(
    @Optional() @Inject(BROWSER_STORAGE_GETTER) customStorageGetter?: () => Storage | undefined
  ) {
    this.storageGetter =
      customStorageGetter ??
      (() => (typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined));
  }

  isAvailable(): boolean {
    const resolved = this.resolveStorage();
    return resolved.ok;
  }

  getItem(key: string): StorageOperationResult<string | null> {
    const resolved = this.resolveStorage();
    if (!resolved.ok) {
      return {
        ok: false,
        errorCode: resolved.errorCode,
        durable: false,
        mode: 'unavailable'
      };
    }
    try {
      const value = resolved.storage.getItem(key);
      return {
        ok: true,
        value,
        durable: true,
        mode: 'persistent'
      };
    } catch (error) {
      return {
        ok: false,
        errorCode: classifyStorageError(error, 'READ_FAILED'),
        durable: false,
        mode: 'unavailable'
      };
    }
  }

  setItem(key: string, value: string): StorageOperationResult<void> {
    const resolved = this.resolveStorage();
    if (!resolved.ok) {
      return {
        ok: false,
        errorCode: resolved.errorCode,
        durable: false,
        mode: 'unavailable'
      };
    }
    try {
      resolved.storage.setItem(key, value);
      return {
        ok: true,
        value: undefined,
        durable: true,
        mode: 'persistent'
      };
    } catch (error) {
      return {
        ok: false,
        errorCode: classifyStorageError(error, 'WRITE_FAILED'),
        durable: false,
        mode: 'unavailable'
      };
    }
  }

  removeItem(key: string): StorageOperationResult<void> {
    const resolved = this.resolveStorage();
    if (!resolved.ok) {
      return {
        ok: false,
        errorCode: resolved.errorCode,
        durable: false,
        mode: 'unavailable'
      };
    }
    try {
      resolved.storage.removeItem(key);
      return {
        ok: true,
        value: undefined,
        durable: true,
        mode: 'persistent'
      };
    } catch (error) {
      return {
        ok: false,
        errorCode: classifyStorageError(error, 'REMOVE_FAILED'),
        durable: false,
        mode: 'unavailable'
      };
    }
  }

  private resolveStorage():
    | { ok: true; storage: Storage }
    | { ok: false; errorCode: StorageErrorCode } {
    try {
      const storage = this.storageGetter();
      if (
        !storage ||
        typeof storage.getItem !== 'function' ||
        typeof storage.setItem !== 'function' ||
        typeof storage.removeItem !== 'function'
      ) {
        return { ok: false, errorCode: 'STORAGE_UNAVAILABLE' };
      }
      return { ok: true, storage };
    } catch (error) {
      return { ok: false, errorCode: classifyStorageError(error, 'SECURITY_ERROR') };
    }
  }
}
