import { describe, expect, it } from 'vitest';
import { GameEngine, SAFE_SQUARES } from '../../engine/game-engine';
import { VALID_PLAYER_COLORS } from '../../models/game.models';
import { createAIStateSnapshot } from './ai-state-snapshot';
import {
  BoardAnalyzer,
  getCanonicalCoordinate,
  isProtectedSafeSquare
} from './board-analyzer';
import { ThreatAnalyzer } from './threat-analyzer';

describe('P03.3 — Tactical BoardAnalyzer & Canonical Geometry Parity', () => {
  it('matches GameEngine.getCoordinate and SAFE_SQUARES across all 4 colors and positions 0..57', () => {
    const engine = new GameEngine();
    for (const color of VALID_PLAYER_COLORS) {
      expect(getCanonicalCoordinate(color, -1)).toBeNull();
      expect(getCanonicalCoordinate(color, 58)).toBeNull();
      expect(isProtectedSafeSquare(color, -1)).toBe(false);
      expect(isProtectedSafeSquare(color, 52)).toBe(false);

      for (let pos = 0; pos <= 57; pos++) {
        const expected = engine.getCoordinate(color, pos);
        const actual = getCanonicalCoordinate(color, pos);
        expect(actual).toEqual(expected);

        const [r, c] = expected!;
        const expectedSafe = pos < 52 && SAFE_SQUARES.has(`${r},${c}`);
        expect(isProtectedSafeSquare(color, pos)).toBe(expectedSafe);
      }
    }
  });

  it('correctly identifies yard, released, home-lane, finished, and stacked tokens plus capture eligibility', () => {
    // Red start = offset 0, Green start = offset 13.
    // Red at pos 15 is at COMMON_PATH[15]. Green at pos 2 is at COMMON_PATH[(13 + 2) % 52] = COMMON_PATH[15]!
    // Note: COMMON_PATH[15] = [3,8] which is NOT a safe square.
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [-1, 11, 53, 57], finished: 1, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [2, 2, -1, 57], finished: 1, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 4,
      consecutiveSixes: 0,
      ranking: []
    });

    const summaryRed = BoardAnalyzer.summarizePlayer(snapshot, 0);
    expect(summaryRed.yardCount).toBe(1);
    expect(summaryRed.activeCommonPathCount).toBe(1);
    expect(summaryRed.homeLaneCount).toBe(1);
    expect(summaryRed.finishedCount).toBe(1);
    expect(summaryRed.releasedCount).toBe(2);

    const legal = BoardAnalyzer.getLegalMoves(snapshot, 4, 0);
    // Token 0 (-1) needs 6; Token 1 (11 -> 15) legal; Token 2 (53 -> 57) legal; Token 3 (57) finished
    expect(legal).toEqual([1, 2]);

    // Token 1 (11 + 4 = 15) lands on Green's two stacked tokens at Green pos 2 (COMMON_PATH[15])
    const captures = BoardAnalyzer.previewCaptures(snapshot, 1, 4, 0);
    expect(captures.length).toBe(2);
    expect(captures[0].playerId).toBe(2);
    expect(captures[1].playerId).toBe(2);

    const threatAnalyzer = new ThreatAnalyzer();
    const candCapture = BoardAnalyzer.analyzeCandidateMove(snapshot, 1, 4, threatAnalyzer, 0);
    expect(candCapture.captureCount).toBe(2);
    expect(candCapture.grantsBonusTurn).toBe(true);
    expect(candCapture.finishesToken).toBe(false);

    const candFinish = BoardAnalyzer.analyzeCandidateMove(snapshot, 2, 4, threatAnalyzer, 0);
    expect(candFinish.finishesToken).toBe(true);
    expect(candFinish.isMatchWinningMove).toBe(false);
  });

  it('never classifies opponents on SAFE_SQUARES or in HOME_PATHS as capturable', () => {
    // Red at pos 5 with dice 3 lands on pos 8 -> COMMON_PATH[8] = [2,6] (safe star square).
    // Green at pos 47 is at COMMON_PATH[(13 + 47) % 52] = COMMON_PATH[8] = [2,6].
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [5, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [47, 53, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: []
    });

    expect(BoardAnalyzer.previewCaptures(snapshot, 0, 3, 0)).toEqual([]);
    const cand = BoardAnalyzer.analyzeCandidateMove(snapshot, 0, 3, new ThreatAnalyzer(), 0);
    expect(cand.toSafeSquare).toBe(true);
    expect(cand.toOpponentOccupiedSafeSquare).toBe(true);
    expect(cand.captureCount).toBe(0);
  });
});
