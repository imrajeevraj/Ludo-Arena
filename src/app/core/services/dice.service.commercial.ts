import { Injectable } from '@angular/core';
import { BoundedRingBuffer, MAX_DICE_HISTORY } from '../engine/ring-buffer';
import { BoardType, colorsForBoardType, DiceConfiguration, PlayerColor } from '../models/game.models';

export const FAIR_DICE_PROBABILITIES = Object.freeze({
  1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6
});

export const FAIR_DICE_CONFIGURATION: DiceConfiguration = Object.freeze({
  name: 'fair',
  advantage: false,
  blueGreen: FAIR_DICE_PROBABILITIES,
  redYellow: FAIR_DICE_PROBABILITIES,
  smartBoost: 0
});

// Save migration still validates the legacy format before reporting edition incompatibility.
export function isValidCustomSixPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 99;
}

@Injectable({ providedIn: 'root' })
export class DiceProbabilityService {
  private locked = false;
  private randomSource: (() => number) | null = null;
  private readonly historyBuffer = new BoundedRingBuffer<number>(MAX_DICE_HISTORY);

  readonly presets = Object.freeze({
    fair: FAIR_DICE_CONFIGURATION,
    mild: FAIR_DICE_CONFIGURATION,
    strong: FAIR_DICE_CONFIGURATION
  });
  readonly config = FAIR_DICE_CONFIGURATION;
  totalRolls = 0;

  get history(): number[] {
    return this.historyBuffer.toArray();
  }

  set history(entries: number[]) {
    this.historyBuffer.replaceAll(Array.isArray(entries) ? entries : []);
  }

  resetHistory(): void {
    this.historyBuffer.clear();
    this.totalRolls = 0;
  }

  setPreset(name: 'fair' | 'mild' | 'strong'): void {
    if (!Object.prototype.hasOwnProperty.call(this.presets, name)) {
      throw new RangeError(`Unknown dice preset: ${String(name)}`);
    }
  }

  setCustomSixPercentages(_blueSix: number, _redSix: number, _smartBoost = 0): void {
    // Shared session and migration callers cannot change Commercial odds.
  }

  setRandomSource(source: () => number): void {
    this.randomSource = source;
  }

  releaseLock(): void {
    this.locked = false;
  }

  isLocked(): boolean {
    return this.locked;
  }

  roll(color: PlayerColor, _strategicBonus?: number[], boardId: BoardType = 'classic-square'): number {
    if (!colorsForBoardType(boardId).includes(color)) {
      throw new RangeError(`Invalid player color: ${String(color)}`);
    }
    if (this.locked) throw new Error('Dice is already rolling');
    this.locked = true;
    try {
      const source = this.randomSource?.() ??
        (typeof crypto !== 'undefined' && crypto.getRandomValues
          ? crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000
          : Math.random());
      if (!Number.isFinite(source) || source < 0 || source >= 1) {
        throw new RangeError('Random source must return a value in [0, 1)');
      }
      let cumulative = 0;
      let result = 6;
      for (let face = 1; face <= 6; face++) {
        cumulative += 1 / 6;
        if (source < cumulative) {
          result = face;
          break;
        }
      }
      this.historyBuffer.push(result);
      this.totalRolls = Math.min(Number.MAX_SAFE_INTEGER, this.totalRolls + 1);
      return result;
    } finally {
      this.locked = false;
    }
  }
}

export { DiceProbabilityService as DiceService };
