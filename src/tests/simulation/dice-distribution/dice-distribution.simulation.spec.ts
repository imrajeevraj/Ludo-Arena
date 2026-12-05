import { describe, expect, it } from 'vitest';
import { DiceProbabilityService } from '../../../app/core/services/dice.service';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Phase 00 Simulation — Seeded Dice Probability Distributions (P00.6)', () => {
  it('matches Mild advantage probabilities (BG 25% six / RY 10% six) across 40,000 seeded rolls', () => {
    const dice = new DiceProbabilityService();
    dice.setPreset('mild');
    dice.setRandomSource(mulberry32(202601));

    for (const [color, expectedSix, expectedOther] of [
      ['blue', 0.25, 0.15],
      ['green', 0.25, 0.15],
      ['red', 0.10, 0.18],
      ['yellow', 0.10, 0.18]
    ] as const) {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      const N = 10_000;
      for (let i = 0; i < N; i++) counts[dice.roll(color)]++;
      for (let f = 1; f <= 5; f++) {
        expect(counts[f] / N).toBeCloseTo(expectedOther, 1);
      }
      expect(counts[6] / N).toBeCloseTo(expectedSix, 1);
    }
  });

  it('matches Custom advantage probabilities (BG 40% six / RY 5% six) and sums to 1.0', () => {
    const dice = new DiceProbabilityService();
    dice.setCustom(
      { 1: 0.12, 2: 0.12, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.40 },
      { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 }
    );
    dice.setRandomSource(mulberry32(202602));

    const bgSum = Object.values(dice.config.blueGreen).reduce((a, b) => a + b, 0);
    const rySum = Object.values(dice.config.redYellow).reduce((a, b) => a + b, 0);
    expect(bgSum).toBeCloseTo(1, 12);
    expect(rySum).toBeCloseTo(1, 12);

    let blueSixes = 0;
    let redSixes = 0;
    const N = 10_000;
    for (let i = 0; i < N; i++) {
      if (dice.roll('blue') === 6) blueSixes++;
      if (dice.roll('red') === 6) redSixes++;
    }
    expect(blueSixes / N).toBeCloseTo(0.40, 1);
    expect(redSixes / N).toBeCloseTo(0.05, 1);
  });
});
