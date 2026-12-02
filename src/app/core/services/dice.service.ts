import { ALLOW_ADVANTAGE } from '../../edition';
import { Injectable } from '@angular/core';
import { BoundedRingBuffer, MAX_DICE_HISTORY } from '../engine/ring-buffer';
import { BoardType, colorsForBoardType, DiceConfiguration, PlayerColor } from '../models/game.models';

const PROBABILITY_TOLERANCE = 1e-9;

export function isValidCustomSixPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 99;
}

const FAIR: DiceConfiguration = {
      name: 'fair',
      advantage: false,
      blueGreen: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
      redYellow: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
      smartBoost: 0
    };
Object.freeze(FAIR.blueGreen);
Object.freeze(FAIR.redYellow);
Object.freeze(FAIR);
export { FAIR as FAIR_DICE_CONFIGURATION };

const PRESETS: Readonly<Record<'fair' | 'mild' | 'strong', DiceConfiguration>> =
  ALLOW_ADVANTAGE ? { fair: FAIR,
    mild: {
      name: 'mild',
      advantage: true,
      blueGreen: { 1: 0.15, 2: 0.15, 3: 0.15, 4: 0.15, 5: 0.15, 6: 0.25 },
      redYellow: { 1: 0.18, 2: 0.18, 3: 0.18, 4: 0.18, 5: 0.18, 6: 0.10 },
      smartBoost: 0
    },
    strong: {
      name: 'strong',
      advantage: true,
      blueGreen: { 1: 0.13, 2: 0.13, 3: 0.13, 4: 0.13, 5: 0.13, 6: 0.35 },
      redYellow: { 1: 0.184, 2: 0.184, 3: 0.184, 4: 0.184, 5: 0.184, 6: 0.08 },
      smartBoost: 0
    }
  } : { fair: FAIR, mild: FAIR, strong: FAIR };

@Injectable({ providedIn: 'root' })
export class DiceProbabilityService {
  private locked = false;
  private randomSource: (() => number) | null = null;

  readonly presets = PRESETS;
  private activeConfig = this.cloneConfig(ALLOW_ADVANTAGE ? PRESETS.strong : FAIR);

  get config(): DiceConfiguration {
    return ALLOW_ADVANTAGE ? this.activeConfig : FAIR;
  }

  set config(value: DiceConfiguration) {
    if (ALLOW_ADVANTAGE) this.activeConfig = value;
  }

  private readonly historyBuffer = new BoundedRingBuffer<number>(MAX_DICE_HISTORY);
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
    this.config = this.cloneConfig(this.presets[name]);
  }

  setCustom(blueGreen: Record<number, number>, redYellow: Record<number, number>, smartBoost = 0): void {
    if (!ALLOW_ADVANTAGE) return;
    if (typeof smartBoost !== 'number' || !Number.isFinite(smartBoost) || smartBoost < 0 || smartBoost > 1) {
      throw new RangeError('smartBoost must be a finite number between 0 and 1');
    }
    const normalizedBlueGreen = this.normalize(blueGreen);
    const normalizedRedYellow = this.normalize(redYellow);
    this.config = {
      name: 'custom',
      advantage: true,
      blueGreen: normalizedBlueGreen,
      redYellow: normalizedRedYellow,
      smartBoost
    };
  }

  setCustomSixPercentages(blueGreenSixPct: number, redYellowSixPct: number, smartBoost = 0): void {
    if (!ALLOW_ADVANTAGE) return;
    if (!isValidCustomSixPercent(blueGreenSixPct) || !isValidCustomSixPercent(redYellowSixPct)) {
      throw new RangeError('Custom six probabilities must be finite numbers between 1 and 99');
    }
    const blueSix = blueGreenSixPct / 100;
    const redSix = redYellowSixPct / 100;
    const blueOther = (1 - blueSix) / 5;
    const redOther = (1 - redSix) / 5;
    this.setCustom(
      { 1: blueOther, 2: blueOther, 3: blueOther, 4: blueOther, 5: blueOther, 6: blueSix },
      { 1: redOther, 2: redOther, 3: redOther, 4: redOther, 5: redOther, 6: redSix },
      smartBoost
    );
  }

  setRandomSource(source: () => number): void {
    this.randomSource = source;
  }

  releaseLock(): void {
    this.locked = false;
  }

  roll(color: PlayerColor, strategicBonus?: number[], boardId: BoardType = 'classic-square'): number {
    if (!colorsForBoardType(boardId).includes(color)) {
      throw new RangeError(`Invalid player color: ${String(color)}`);
    }
    if (this.locked) throw new Error('Dice is already rolling');
    this.locked = true;
    try {
      let probabilities: Record<number, number>;

      // P01.5 / REC-012: Classic / non-advantage mode unconditionally uses exact 1/6 fair probabilities
      // and ignores color advantage, smartBoost, and optional strategicBonus inputs.
      if (!ALLOW_ADVANTAGE || boardId !== 'classic-square' || !this.config.advantage || this.config.name === 'fair') {
        probabilities = this.presets.fair.blueGreen;
      } else {
        const advantages = color === 'blue' || color === 'green';
        probabilities = advantages ? this.config.blueGreen : this.config.redYellow;
        if (strategicBonus?.length) {
          if (strategicBonus.some(value => !Number.isInteger(value) || value < 1 || value > 6)) {
            throw new RangeError('Strategic dice outcomes must be between 1 and 6');
          }
          if (this.config.smartBoost > 0) {
            const boosted = { ...probabilities };
            for (const value of strategicBonus) {
              boosted[value] = Math.max(
                Number.EPSILON,
                (boosted[value] ?? 0) + (advantages ? this.config.smartBoost : -this.config.smartBoost * 0.25)
              );
            }
            probabilities = this.normalize(boosted);
          }
        }
      }

      const source =
        this.randomSource?.() ??
        (typeof crypto !== 'undefined' && crypto.getRandomValues
          ? crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000
          : Math.random());
      if (!Number.isFinite(source) || source < 0 || source >= 1) {
        throw new RangeError('Random source must return a value in [0, 1)');
      }
      let cumulative = 0;
      let result = 6;
      for (let value = 1; value <= 6; value++) {
        cumulative += probabilities[value];
        if (source < cumulative) {
          result = value;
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

  isLocked(): boolean {
    return this.locked;
  }

  private cloneConfig(preset: DiceConfiguration): DiceConfiguration {
    return {
      ...preset,
      blueGreen: { ...preset.blueGreen },
      redYellow: { ...preset.redYellow }
    };
  }

  private normalize(values: Record<number, number>): Record<number, number> {
    if (!values || typeof values !== 'object') {
      throw new TypeError('Dice probability map is required');
    }
    const weights = [1, 2, 3, 4, 5, 6].map(value => values[value]);
    if (weights.some(weight => typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0)) {
      throw new RangeError('Each dice probability must be a positive finite number');
    }
    const sum = weights.reduce((total, weight) => total + weight, 0);
    if (!Number.isFinite(sum) || sum <= 0) {
      throw new RangeError('Dice probabilities must have a positive total');
    }
    const normalized = Object.fromEntries(weights.map((weight, index) => [index + 1, weight / sum]));
    const normalizedTotal = [1, 2, 3, 4, 5, 6].reduce((acc, face) => acc + normalized[face], 0);
    if (Math.abs(normalizedTotal - 1) > PROBABILITY_TOLERANCE) {
      throw new RangeError('Normalized dice probabilities must sum to 1');
    }
    return normalized;
  }
}

export { DiceProbabilityService as DiceService };
