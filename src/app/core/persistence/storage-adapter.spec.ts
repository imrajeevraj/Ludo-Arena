import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { BoundedRingBuffer, MAX_DICE_HISTORY, MAX_TURN_HISTORY } from '../engine/ring-buffer';
import { BrowserStorageAdapter } from './browser-storage.adapter';
import { MemoryStorageAdapter } from './memory-storage.adapter';
import { PRIMARY_STORAGE_ADAPTER } from './storage-adapter';

describe('P02.1 & P02.6 — StorageAdapter & BoundedRingBuffer Unit Tests (REC-018, REC-010)', () => {
  it('provides PRIMARY_STORAGE_ADAPTER via Angular DI defaulting to durable BrowserStorageAdapter', () => {
    TestBed.configureTestingModule({});
    const adapter = TestBed.inject(PRIMARY_STORAGE_ADAPTER);
    expect(adapter.durable).toBe(true);
    expect(adapter.isAvailable()).toBe(true);
  });

  it('BrowserStorageAdapter executes normal getItem, setItem, and removeItem with durable=true', () => {
    const map = new Map<string, string>();
    const mockStorage = {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      key: (idx: number) => [...map.keys()][idx] ?? null,
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      }
    } as Storage;

    const adapter = new BrowserStorageAdapter(() => mockStorage);
    expect(adapter.isAvailable()).toBe(true);
    expect(adapter.getItem('missing')).toEqual({
      ok: true,
      value: null,
      durable: true,
      mode: 'persistent'
    });

    expect(adapter.setItem('k1', 'v1')).toEqual({
      ok: true,
      value: undefined,
      durable: true,
      mode: 'persistent'
    });
    expect(adapter.getItem('k1').ok && adapter.getItem('k1')).toEqual({
      ok: true,
      value: 'v1',
      durable: true,
      mode: 'persistent'
    });

    expect(adapter.removeItem('k1')).toEqual({
      ok: true,
      value: undefined,
      durable: true,
      mode: 'persistent'
    });
    expect(adapter.getItem('k1')).toEqual({
      ok: true,
      value: null,
      durable: true,
      mode: 'persistent'
    });
  });

  it('BrowserStorageAdapter catches missing storage and property-getter SecurityError without throwing', () => {
    const missingAdapter = new BrowserStorageAdapter(() => undefined);
    expect(missingAdapter.isAvailable()).toBe(false);
    expect(missingAdapter.getItem('a')).toEqual({
      ok: false,
      errorCode: 'STORAGE_UNAVAILABLE',
      durable: false,
      mode: 'unavailable'
    });
    expect(missingAdapter.setItem('a', '1')).toEqual({
      ok: false,
      errorCode: 'STORAGE_UNAVAILABLE',
      durable: false,
      mode: 'unavailable'
    });
    expect(missingAdapter.removeItem('a')).toEqual({
      ok: false,
      errorCode: 'STORAGE_UNAVAILABLE',
      durable: false,
      mode: 'unavailable'
    });

    const throwingGetterAdapter = new BrowserStorageAdapter(() => {
      throw new DOMException('Blocked by sandboxed iframe', 'SecurityError');
    });
    expect(throwingGetterAdapter.isAvailable()).toBe(false);
    expect(throwingGetterAdapter.getItem('x')).toEqual({
      ok: false,
      errorCode: 'SECURITY_ERROR',
      durable: false,
      mode: 'unavailable'
    });
  });

  it('BrowserStorageAdapter classifies SecurityError, QuotaExceededError, and generic method failures accurately', () => {
    const securityStorage = {
      getItem: () => {
        throw new DOMException('Denied', 'SecurityError');
      },
      setItem: () => {
        const quotaErr = Object.assign(new Error('Quota'), { name: 'NS_ERROR_DOM_QUOTA_REACHED', code: 1014 });
        throw quotaErr;
      },
      removeItem: () => {
        throw new Error('Disk read-only');
      }
    } as unknown as Storage;

    const adapter = new BrowserStorageAdapter(() => securityStorage);
    expect(adapter.getItem('k')).toEqual({
      ok: false,
      errorCode: 'SECURITY_ERROR',
      durable: false,
      mode: 'unavailable'
    });
    expect(adapter.setItem('k', 'val')).toEqual({
      ok: false,
      errorCode: 'QUOTA_EXCEEDED',
      durable: false,
      mode: 'unavailable'
    });
    expect(adapter.removeItem('k')).toEqual({
      ok: false,
      errorCode: 'REMOVE_FAILED',
      durable: false,
      mode: 'unavailable'
    });
  });

  it('MemoryStorageAdapter enforces bounded key & value limits and never claims durable persistence', () => {
    const mem = new MemoryStorageAdapter(3, 16);
    expect(mem.durable).toBe(false);
    expect(mem.isAvailable()).toBe(true);

    expect(mem.setItem('k1', 'alpha')).toEqual({
      ok: true,
      value: undefined,
      durable: false,
      mode: 'memory-only'
    });
    mem.setItem('k2', 'beta');
    mem.setItem('k3', 'gamma');
    // Updating existing key does not evict
    mem.setItem('k1', 'alpha2');
    expect(mem.hasKey('k1')).toBe(true);

    // Adding 4th distinct key evicts oldest inserted key ('k2' or 'k1' based on Map insertion order)
    mem.setItem('k4', 'delta');
    expect(mem.hasKey('k4')).toBe(true);
    expect([mem.hasKey('k1'), mem.hasKey('k2'), mem.hasKey('k3')].filter(Boolean)).toHaveLength(2);

    // Oversized value rejected with QUOTA_EXCEEDED
    const oversized = mem.setItem('big', 'x'.repeat(32));
    expect(oversized).toEqual({
      ok: false,
      errorCode: 'QUOTA_EXCEEDED',
      durable: false,
      mode: 'memory-only'
    });

    mem.removeItem('k4');
    expect(mem.getItem('k4')).toEqual({
      ok: true,
      value: null,
      durable: false,
      mode: 'memory-only'
    });
    mem.clearAll();
    expect(mem.hasKey('k3')).toBe(false);
  });

  it('BoundedRingBuffer preserves exact chronological order and caps capacity at 250', () => {
    expect(MAX_DICE_HISTORY).toBe(250);
    expect(MAX_TURN_HISTORY).toBe(250);
    expect(() => new BoundedRingBuffer(0)).toThrow(RangeError);

    const ring = new BoundedRingBuffer<number>(4);
    expect(ring.toArray()).toEqual([]);
    ring.clear(); // No-op when empty
    for (let i = 1; i <= 6; i++) {
      ring.push(i);
    }
    expect(ring.length).toBe(4);
    expect(ring.toArray()).toEqual([3, 4, 5, 6]);
    // Cached snapshot returned consistently
    expect(ring.toArray()).toBe(ring.toArray());

    ring.replaceAll([10, 20, 30, 40, 50]);
    expect(ring.toArray()).toEqual([20, 30, 40, 50]);

    ring.replaceAll([]);
    expect(ring.length).toBe(0);
    expect(ring.toArray()).toEqual([]);
  });
});
