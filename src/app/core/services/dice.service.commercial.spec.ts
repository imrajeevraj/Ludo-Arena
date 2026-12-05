import { describe, expect, it } from 'vitest';
import { ProbabilityAnalyzer } from '../ai/engine/probability-analyzer.commercial';
import { DiceProbabilityService as PersonalDiceService } from './dice.service';
import { DiceProbabilityService, FAIR_DICE_CONFIGURATION } from './dice.service.commercial';

describe('Commercial fair dice build', () => {
  it('keeps authoritative rolls and simulated odds fair for every color after custom requests', () => {
    const dice = new DiceProbabilityService();
    const personal = new PersonalDiceService();
    personal.setCustomSixPercentages(85, 2);
    const forecast = new ProbabilityAnalyzer(personal.config);
    dice.setPreset('strong');
    dice.setCustomSixPercentages(85, 2, 0.5);
    expect(dice.config).toBe(FAIR_DICE_CONFIGURATION);
    expect(Object.isFrozen(dice.config.blueGreen)).toBe(true);

    for (const color of ['red', 'green', 'yellow', 'blue'] as const) {
      for (let face = 1; face <= 6; face++) {
        const draw = () => (face - 0.5) / 6;
        dice.setRandomSource(draw);
        expect(dice.roll(color, [6])).toBe(face);
        expect(forecast.sampleRoll(color, draw)).toBe(face);
      }
      expect(forecast.getDistributionForColor(color)).toEqual(FAIR_DICE_CONFIGURATION.blueGreen);
      expect(forecast.getExpectedRollValue(color)).toBe(3.5);
      expect(forecast.getUnionProbability(color, [1, 2, 2])).toBeCloseTo(1 / 3);
    }
    expect(dice.totalRolls).toBe(24);
    expect(dice.history).toHaveLength(24);
    dice.resetHistory();
    expect(dice.totalRolls).toBe(0);
    expect(dice.history).toEqual([]);
  });
});
