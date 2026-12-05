import { describe, expect, it } from 'vitest';
import { ManualFrameClock } from './animation-clock';
import { AnimationScheduler, AnimationTimelineStage } from './animation-scheduler';

describe('P04.1 & P04.2 — AnimationScheduler & Deterministic Timelines', () => {
  it('stops frame loop immediately when idle and shares a single rAF callback across simultaneous tracks', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const intervals: number[] = [];
    scheduler.setFrameIntervalObserver(d => intervals.push(d));

    expect(scheduler.activeFrameLoopRunning()).toBe(false);
    expect(clock.pendingCount()).toBe(0);

    let aLast = -1;
    let bLast = -1;
    const hA = scheduler.scheduleTrack({ durationMs: 100, tag: 'a', onUpdate: p => (aLast = p) });
    const hB = scheduler.scheduleTrack({ durationMs: 200, tag: 'b', onUpdate: p => (bLast = p) });

    // Only ONE rAF registration shared across both tracks
    expect(scheduler.activeTrackCount()).toBe(2);
    expect(scheduler.activeFrameLoopRunning()).toBe(true);
    expect(clock.pendingCount()).toBe(1);

    clock.advance(100);
    expect(await hA.promise).toBe('COMPLETED');
    expect(aLast).toBe(1);
    expect(bLast).toBeCloseTo(0.5, 4);
    expect(scheduler.activeTrackCount()).toBe(1);

    clock.advance(100);
    expect(await hB.promise).toBe('COMPLETED');
    expect(bLast).toBe(1);
    expect(scheduler.activeTrackCount()).toBe(0);
    expect(scheduler.activeFrameLoopRunning()).toBe(false);
    expect(clock.pendingCount()).toBe(0);
    expect(intervals).toEqual([100, 100]);
  });

  it('produces equivalent completion outcomes and elapsed duration across 30Hz, 60Hz, 90Hz, 120Hz, and 144Hz', async () => {
    for (const hz of [30, 60, 90, 120, 144]) {
      const clock = new ManualFrameClock(0);
      const scheduler = new AnimationScheduler(clock);
      let finalProgress = 0;
      let completed = false;

      const handle = scheduler.scheduleTrack({
        durationMs: 300,
        onUpdate: p => {
          finalProgress = p;
        },
        onComplete: () => {
          completed = true;
        }
      });

      clock.flushAll(hz, 2000);
      expect(await handle.promise).toBe('COMPLETED');
      expect(completed).toBe(true);
      expect(finalProgress).toBe(1);
      // High refresh rates must not make the 300ms animation complete early
      expect(clock.now()).toBeGreaterThanOrEqual(300);
      expect(clock.now()).toBeLessThan(300 + 1000 / hz + 1);
      expect(clock.pendingCount()).toBe(0);
    }
  });

  it('distinguishes CANCELLED from COMPLETED, handles repeated cancel, zero-duration, epoch invalidation, and exceptions', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);

    // 1. Cancelled track NEVER fires onComplete
    let completed = false;
    let cancelled = false;
    const h1 = scheduler.scheduleTrack({
      durationMs: 200,
      onComplete: () => (completed = true),
      onCancel: () => (cancelled = true)
    });
    h1.cancel();
    h1.cancel(); // idempotent repeated cancel
    expect(await h1.promise).toBe('CANCELLED');
    expect(completed).toBe(false);
    expect(cancelled).toBe(true);
    expect(scheduler.activeFrameLoopRunning()).toBe(false);

    // 2. Zero-duration completes synchronously with progress=1
    let zeroProg = -1;
    const hZero = scheduler.scheduleTrack({
      durationMs: 0,
      onUpdate: p => (zeroProg = p)
    });
    expect(await hZero.promise).toBe('COMPLETED');
    expect(zeroProg).toBe(1);

    // 3. Invalid epoch immediately rejects/cancels before registering and mid-flight
    const hStaleBefore = scheduler.scheduleTrack({
      durationMs: 100,
      epoch: 1,
      isEpochValid: e => e === 2
    });
    expect(await hStaleBefore.promise).toBe('CANCELLED');

    let liveEpoch = 3;
    const hStaleMid = scheduler.scheduleTrack({
      durationMs: 100,
      epoch: 3,
      isEpochValid: e => e === liveEpoch
    });
    liveEpoch = 4;
    clock.advance(16);
    expect(await hStaleMid.promise).toBe('CANCELLED');

    // 4. Exception inside onUpdate transitions track to FAILED without breaking sibling track
    let errCaught: unknown = null;
    let siblingDone = false;
    const hBad = scheduler.scheduleTrack({
      durationMs: 100,
      onUpdate: p => {
        if (p > 0) throw new Error('Simulated frame error');
      },
      onError: e => (errCaught = e)
    });
    const hGood = scheduler.scheduleTrack({
      durationMs: 100,
      onComplete: () => (siblingDone = true)
    });
    clock.advance(50);
    expect(await hBad.promise).toBe('FAILED');
    expect(errCaught).toBeInstanceOf(Error);
    clock.advance(50);
    expect(await hGood.promise).toBe('COMPLETED');
    expect(siblingDone).toBe(true);
    expect(clock.pendingCount()).toBe(0);
  });

  it('executes sequential timeline stages cleanly and settles in 1 tick across long frame gaps (100ms..30s) & fastForwardTracks', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const stages: AnimationTimelineStage[] = [];
    const exits: string[] = [];

    const handle = scheduler.runTimeline(
      [
        { name: 'prep', stage: 'ANTICIPATION', durationMs: 50, onExit: () => exits.push('prep') },
        { name: 'move', stage: 'ACTIVE_MOTION', durationMs: 150, onExit: () => exits.push('move') },
        { name: 'settle', stage: 'SETTLE', durationMs: 100, onExit: () => exits.push('settle') }
      ],
      {
        tag: 'demo-timeline',
        onStageChange: s => stages.push(s)
      }
    );

    // Simulate 30-second background gap in ONE frame — must settle cleanly with zero catch-up loop
    clock.advance(30_000);
    expect(await handle.promise).toBe('COMPLETED');
    expect(exits).toEqual(['prep', 'move', 'settle']);
    expect(stages).toContain('ANTICIPATION');
    expect(stages).toContain('SETTLE');
    expect(stages[stages.length - 1]).toBe('COMPLETED');

    // Verify fastForwardTracks & scheduleDelayed & ngOnDestroy cleanup
    let delayedFired = false;
    const dHandle = scheduler.scheduleDelayed(500, () => (delayedFired = true), 'vfx-test');
    scheduler.fastForwardTracks('vfx-');
    expect(await dHandle.promise).toBe('COMPLETED');
    expect(delayedFired).toBe(true);

    const hDestroy = scheduler.scheduleTrack({ durationMs: 500, tag: 'linger' });
    scheduler.ngOnDestroy();
    expect(await hDestroy.promise).toBe('CANCELLED');
    expect(clock.pendingCount()).toBe(0);

    // Verify exception isolation on zero-duration, initial sync update, onComplete, and finishTrackImmediately
    const hZeroErr = scheduler.scheduleTrack({
      durationMs: 0,
      onUpdate: () => {
        throw new Error('zero fail');
      }
    });
    expect(await hZeroErr.promise).toBe('FAILED');

    const hInitErr = scheduler.scheduleTrack({
      durationMs: 100,
      onUpdate: () => {
        throw new Error('init fail');
      }
    });
    expect(await hInitErr.promise).toBe('FAILED');

    const hCompErr = scheduler.scheduleTrack({
      durationMs: 50,
      onComplete: () => {
        throw new Error('complete fail');
      }
    });
    clock.advance(50);
    expect(await hCompErr.promise).toBe('FAILED');

    const hFastErr = scheduler.scheduleTrack({
      durationMs: 100,
      onComplete: () => {
        throw new Error('fast-forward fail');
      }
    });
    hFastErr.finishImmediately();
    expect(await hFastErr.promise).toBe('FAILED');

    // Empty timeline completes cleanly
    const hEmpty = scheduler.runTimeline([]);
    expect(await hEmpty.promise).toBe('COMPLETED');
    expect(clock.pendingCount()).toBe(0);
  });
});
