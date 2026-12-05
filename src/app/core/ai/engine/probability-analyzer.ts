import {
  DiceConfiguration,
  PlayerColor,
  VALID_DICE_FACES,
  ValidDiceValue
} from '../../models/game.models';

export type FaceProbabilityMap = Readonly<Record<ValidDiceValue, number>>;

const FAIR_DISTRIBUTION: FaceProbabilityMap = Object.freeze({
  1: 1 / 6,
  2: 1 / 6,
  3: 1 / 6,
  4: 1 / 6,
  5: 1 / 6,
  6: 1 / 6
});

/**
 * Disclosed probability analyzer for Ludo Arena dice distributions (`P03.5`).
 *
 * Strictly honors:
 * - Classic / non-advantage mode (`!config.advantage || config.name === 'fair'`): exact `1/6` per face.
 * - Disclosed Advantage modes (`mild`, `strong`, `custom`): normalized `blueGreen` vs `redYellow` distributions.
 * - Never peeks at or consumes live random numbers.
 */
export class ProbabilityAnalyzer {
  private readonly blueGreenDist: FaceProbabilityMap;
  private readonly redYellowDist: FaceProbabilityMap;
  private readonly isAdvantageActive: boolean;

  constructor(readonly diceConfig?: Readonly<DiceConfiguration>) {
    if (!diceConfig || !diceConfig.advantage || diceConfig.name === 'fair') {
      this.isAdvantageActive = false;
      this.blueGreenDist = FAIR_DISTRIBUTION;
      this.redYellowDist = FAIR_DISTRIBUTION;
      return;
    }

    this.isAdvantageActive = true;
    this.blueGreenDist = ProbabilityAnalyzer.normalizeFaceMap(diceConfig.blueGreen);
    this.redYellowDist = ProbabilityAnalyzer.normalizeFaceMap(diceConfig.redYellow);
  }

  /**
   * Normalizes a raw face weight record into a valid probability distribution over `{1..6}` summing to `1.0`.
   * Falls back safely to `FAIR_DISTRIBUTION` if the input map is malformed.
   */
  static normalizeFaceMap(raw?: Record<number, number> | null): FaceProbabilityMap {
    if (!raw || typeof raw !== 'object') {
      return FAIR_DISTRIBUTION;
    }
    let sum = 0;
    const weights: number[] = [];
    for (const face of VALID_DICE_FACES) {
      const w = raw[face];
      if (typeof w !== 'number' || !Number.isFinite(w) || w <= 0) {
        return FAIR_DISTRIBUTION;
      }
      weights.push(w);
      sum += w;
    }
    if (!Number.isFinite(sum) || sum <= 0) {
      return FAIR_DISTRIBUTION;
    }
    return Object.freeze({
      1: weights[0] / sum,
      2: weights[1] / sum,
      3: weights[2] / sum,
      4: weights[3] / sum,
      5: weights[4] / sum,
      6: weights[5] / sum
    });
  }

  /**
   * Returns the active face probability distribution `{ 1..6 }` for `color`.
   */
  getDistributionForColor(color: PlayerColor): FaceProbabilityMap {
    if (!this.isAdvantageActive) {
      return FAIR_DISTRIBUTION;
    }
    if (color === 'blue' || color === 'green') return this.blueGreenDist;
    if (color === 'red' || color === 'yellow') return this.redYellowDist;
    return FAIR_DISTRIBUTION;
  }

  /**
   * Returns $P(\text{dice} = d)$ for `color`.
   */
  getFaceProbability(color: PlayerColor, face: ValidDiceValue): number {
    return this.getDistributionForColor(color)[face] ?? 0;
  }

  /**
   * Calculates the probability of rolling any face in a deduplicated set of unique faces $F \subseteq \{1..6\}$.
   * Guarantees zero double-counting when multiple tokens of the same player can act on the same face (`P03.5`).
   */
  getUnionProbability(color: PlayerColor, uniqueFaces: Iterable<ValidDiceValue>): number {
    const dist = this.getDistributionForColor(color);
    let seenMask = 0;
    let totalProb = 0;
    for (const face of uniqueFaces) {
      if (face >= 1 && face <= 6) {
        const bit = 1 << face;
        if ((seenMask & bit) === 0) {
          seenMask |= bit;
          totalProb += dist[face];
        }
      }
    }
    return Math.min(1, Math.max(0, totalProb));
  }

  /**
   * Expected single-roll movement distance $\sum_{d=1}^6 d \cdot P(d)$ for `color`.
   */
  getExpectedRollValue(color: PlayerColor): number {
    const dist = this.getDistributionForColor(color);
    return (
      1 * dist[1] +
      2 * dist[2] +
      3 * dist[3] +
      4 * dist[4] +
      5 * dist[5] +
      6 * dist[6]
    );
  }

  /**
   * Samples a random dice face `1..6` for `color` using an isolated simulation PRNG (`() => number`).
   */
  sampleRoll(color: PlayerColor, isolatedRng: () => number): ValidDiceValue {
    const dist = this.getDistributionForColor(color);
    const u = isolatedRng();
    let cumulative = 0;
    for (const face of VALID_DICE_FACES) {
      cumulative += dist[face];
      if (u < cumulative) {
        return face;
      }
    }
    return 6;
  }
}
