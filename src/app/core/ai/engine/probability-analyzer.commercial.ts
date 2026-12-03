import { DiceConfiguration, PlayerColor, VALID_DICE_FACES, ValidDiceValue } from '../../models/game.models';
import { FAIR_DICE_PROBABILITIES as FAIR } from '../../services/dice.service.commercial';

export type FaceProbabilityMap = Readonly<Record<ValidDiceValue, number>>;

/** Commercial AI evaluates the same uniform distribution as the authoritative dice. */
export class ProbabilityAnalyzer {
  constructor(_diceConfig?: Readonly<DiceConfiguration>) {}

  getDistributionForColor(_color: PlayerColor): FaceProbabilityMap {
    return FAIR;
  }

  getFaceProbability(_color: PlayerColor, face: ValidDiceValue): number {
    return FAIR[face] ?? 0;
  }

  getUnionProbability(_color: PlayerColor, faces: Iterable<ValidDiceValue>): number {
    let seen = 0;
    let probability = 0;
    for (const face of faces) {
      if (face >= 1 && face <= 6) {
        const bit = 1 << face;
        if ((seen & bit) === 0) {
          seen |= bit;
          probability += FAIR[face];
        }
      }
    }
    return Math.min(1, Math.max(0, probability));
  }

  getExpectedRollValue(_color: PlayerColor): number {
    return 3.5;
  }

  sampleRoll(_color: PlayerColor, isolatedRng: () => number): ValidDiceValue {
    const value = isolatedRng();
    let cumulative = 0;
    for (const face of VALID_DICE_FACES) {
      cumulative += FAIR[face];
      if (value < cumulative) return face;
    }
    return 6;
  }
}
