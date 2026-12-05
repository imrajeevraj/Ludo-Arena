import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserFrameClock, ManualFrameClock } from './animation-clock';

describe('P04.1 — AnimationClock (BrowserFrameClock & ManualFrameClock)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ManualFrameClock advances monotonically, steps across refresh rates, cancels cleanly, and flushes all frames', () => {
    const clock = new ManualFrameClock(100);
    expect(clock.now()).toBe(100);
    expect(clock.pendingCount()).toBe(0);

    const seen: number[] = [];
    const h1 = clock.requestFrame(ts => seen.push(ts));
    const h2 = clock.requestFrame(ts => seen.push(ts + 1));
    expect(clock.pendingCount()).toBe(2);

    clock.cancelFrame(h2);
    expect(clock.pendingCount()).toBe(1);

    expect(clock.advance(16.5)).toBe(1);
    expect(seen).toEqual([116.5]);
    expect(clock.pendingCount()).toBe(0);

    // Negative / NaN delta is clamped to 0
    expect(clock.advance(-50)).toBe(0);
    expect(clock.advance(Number.NaN)).toBe(0);
    expect(clock.now()).toBe(116.5);

    // Chained frame stepping and flushAll
    let count = 0;
    const loop = () => {
      count++;
      if (count < 5) clock.requestFrame(loop);
    };
    clock.requestFrame(loop);
    clock.stepFrames(2, 60);
    expect(count).toBe(2);
    const remainingTicks = clock.flushAll(120, 5000);
    expect(remainingTicks).toBe(3);
    expect(count).toBe(5);
    expect(clock.pendingCount()).toBe(0);
    expect(h1).toBeGreaterThan(0);
  });

  it('BrowserFrameClock enforces monotonic timestamps and supports both rAF and non-rAF fallback', async () => {
    let fakePerf = 500;
    vi.spyOn(performance, 'now').mockImplementation(() => fakePerf);

    const clock = new BrowserFrameClock();
    expect(clock.now()).toBe(500);
    fakePerf = 420; // backwards jump clamped to monotonic 500
    expect(clock.now()).toBe(500);
    fakePerf = 525;
    expect(clock.now()).toBe(525);

    // Native rAF path
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(540);
      return 77;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    let firedAt = -1;
    const handle = clock.requestFrame(ts => {
      firedAt = ts;
    });
    expect(handle).toBe(77);
    expect(firedAt).toBe(540);
    clock.cancelFrame(77);
    expect(cancelSpy).toHaveBeenCalledWith(77);
    rafSpy.mockRestore();
    cancelSpy.mockRestore();

    // Non-rAF fallback path (SSR / headless without rAF)
    const origRaf = window.requestAnimationFrame;
    const origCancel = window.cancelAnimationFrame;
    Object.defineProperty(window, 'requestAnimationFrame', { value: undefined, configurable: true });
    Object.defineProperty(window, 'cancelAnimationFrame', { value: undefined, configurable: true });
    try {
      const cancelledHandle = clock.requestFrame(() => {});
      expect(cancelledHandle).toBeGreaterThan(0);
      clock.cancelFrame(cancelledHandle);

      const firedViaFallback = await new Promise<number>(resolve => {
        clock.requestFrame(ts => resolve(ts));
      });
      expect(firedViaFallback).toBeGreaterThanOrEqual(525);
    } finally {
      Object.defineProperty(window, 'requestAnimationFrame', { value: origRaf, configurable: true });
      Object.defineProperty(window, 'cancelAnimationFrame', { value: origCancel, configurable: true });
    }
  });
});
