import { describe, expect, it } from 'vitest';
import { DiceConfiguration } from '../../models/game.models';
import { createAIStateSnapshot } from './ai-state-snapshot';
import { ThreatAnalyzer } from './threat-analyzer';

const CLASSIC_CONFIG: DiceConfiguration = {
  name: 'fair',
  advantage: false,
  blueGreen: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
  redYellow: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
  smartBoost: 0
};

const STRONG_ADVANTAGE_CONFIG: DiceConfiguration = {
  name: 'strong',
  advantage: true,
  blueGreen: { 1: 0.13, 2: 0.13, 3: 0.13, 4: 0.13, 5: 0.13, 6: 0.35 },
  redYellow: { 1: 0.184, 2: 0.184, 3: 0.184, 4: 0.184, 5: 0.184, 6: 0.08 },
  smartBoost: 0
};

describe('P03.5 — Probability-Aware ThreatAnalyzer (9 Mandatory Scenarios)', () => {
  it('1. Opponent cannot reach destination -> 0 risk and SAFE classification', () => {
    const analyzer = new ThreatAnalyzer(CLASSIC_CONFIG);
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [10, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [5, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: []
    });

    // Red at 10 (COMMON_PATH[10]), Green at 5 (COMMON_PATH[18] -> 8 squares AHEAD of Red, cannot reach Red 10)
    const threat = analyzer.assessPositionThreat(snapshot, 0, 10);
    expect(threat.directAvailabilityProbability).toBe(0);
    expect(threat.threatLevel).toBe('SAFE');
    expect(threat.threateningOpponents.length).toBe(0);
  });

  it('2 & 9. Opponent requires exactly one dice face in Classic mode -> exact 1/6 direct availability', () => {
    const analyzer = new ThreatAnalyzer(CLASSIC_CONFIG);
    // Red at pos 17 (COMMON_PATH[17]). Green start is offset 13, so Green at pos 1 is at COMMON_PATH[14].
    // Green needs exact face 3 (14 + 3 = 17) to capture Red at COMMON_PATH[17]!
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [17, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });

    const threat = analyzer.assessPositionThreat(snapshot, 0, 17);
    expect(threat.threateningOpponents.length).toBe(1);
    expect(threat.threateningOpponents[0].uniqueCapturingFaces).toEqual([3]);
    expect(threat.directAvailabilityProbability).toBeCloseTo(1 / 6, 6);
    expect(threat.threatLevel).toBe('LOW_RISK');
  });

  it('3. Multiple opponents threaten the same destination -> combined independent capture probability', () => {
    const analyzer = new ThreatAnalyzer(CLASSIC_CONFIG);
    // Target: Red at pos 30 (COMMON_PATH[30]).
    // Green (offset 13) at pos 14 -> COMMON_PATH[27] (needs face 3).
    // Yellow (offset 26) at pos 2 -> COMMON_PATH[28] (needs face 2).
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [30, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [14, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [2, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });

    const threat = analyzer.assessPositionThreat(snapshot, 0, 30);
    expect(threat.threateningOpponents.length).toBe(2);
    // 1 - (1 - 1/6) * (1 - 1/6) = 1 - 25/36 = 11/36 = 0.305556
    expect(threat.directAvailabilityProbability).toBeCloseTo(11 / 36, 6);
    expect(threat.threatLevel).toBe('MODERATE_RISK');
  });

  it('4. Multiple tokens of the same opponent threaten with the same dice face -> zero double-counting', () => {
    const analyzer = new ThreatAnalyzer(CLASSIC_CONFIG);
    // Green has TWO stacked tokens at pos 1 (COMMON_PATH[14]), both threatening Red at pos 17 (COMMON_PATH[17]) on a 3.
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [17, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [1, 1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });

    const threat = analyzer.assessPositionThreat(snapshot, 0, 17);
    expect(threat.threateningOpponents[0].uniqueCapturingFaces).toEqual([3]);
    // Must still be exactly 1/6, NOT 2/6!
    expect(threat.directAvailabilityProbability).toBeCloseTo(1 / 6, 6);
  });

  it('5 & 6. Protected SAFE_SQUARES and Home-Lane positions (52..57) always have zero capture risk', () => {
    const analyzer = new ThreatAnalyzer(CLASSIC_CONFIG);
    // Red at pos 8 (COMMON_PATH[8] = [2,6] safe star) and pos 53 (Red home lane).
    // Green at pos 44 (COMMON_PATH[5], 3 steps behind COMMON_PATH[8]).
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [8, 53, 57, -1], finished: 1, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [44, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });

    const safeStarThreat = analyzer.assessPositionThreat(snapshot, 0, 8);
    expect(safeStarThreat.isProtectedSquare).toBe(true);
    expect(safeStarThreat.directAvailabilityProbability).toBe(0);
    expect(safeStarThreat.threatLevel).toBe('SAFE');

    const homeLaneThreat = analyzer.assessPositionThreat(snapshot, 0, 53);
    expect(homeLaneThreat.isHomeLane).toBe(true);
    expect(homeLaneThreat.directAvailabilityProbability).toBe(0);
    expect(homeLaneThreat.threatLevel).toBe('SAFE');
  });

  it('7 & 8. Strong Advantage and Custom probability distributions accurately alter 6-roll threat risk', () => {
    const strongAnalyzer = new ThreatAnalyzer(STRONG_ADVANTAGE_CONFIG);

    // Scenario A: Red at pos 19 (COMMON_PATH[19]) is 6 steps ahead of Green (advantage color!) at pos 0 (COMMON_PATH[13]).
    // Green needs a 6 -> in Strong Advantage, P_green(6) = 0.35 (HIGH_RISK!).
    const snapshotGreenChasing = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [19, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });
    const greenThreat = strongAnalyzer.assessPositionThreat(snapshotGreenChasing, 0, 19);
    expect(greenThreat.directAvailabilityProbability).toBeCloseTo(0.35, 6);
    expect(greenThreat.threatLevel).toBe('HIGH_RISK');

    // Scenario B: Blue at pos 19 (COMMON_PATH[(39+19)%52 = 6]) is 6 steps ahead of Red (non-advantage!) at pos 0 (COMMON_PATH[0]).
    // Red needs a 6 -> in Strong Advantage, P_red(6) = 0.08 (LOW_RISK!).
    const snapshotRedChasing = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Blue', color: 'blue', type: 'computer', tokens: [19, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Red', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 2,
      consecutiveSixes: 0,
      ranking: []
    });
    const redThreat = strongAnalyzer.assessPositionThreat(snapshotRedChasing, 0, 19);
    expect(redThreat.directAvailabilityProbability).toBeCloseTo(0.08, 6);
    expect(redThreat.threatLevel).toBe('LOW_RISK');

    // Custom configuration (Blue/Green 6 = 60%, Red/Yellow 6 = 5%)
    const customConfig: DiceConfiguration = {
      name: 'custom',
      advantage: true,
      blueGreen: { 1: 0.08, 2: 0.08, 3: 0.08, 4: 0.08, 5: 0.08, 6: 0.60 },
      redYellow: { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 },
      smartBoost: 0
    };
    const customAnalyzer = new ThreatAnalyzer(customConfig);
    expect(
      customAnalyzer.assessPositionThreat(snapshotGreenChasing, 0, 19).directAvailabilityProbability
    ).toBeCloseTo(0.60, 6);
    expect(
      customAnalyzer.assessPositionThreat(snapshotRedChasing, 0, 19).directAvailabilityProbability
    ).toBeCloseTo(0.05, 6);
  });
});
