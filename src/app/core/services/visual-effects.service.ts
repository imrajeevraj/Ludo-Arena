import { Injectable, signal } from '@angular/core';
import {
  CaptureBurstEffect,
  LandingPulseEffect,
  TrailEffect,
  UnderGlowEffect
} from '../models/animation.models';
import { PlayerColor } from '../models/game.models';

@Injectable({ providedIn: 'root' })
export class VisualEffectsService {
  readonly trails = signal<TrailEffect[]>([]);
  readonly landingPulses = signal<LandingPulseEffect[]>([]);
  readonly captureBursts = signal<CaptureBurstEffect[]>([]);
  readonly underGlow = signal<UnderGlowEffect | null>(null);

  private nextId = 1;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  setUnderGlow(effect: UnderGlowEffect | null): void {
    this.underGlow.set(effect);
  }

  spawnTrail(row: number, col: number, color: PlayerColor, durationMs = 240): void {
    const id = this.nextId++;
    const entry: TrailEffect = { id, row, col, color, createdAt: Date.now() };
    this.trails.update(list => [...list.slice(-5), entry]);
    this.scheduleCleanup(() => {
      this.trails.update(list => list.filter(item => item.id !== id));
    }, durationMs);
  }

  spawnLandingPulse(
    row: number,
    col: number,
    color: PlayerColor,
    kind: LandingPulseEffect['kind'] = 'step',
    durationMs = 180
  ): void {
    const id = this.nextId++;
    const entry: LandingPulseEffect = { id, row, col, color, kind };
    this.landingPulses.update(list => [...list.slice(-4), entry]);
    this.scheduleCleanup(() => {
      this.landingPulses.update(list => list.filter(item => item.id !== id));
    }, durationMs);
  }

  spawnCaptureBurst(
    row: number,
    col: number,
    attackerColor: PlayerColor,
    victimColor: PlayerColor,
    durationMs = 420
  ): void {
    const id = this.nextId++;
    const entry: CaptureBurstEffect = { id, row, col, attackerColor, victimColor };
    this.captureBursts.update(list => [...list, entry]);
    this.scheduleCleanup(() => {
      this.captureBursts.update(list => list.filter(item => item.id !== id));
    }, durationMs);
  }

  clearAll(): void {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.trails.set([]);
    this.landingPulses.set([]);
    this.captureBursts.set([]);
    this.underGlow.set(null);
  }

  private scheduleCleanup(fn: () => void, delayMs: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      fn();
    }, Math.max(10, delayMs));
    this.timers.add(timer);
  }
}
