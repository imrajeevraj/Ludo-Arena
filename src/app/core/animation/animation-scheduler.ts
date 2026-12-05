import { Inject, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { ANIMATION_CLOCK, AnimationClock, BrowserFrameClock } from './animation-clock';
import { clamp01 } from './easing';

export type AnimationTerminalOutcome = 'COMPLETED' | 'CANCELLED' | 'FAILED';

export type AnimationTimelineStage =
  | 'PREPARATION'
  | 'ANTICIPATION'
  | 'ACCELERATION'
  | 'ACTIVE_MOTION'
  | 'DECELERATION'
  | 'IMPACT'
  | 'SETTLE'
  | 'COMPLETED';

export interface AnimationHandle {
  readonly id: number;
  readonly tag: string;
  readonly promise: Promise<AnimationTerminalOutcome>;
  isActive(): boolean;
  cancel(): void;
  finishImmediately(): void;
}

export interface TrackScheduleOptions {
  readonly durationMs: number;
  readonly tag?: string;
  readonly epoch?: number;
  readonly isEpochValid?: (epoch: number) => boolean;
  readonly onUpdate?: (progress: number, elapsedMs: number) => void;
  readonly onComplete?: () => void;
  readonly onCancel?: () => void;
  readonly onError?: (error: unknown) => void;
}

export interface TimelineSegmentSpec {
  readonly name: string;
  readonly stage: AnimationTimelineStage;
  readonly durationMs: number;
  readonly onEnter?: () => void;
  readonly onUpdate?: (localProgress: number, segmentElapsedMs: number) => void;
  readonly onExit?: () => void;
}

interface InternalTrack {
  readonly id: number;
  readonly tag: string;
  readonly durationMs: number;
  readonly startTimeMs: number;
  readonly epoch?: number;
  readonly isEpochValid?: (epoch: number) => boolean;
  readonly onUpdate?: (progress: number, elapsedMs: number) => void;
  readonly onComplete?: () => void;
  readonly onCancel?: () => void;
  readonly onError?: (error: unknown) => void;
  active: boolean;
  resolve: (outcome: AnimationTerminalOutcome) => void;
}

/**
 * Unified frame-synchronized animation scheduler & deterministic timeline engine (`P04.1`, `P04.2`, `REC-020`).
 *
 * Architectural guarantees:
 * - Single shared `requestAnimationFrame` loop that runs ONLY when active tracks > 0 (`0` idle spin).
 * - Elapsed-time driven progression (`progress = (now - startTime) / durationMs`), identical at 30/60/90/120/144Hz.
 * - Strict terminal outcome separation (`COMPLETED` vs `CANCELLED` vs `FAILED`); cancelled tracks NEVER invoke `onComplete`.
 * - Single-tick fast-forward on long frame gaps or `visibilitychange` backgrounding (`fastForwardTracks()`).
 * - Exception isolation: a faulty track callback transitions to `FAILED` without crashing sibling tracks or leaving dangling rAF handles.
 */
@Injectable({ providedIn: 'root' })
export class AnimationScheduler implements OnDestroy {
  private readonly clock: AnimationClock;
  private readonly tracks = new Map<number, InternalTrack>();
  private nextTrackId = 1;
  private rafHandle: number | null = null;
  private lastTickTimeMs: number | null = null;
  private frameIntervalObserver: ((deltaMs: number) => void) | null = null;

  readonly activeTrackCount = signal<number>(0);
  readonly activeFrameLoopRunning = signal<boolean>(false);
  readonly lastFrameWorkMs = signal<number>(0);
  readonly totalFramesProcessed = signal<number>(0);

  constructor(@Optional() @Inject(ANIMATION_CLOCK) clock?: AnimationClock) {
    this.clock = clock ?? new BrowserFrameClock();
  }

  now(): number {
    return this.clock.now();
  }

  setFrameIntervalObserver(observer: ((deltaMs: number) => void) | null): void {
    this.frameIntervalObserver = observer;
  }

  /**
   * Schedules a frame-synchronized animation track.
   * Zero-duration tracks complete deterministically on the next safe boundary (or synchronously before returning).
   */
  scheduleTrack(options: TrackScheduleOptions): AnimationHandle {
    const id = this.nextTrackId++;
    const tag = options.tag ?? `track-${id}`;
    const durationMs = Number.isFinite(options.durationMs) ? Math.max(0, options.durationMs) : 0;

    let resolvePromise!: (outcome: AnimationTerminalOutcome) => void;
    const promise = new Promise<AnimationTerminalOutcome>(resolve => {
      resolvePromise = resolve;
    });

    const track: InternalTrack = {
      id,
      tag,
      durationMs,
      startTimeMs: this.clock.now(),
      epoch: options.epoch,
      isEpochValid: options.isEpochValid,
      onUpdate: options.onUpdate,
      onComplete: options.onComplete,
      onCancel: options.onCancel,
      onError: options.onError,
      active: true,
      resolve: resolvePromise
    };

    const handle: AnimationHandle = {
      id,
      tag,
      promise,
      isActive: () => track.active,
      cancel: () => this.cancelTrack(id),
      finishImmediately: () => this.finishTrackImmediately(id)
    };

    // Validate epoch immediately before registering
    if (track.epoch !== undefined && track.isEpochValid && !track.isEpochValid(track.epoch)) {
      track.active = false;
      this.safeInvoke(track.onCancel);
      track.resolve('CANCELLED');
      return handle;
    }

    // Zero-duration track settles cleanly at progress = 1 without scheduling an rAF frame
    if (durationMs <= 0) {
      try {
        track.onUpdate?.(1, 0);
        track.active = false;
        track.onComplete?.();
        track.resolve('COMPLETED');
      } catch (error) {
        track.active = false;
        track.onError?.(error);
        track.resolve('FAILED');
      }
      return handle;
    }

    this.tracks.set(id, track);
    this.activeTrackCount.set(this.tracks.size);

    // Emit initial frame (progress = 0) synchronously so state is immediately observable
    try {
      track.onUpdate?.(0, 0);
    } catch (error) {
      this.failTrack(track, error);
      return handle;
    }

    if (track.active) {
      this.ensureLoopRunning();
    }

    return handle;
  }

  /**
   * Schedules a tracked delayed callback (replaces untracked `setTimeout` for visual effects & finish pops).
   */
  scheduleDelayed(delayMs: number, callback: () => void, tag = 'delayed-effect'): AnimationHandle {
    return this.scheduleTrack({
      durationMs: Math.max(0, delayMs),
      tag,
      onComplete: callback
    });
  }

  /**
   * Executes an ordered sequence of `TimelineSegmentSpec` segments on a single continuous frame track,
   * ensuring zero inter-segment timer gaps and smooth elapsed-time transitions (`P04.2`).
   */
  runTimeline(
    segments: readonly TimelineSegmentSpec[],
    options: {
      tag?: string;
      timeScale?: number;
      epoch?: number;
      isEpochValid?: (epoch: number) => boolean;
      onStageChange?: (stage: AnimationTimelineStage, segmentName: string) => void;
      onComplete?: () => void;
      onCancel?: () => void;
      onError?: (error: unknown) => void;
    } = {}
  ): AnimationHandle {
    const scale = options.timeScale ?? 1;
    const scaled = segments.map(seg => ({
      seg,
      durationMs: Math.max(0, seg.durationMs * scale)
    }));

    let totalDurationMs = 0;
    const boundaries: { seg: TimelineSegmentSpec; startMs: number; endMs: number; durationMs: number }[] = [];
    for (const item of scaled) {
      boundaries.push({
        seg: item.seg,
        startMs: totalDurationMs,
        endMs: totalDurationMs + item.durationMs,
        durationMs: item.durationMs
      });
      totalDurationMs += item.durationMs;
    }

    let activeSegIndex = -1;

    return this.scheduleTrack({
      durationMs: totalDurationMs,
      tag: options.tag ?? 'timeline',
      epoch: options.epoch,
      isEpochValid: options.isEpochValid,
      onUpdate: (progress, elapsedMs) => {
        if (boundaries.length === 0) return;
        const clampedElapsed = Math.min(totalDurationMs, Math.max(0, progress >= 1 ? totalDurationMs : elapsedMs));

        // Find active segment for current elapsed timestamp (advancing sequentially through any skipped short segments)
        let targetIndex = boundaries.length - 1;
        for (let i = 0; i < boundaries.length; i++) {
          if (clampedElapsed < boundaries[i].endMs || i === boundaries.length - 1) {
            targetIndex = i;
            break;
          }
        }

        while (activeSegIndex < targetIndex) {
          if (activeSegIndex >= 0) {
            const prev = boundaries[activeSegIndex];
            prev.seg.onUpdate?.(1, prev.durationMs);
            prev.seg.onExit?.();
          }
          activeSegIndex++;
          const next = boundaries[activeSegIndex];
          options.onStageChange?.(next.seg.stage, next.seg.name);
          next.seg.onEnter?.();
        }

        const current = boundaries[activeSegIndex];
        const segElapsed = Math.max(0, clampedElapsed - current.startMs);
        const localProgress =
          current.durationMs <= 0 ? 1 : clamp01(segElapsed / current.durationMs);
        current.seg.onUpdate?.(localProgress, segElapsed);

        if (progress >= 1) {
          current.seg.onExit?.();
          options.onStageChange?.('COMPLETED', current.seg.name);
        }
      },
      onComplete: options.onComplete,
      onCancel: options.onCancel,
      onError: options.onError
    });
  }

  cancelTrack(trackId: number): void {
    const track = this.tracks.get(trackId);
    if (!track || !track.active) return;
    track.active = false;
    this.tracks.delete(trackId);
    this.syncLoopState();
    this.safeInvoke(track.onCancel);
    track.resolve('CANCELLED');
  }

  /**
   * Immediately completes an active track at progress=1 (used for background-tab fast-forward recovery).
   */
  finishTrackImmediately(trackId: number): void {
    const track = this.tracks.get(trackId);
    if (!track || !track.active) return;
    track.active = false;
    this.tracks.delete(trackId);
    this.syncLoopState();
    try {
      track.onUpdate?.(1, track.durationMs);
      track.onComplete?.();
      track.resolve('COMPLETED');
    } catch (error) {
      track.onError?.(error);
      track.resolve('FAILED');
    }
  }

  /**
   * Cancels every active track whose tag starts with `tagPrefix` (or all tracks if omitted).
   */
  cancelAll(tagPrefix?: string): void {
    const targets = [...this.tracks.values()].filter(
      t => !tagPrefix || t.tag.startsWith(tagPrefix)
    );
    for (const track of targets) {
      this.cancelTrack(track.id);
    }
  }

  /**
   * Fast-forwards active tracks matching `tagPrefix` (or all) to settled completion (`P04.9` background policy).
   */
  fastForwardTracks(tagPrefix?: string): void {
    const targets = [...this.tracks.values()].filter(
      t => !tagPrefix || t.tag.startsWith(tagPrefix)
    );
    for (const track of targets) {
      this.finishTrackImmediately(track.id);
    }
  }

  ngOnDestroy(): void {
    this.cancelAll();
  }

  private ensureLoopRunning(): void {
    if (this.rafHandle !== null || this.tracks.size === 0) return;
    this.lastTickTimeMs = this.clock.now();
    this.activeFrameLoopRunning.set(true);
    this.rafHandle = this.clock.requestFrame(timestamp => this.onFrame(timestamp));
  }

  private syncLoopState(): void {
    this.activeTrackCount.set(this.tracks.size);
    if (this.tracks.size === 0) {
      if (this.rafHandle !== null) {
        this.clock.cancelFrame(this.rafHandle);
        this.rafHandle = null;
      }
      this.lastTickTimeMs = null;
      this.activeFrameLoopRunning.set(false);
    }
  }

  private onFrame(timestamp: number): void {
    this.rafHandle = null;
    const workStart = this.clock.now();

    if (this.lastTickTimeMs !== null) {
      const delta = Math.max(0, timestamp - this.lastTickTimeMs);
      this.frameIntervalObserver?.(delta);
    }
    this.lastTickTimeMs = timestamp;

    const activeBatch = [...this.tracks.values()];
    for (const track of activeBatch) {
      if (!track.active) continue;

      if (track.epoch !== undefined && track.isEpochValid && !track.isEpochValid(track.epoch)) {
        this.cancelTrack(track.id);
        continue;
      }

      const elapsed = Math.max(0, timestamp - track.startTimeMs);
      const progress = track.durationMs <= 0 ? 1 : clamp01(elapsed / track.durationMs);

      try {
        track.onUpdate?.(progress, elapsed);
      } catch (error) {
        this.failTrack(track, error);
        continue;
      }

      if (!track.active) continue;

      if (progress >= 1) {
        track.active = false;
        this.tracks.delete(track.id);
        try {
          track.onComplete?.();
          track.resolve('COMPLETED');
        } catch (error) {
          track.onError?.(error);
          track.resolve('FAILED');
        }
      }
    }

    this.totalFramesProcessed.update(n => n + 1);
    this.lastFrameWorkMs.set(Math.max(0, this.clock.now() - workStart));
    this.syncLoopState();

    if (this.tracks.size > 0 && this.rafHandle === null) {
      this.activeFrameLoopRunning.set(true);
      this.rafHandle = this.clock.requestFrame(nextTs => this.onFrame(nextTs));
    }
  }

  private failTrack(track: InternalTrack, error: unknown): void {
    track.active = false;
    this.tracks.delete(track.id);
    this.syncLoopState();
    this.safeInvoke(() => track.onError?.(error));
    track.resolve('FAILED');
  }

  private safeInvoke(fn?: () => void): void {
    if (!fn) return;
    try {
      fn();
    } catch {
      // Prevent secondary callback exception from disrupting scheduler cleanup
    }
  }
}
