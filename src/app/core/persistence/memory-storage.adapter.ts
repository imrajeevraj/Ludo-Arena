import { Inject, Injectable, InjectionToken, Optional } from '@angular/core';
import { StorageAdapter, StorageOperationResult } from '../models/storage.models';

export const DEFAULT_MEMORY_MAX_KEYS = 32;
export const DEFAULT_MEMORY_MAX_VALUE_CHARS = 512 * 1024; // 512 KiB char cap per entry
export const MEMORY_STORAGE_MAX_KEYS = new InjectionToken<number>('MEMORY_STORAGE_MAX_KEYS');
export const MEMORY_STORAGE_MAX_VALUE_CHARS = new InjectionToken<number>(
  'MEMORY_STORAGE_MAX_VALUE_CHARS'
);

/**
 * Bounded session-local in-memory storage adapter (P02.1).
 * Explicitly reports `durable: false` and `mode: 'memory-only'` so callers never mistake
 * volatile RAM retention for durable device storage.
 */
@Injectable({ providedIn: 'root' })
export class MemoryStorageAdapter implements StorageAdapter {
  readonly durable = false;
  private readonly store = new Map<string, string>();

  private readonly maxKeys: number;
  private readonly maxValueChars: number;

  constructor(
    @Optional() @Inject(MEMORY_STORAGE_MAX_KEYS) maxKeys?: number,
    @Optional() @Inject(MEMORY_STORAGE_MAX_VALUE_CHARS) maxValueChars?: number
  ) {
    this.maxKeys = maxKeys ?? DEFAULT_MEMORY_MAX_KEYS;
    this.maxValueChars = maxValueChars ?? DEFAULT_MEMORY_MAX_VALUE_CHARS;
  }

  isAvailable(): boolean {
    return true;
  }

  getItem(key: string): StorageOperationResult<string | null> {
    const value = this.store.has(key) ? (this.store.get(key) ?? null) : null;
    return {
      ok: true,
      value,
      durable: false,
      mode: 'memory-only'
    };
  }

  setItem(key: string, value: string): StorageOperationResult<void> {
    if (typeof value !== 'string' || value.length > this.maxValueChars) {
      return {
        ok: false,
        errorCode: 'QUOTA_EXCEEDED',
        durable: false,
        mode: 'memory-only'
      };
    }
    if (!this.store.has(key) && this.store.size >= this.maxKeys) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, value);
    return {
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    };
  }

  removeItem(key: string): StorageOperationResult<void> {
    this.store.delete(key);
    return {
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    };
  }

  hasKey(key: string): boolean {
    return this.store.has(key);
  }

  clearAll(): void {
    this.store.clear();
  }
}
