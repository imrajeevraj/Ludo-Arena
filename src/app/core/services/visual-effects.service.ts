import { Injectable, Optional, signal } from '@angular/core';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { AnimationHandle, AnimationScheduler } from '../animation/animation-scheduler';
import {
  CaptureBurstEffect,
  HomeCompletionEffect,
  LandingPulseEffect,
  TrailEffect,
  UnderGlowEffect
} from '../models/animation.models';
import { PlayerColor } from '../models/game.models';

/**
 * Bounded visual-effect manager backed by `AnimationScheduler` (`P04.5`, `P04.10`, `REC-020`).
 * Zero untracked `setTimeout` timers; enforces adaptive quality particle/effect budgets.
 */
@Injectable({ providedIn: 'root' })
export class VisualEffectsService {
  private readonly scheduler: AnimationScheduler;
  private readonly quality: AnimationQualityService | null;

  readonly trails = signal<TrailEffect[]>([]);
  readonly landingPulses = signal<LandingPulseEffect[]>([]);
  readonly captureBursts = signal<CaptureBurstEffect[]>([]);
  readonly homeCompletions = signal<HomeCompletionEffect[]>([]);
  readonly underGlow = signal<UnderGlowEffect | null>(null);

  private nextId = 1;
  private readonly activeHandles = new Set<AnimationHandle>();

  constructor(
    @Optional() scheduler?: AnimationScheduler,
    @Optional() quality?: AnimationQualityService
  ) {
    this.scheduler = scheduler ?? new AnimationScheduler();
    this.quality = quality ?? null;
  }

  activeHandleCount(): number {
    return this.activeHandles.size;
  }

  setUnderGlow(effect: UnderGlowEffect | null): void {
    if (effect && this.quality && !this.quality.profile().enableShadows && this.quality.isReducedMotion()) {
      this.underGlow.set(null);
      return;
    }
    this.underGlow.set(effect);
  }

  spawnTrail(row: number, col: number, color: PlayerColor, durationMs = 240): void {
    const maxTrails = this.quality?.profile().maxTrails ?? 6;
    if (maxTrails <= 0) return;

    const id = this.nextId++;
    const entry: TrailEffect = { id, row, col, color, createdAt: this.scheduler.now() };
    this.trails.update(list => (maxTrails <= 1 ? [entry] : [...list.slice(-(maxTrails - 1)), entry]));
    this.scheduleCleanup(() => {
      this.trails.update(list => list.filter(item => item.id !== id));
    }, durationMs, `vfx-trail-${id}`);
  }

  spawnLandingPulse(
    row: number,
    col: number,
    color: PlayerColor,
    kind: LandingPulseEffect['kind'] = 'step',
    durationMs = 180
  ): void {
    const maxPulses = this.quality?.profile().maxLandingPulses ?? 5;
    if (maxPulses <= 0) return;

    const id = this.nextId++;
    const entry: LandingPulseEffect = { id, row, col, color, kind };
    this.landingPulses.update(list =>
      maxPulses <= 1 ? [entry] : [...list.slice(-(maxPulses - 1)), entry]
    );
    this.scheduleCleanup(() => {
      this.landingPulses.update(list => list.filter(item => item.id !== id));
    }, durationMs, `vfx-pulse-${id}`);
  }

  spawnCaptureBurst(
    row: number,
    col: number,
    attackerColor: PlayerColor,
    victimColor: PlayerColor,
    durationMs = 420
  ): void {
    const maxBursts = this.quality?.profile().maxCaptureBursts ?? 4;
    if (maxBursts <= 0) return;

    const id = this.nextId++;
    const entry: CaptureBurstEffect = { id, row, col, attackerColor, victimColor };
    this.captureBursts.update(list =>
      maxBursts <= 1 ? [entry] : [...list.slice(-(maxBursts - 1)), entry]
    );
    this.scheduleCleanup(() => {
      this.captureBursts.update(list => list.filter(item => item.id !== id));
    }, durationMs, `vfx-burst-${id}`);
  }

  spawnHomeCompletion(
    row: number,
    col: number,
    color: PlayerColor,
    playerId: number,
    tokenIndex: number,
    finishedCount: number,
    durationMs = 750
  ): void {
    const maxHomeFx = this.quality?.isReducedMotion() ? 1 : 3;
    const effectiveDuration = this.quality?.isReducedMotion()
      ? Math.min(220, durationMs)
      : Math.max(120, durationMs);
    const id = this.nextId++;
    const entry: HomeCompletionEffect = {
      id,
      row,
      col,
      color,
      playerId,
      tokenIndex,
      finishedCount,
      durationMs: effectiveDuration
    };
    this.homeCompletions.update(list =>
      maxHomeFx <= 1 ? [entry] : [...list.slice(-(maxHomeFx - 1)), entry]
    );
    this.scheduleCleanup(() => {
      this.homeCompletions.update(list => list.filter(item => item.id !== id));
    }, effectiveDuration, `vfx-home-${id}`);
  }

  clearAll(): void {
    for (const handle of [...this.activeHandles]) {
      handle.cancel();
    }
    this.activeHandles.clear();
    this.trails.set([]);
    this.landingPulses.set([]);
    this.captureBursts.set([]);
    this.homeCompletions.set([]);
    this.underGlow.set(null);
  }

  private scheduleCleanup(fn: () => void, delayMs: number, tag: string): void {
    const handle = this.scheduler.scheduleDelayed(
      Math.max(10, delayMs),
      () => {
        this.activeHandles.delete(handle);
        fn();
      },
      tag
    );
    this.activeHandles.add(handle);
  }
}
