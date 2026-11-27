import { describe, expect, it } from 'vitest';
import { VALID_DICE_FACES } from '../../models/game.models';
import { createIsolatedSeededRng } from './ai-state-snapshot';
import { ProbabilityAnalyzer } from './probability-analyzer';

describe('P03.5 — ProbabilityAnalyzer Disclosed Distribution Fidelity', () => {
  it('returns exact 1/6 uniform probabilities in Classic mode even if malformed weights exist', () => {
    const classic = new ProbabilityAnalyzer({
      name: 'fair',
      advantage: false,
      blueGreen: { 1: 0.1, 2: 0.1, 3: 0.1, 4: 0.1, 5: 0.1, 6: 0.5 },
      redYellow: { 1: 0.2, 2: 0.2, 3: 0.2, 4: 0.2, 5: 0.1, 6: 0.1 },
      smartBoost: 0
    });

    for (const face of VALID_DICE_FACES) {
      expect(classic.getFaceProbability('blue', face)).toBeCloseTo(1 / 6, 9);
      expect(classic.getFaceProbability('red', face)).toBeCloseTo(1 / 6, 9);
    }
    expect(classic.getExpectedRollValue('blue')).toBeCloseTo(3.5, 9);
  });

  it('normalizes Asymmetric Advantage distributions and deduplicates union face probabilities', () => {
    const strong = new ProbabilityAnalyzer({
      name: 'strong',
      advantage: true,
      blueGreen: { 1: 0.13, 2: 0.13, 3: 0.13, 4: 0.13, 5: 0.13, 6: 0.35 },
      redYellow: { 1: 0.184, 2: 0.184, 3: 0.184, 4: 0.184, 5: 0.184, 6: 0.08 },
      smartBoost: 0
    });

    expect(strong.getFaceProbability('blue', 6)).toBeCloseTo(0.35, 6);
    expect(strong.getFaceProbability('green', 6)).toBeCloseTo(0.35, 6);
    expect(strong.getFaceProbability('red', 6)).toBeCloseTo(0.08, 6);
    expect(strong.getFaceProbability('yellow', 6)).toBeCloseTo(0.08, 6);

    // Duplicate face 6 in input iterable must only be summed once
    expect(strong.getUnionProbability('blue', [6, 6, 1])).toBeCloseTo(0.35 + 0.13, 6);

    // Falls back safely on corrupt face map
    const fallback = ProbabilityAnalyzer.normalizeFaceMap({ 1: -5, 2: Number.NaN });
    expect(fallback[6]).toBeCloseTo(1 / 6, 9);

    // Samples valid faces 1..6 using isolated PRNG
    const rng = createIsolatedSeededRng(12345);
    for (let i = 0; i < 100; i++) {
      const face = strong.sampleRoll('green', rng);
      expect(face).toBeGreaterThanOrEqual(1);
      expect(face).toBeLessThanOrEqual(6);
    }
  });
});
