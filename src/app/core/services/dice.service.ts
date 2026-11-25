import { Injectable } from '@angular/core';
import { DiceConfiguration, PlayerColor } from '../models/game.models';

@Injectable({ providedIn: 'root' })
export class DiceProbabilityService {
  private locked = false;
  private randomSource: (() => number) | null = null;

  readonly presets: Record<'fair'|'mild'|'strong', DiceConfiguration> = {
    fair: { name: 'fair', advantage: false, blueGreen: {1:1/6,2:1/6,3:1/6,4:1/6,5:1/6,6:1/6}, redYellow: {1:1/6,2:1/6,3:1/6,4:1/6,5:1/6,6:1/6}, smartBoost: 0 },
    mild: { name: 'mild', advantage: true, blueGreen: {1:.15,2:.15,3:.15,4:.15,5:.15,6:.25}, redYellow: {1:.18,2:.18,3:.18,4:.18,5:.18,6:.10}, smartBoost: .08 },
    strong: { name: 'strong', advantage: true, blueGreen: {1:.13,2:.13,3:.13,4:.13,5:.13,6:.35}, redYellow: {1:.184,2:.184,3:.184,4:.184,5:.184,6:.08}, smartBoost: .12 }
  };
  config: DiceConfiguration = this.presets.strong;
  history: number[] = [];

  setPreset(name: 'fair'|'mild'|'strong') { this.config = { ...this.presets[name] }; }

  setCustom(blueGreen: Record<number,number>, redYellow: Record<number,number>, smartBoost = 0) {
    this.config = {
      name: 'custom',
      advantage: true,
      blueGreen: this.normalize(blueGreen),
      redYellow: this.normalize(redYellow),
      smartBoost
    };
  }

  setRandomSource(source: () => number) { this.randomSource = source; }
  releaseLock() { this.locked = false; }

  roll(color: PlayerColor, strategicBonus?: number[]): number {
    if (this.locked) throw new Error('Dice is already rolling');
    this.locked = true;
    try {
      const advantages = color === 'blue' || color === 'green';
      let probabilities = advantages ? { ...this.config.blueGreen } : { ...this.config.redYellow };
      if (!this.config.advantage) probabilities = { ...this.presets.fair.blueGreen };
      if (strategicBonus?.length) {
        if (strategicBonus.some(value => !Number.isInteger(value) || value < 1 || value > 6)) {
          throw new RangeError('Strategic dice outcomes must be between 1 and 6');
        }
        for (const value of strategicBonus) {
          probabilities[value] = Math.max(
            Number.EPSILON,
            (probabilities[value] ?? 0) + (advantages ? this.config.smartBoost : -this.config.smartBoost * .25)
          );
        }
        probabilities = this.normalize(probabilities);
      }
      const source = this.randomSource?.()
        ?? (typeof crypto !== 'undefined' && crypto.getRandomValues
          ? crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000
          : Math.random());
      if (!Number.isFinite(source) || source < 0 || source >= 1) {
        throw new RangeError('Random source must return a value in [0, 1)');
      }
      let cumulative = 0;
      let result = 6;
      for (let value = 1; value <= 6; value++) {
        cumulative += probabilities[value];
        if (source < cumulative) { result = value; break; }
      }
      this.history.push(result);
      return result;
    } finally {
      this.locked = false;
    }
  }

  isLocked() { return this.locked; }

  private normalize(values: Record<number, number>): Record<number, number> {
    const weights = [1,2,3,4,5,6].map(value => values[value]);
    if (weights.some(weight => !Number.isFinite(weight) || weight <= 0)) {
      throw new RangeError('Each dice probability must be a positive finite number');
    }
    const sum = weights.reduce((total, weight) => total + weight, 0);
    if (sum <= 0) throw new RangeError('Dice probabilities must have a positive total');
    return Object.fromEntries(weights.map((weight, index) => [index + 1, weight / sum]));
  }
}

export { DiceProbabilityService as DiceService };
