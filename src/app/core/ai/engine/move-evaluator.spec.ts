import { describe, expect, it } from 'vitest';
import { createAIStateSnapshot } from './ai-state-snapshot';
import { MoveEvaluator } from './move-evaluator';
import { MoveGenerator } from './move-generator';
import { ThreatAnalyzer } from './threat-analyzer';

describe('P03.4 — Multi-Factor MoveEvaluator & Context-Sensitive Scoring', () => {
  const evaluator = new MoveEvaluator();
  const threatAnalyzer = new ThreatAnalyzer();

  it('prioritizes match-winning final-token completion above all other moves', () => {
    // Red has 3 finished tokens and Token 0 at 54. Roll = 3 finishes Token 0 and wins the match!
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [54, 57, 57, 57], finished: 3, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [10, 20, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: []
    });

    const candidates = MoveGenerator.generateCandidates(snapshot, 3, threatAnalyzer);
    const breakdowns = evaluator.evaluateCandidates(
      snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer
    );
    expect(breakdowns.length).toBe(1);
    expect(breakdowns[0].components.matchWinBonus).toBeGreaterThanOrEqual(5000);
    expect(breakdowns[0].components.finishBonus).toBeGreaterThan(0);
  });

  it('scores double-stack capture and high-progress capture higher than low-progress capture', () => {
    // Red Token 0 at pos 1 can capture Green at Red pos 4 (Green pos 43 -> 44Steps progress!)
    // Red Token 1 at pos 11 can capture Yellow at Red pos 14 (Yellow pos 40 -> 41 steps, wait: let's set Yellow at pos 1)
    // Yellow start = 26. Yellow at pos 1 is at COMMON_PATH[27] = Red pos 27.
    // Let Red Token 0 be at 24 -> 27 (captures Yellow at Yellow pos 1, low progress).
    // Let Red Token 1 be at 7 -> 10 (captures Green at Green pos 49 -> COMMON_PATH[(13+49)%52] = COMMON_PATH[10], 50 steps progress!).
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [24, 7, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [49, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: []
    });

    const candidates = MoveGenerator.generateCandidates(snapshot, 3, threatAnalyzer);
    const breakdowns = evaluator.evaluateCandidates(
      snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer
    );
    const move0 = breakdowns.find(b => b.tokenIndex === 0)!; // Captures Yellow at pos 1
    const move1 = breakdowns.find(b => b.tokenIndex === 1)!; // Captures Green at pos 49 (leading opponent near home!)
    expect(move1.components.captureBonus).toBeGreaterThan(move0.components.captureBonus);
    expect(move1.totalScore).toBeGreaterThan(move0.totalScore);
  });

  it('prioritizes releasing a second token on a 6 over creeping an existing safe or early token', () => {
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [0, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 6,
      consecutiveSixes: 0,
      ranking: []
    });

    const candidates = MoveGenerator.generateCandidates(snapshot, 6, threatAnalyzer);
    const breakdowns = evaluator.evaluateCandidates(
      snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer
    );
    const advanceToken0 = breakdowns.find(b => b.tokenIndex === 0)!;
    const releaseToken1 = breakdowns.find(b => b.tokenIndex === 1)!;

    expect(releaseToken1.components.releaseBonus).toBeGreaterThan(50);
    expect(releaseToken1.totalScore).toBeGreaterThan(advanceToken0.totalScore);
  });

  it('rewards escaping immediate danger and entering the invincible home lane', () => {
    // Red Token 0 at pos 49 ( threatened by Blue at Blue pos 7 -> COMMON_PATH[(39+7)%52] = COMMON_PATH[46], 3 behind Red 49!)
    // With dice = 3, Red Token 0 moves 49 -> 52 (escapes Blue threat AND enters invincible home lane!)
    // Red Token 1 at pos 0 (safe start square) moves 0 -> 3.
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [49, 0, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Blue', color: 'blue', type: 'human', tokens: [7, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: []
    });

    const candidates = MoveGenerator.generateCandidates(snapshot, 3, threatAnalyzer);
    const breakdowns = evaluator.evaluateCandidates(
      snapshot,
      candidates,
      threatAnalyzer.probabilityAnalyzer
    );
    const escapeIntoHome = breakdowns.find(b => b.tokenIndex === 0)!;
    const leaveStart = breakdowns.find(b => b.tokenIndex === 1)!;

    expect(escapeIntoHome.components.threatEscapeBonus).toBeGreaterThan(0);
    expect(escapeIntoHome.components.homeLaneEntryBonus).toBeGreaterThan(0);
    expect(escapeIntoHome.totalScore).toBeGreaterThan(leaveStart.totalScore);
  });
});

