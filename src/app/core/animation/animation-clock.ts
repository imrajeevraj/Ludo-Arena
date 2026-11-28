import { InjectionToken } from '@angular/core';

/**
 * Abstract frame clock driving all Phase 04 visual animations (`P04.1`).
 * Allows production execution on `requestAnimationFrame` and 100% deterministic
 * multi-refresh-rate (30/60/90/120/144Hz) testing via `ManualFrameClock`.
 */
export interface AnimationClock {
  now(): number;
  requestFrame(callback: (timestamp: number) => void): number;
  cancelFrame(handle: number): void;
}

/**
 * Production browser frame clock backed by `requestAnimationFrame` + monotonic `performance.now()`.
 * Gracefully falls back to a 16ms timer only in non-DOM/SSR environments where rAF does not exist.
 */
export class BrowserFrameClock implements AnimationClock {
  private lastTimestamp = 0;
  private fallbackHandleSeq = 1;
  private readonly fallbackTimers = new Map<number, ReturnType<typeof setTimeout>>();

  now(): number {
    const raw =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    if (raw < this.lastTimestamp) {
      return this.lastTimestamp;
    }
    this.lastTimestamp = raw;
    return raw;
  }

  requestFrame(callback: (timestamp: number) => void): number {
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      return window.requestAnimationFrame(ts => {
        const monotonic = Math.max(this.lastTimestamp, Number.isFinite(ts) ? ts : this.now());
        this.lastTimestamp = monotonic;
        callback(monotonic);
      });
    }
    const handle = this.fallbackHandleSeq++;
    const timer = setTimeout(() => {
      this.fallbackTimers.delete(handle);
      callback(this.now());
    }, 16);
    this.fallbackTimers.set(handle, timer);
    return handle;
  }

  cancelFrame(handle: number): void {
    if (
      typeof window !== 'undefined' &&
      typeof window.cancelAnimationFrame === 'function' &&
      !this.fallbackTimers.has(handle)
    ) {
      window.cancelAnimationFrame(handle);
      return;
    }
    const timer = this.fallbackTimers.get(handle);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.fallbackTimers.delete(handle);
    }
  }
}

/**
 * Deterministic manual frame clock for unit, timeline, and multi-Hz equivalence tests (`P04.1`).
 */
export class ManualFrameClock implements AnimationClock {
  private currentTimeMs: number;
  private nextHandle = 1;
  private readonly callbacks = new Map<number, (timestamp: number) => void>();

  constructor(initialTimeMs = 0) {
    this.currentTimeMs = initialTimeMs;
  }

  now(): number {
    return this.currentTimeMs;
  }

  pendingCount(): number {
    return this.callbacks.size;
  }

  requestFrame(callback: (timestamp: number) => void): number {
    const id = this.nextHandle++;
    this.callbacks.set(id, callback);
    return id;
  }

  cancelFrame(handle: number): void {
    this.callbacks.delete(handle);
  }

  /**
   * Advances clock by `deltaMs` and flushes currently queued frame callbacks once.
   */
  advance(deltaMs: number): number {
    const safeDelta = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
    this.currentTimeMs += safeDelta;
    const batch = [...this.callbacks.entries()];
    this.callbacks.clear();
    for (const [, cb] of batch) {
      cb(this.currentTimeMs);
    }
    return batch.length;
  }

  /**
   * Simulates `frameCount` consecutive VSync ticks at the specified refresh rate (`hz`: 30/60/90/120/144).
   */
  stepFrames(frameCount: number, hz = 60): void {
    const intervalMs = 1000 / Math.max(1, hz);
    for (let i = 0; i < frameCount; i++) {
      if (this.callbacks.size === 0) break;
      this.advance(intervalMs);
    }
  }

  /**
   * Steps frames at `hz` until no callbacks remain or `maxDurationMs` elapses.
   */
  flushAll(hz = 60, maxDurationMs = 10_000): number {
    const intervalMs = 1000 / Math.max(1, hz);
    const limit = this.currentTimeMs + maxDurationMs;
    let ticks = 0;
    while (this.callbacks.size > 0 && this.currentTimeMs < limit) {
      this.advance(intervalMs);
      ticks++;
    }
    return ticks;
  }
}

export const ANIMATION_CLOCK = new InjectionToken<AnimationClock>('ANIMATION_CLOCK', {
  providedIn: 'root',
  factory: () => new BrowserFrameClock()
});
