import {
  COMMON_PATH,
  SAFE_SQUARES,
  START_OFFSETS,
  isValidDiceValue,
  isValidTokenIndex,
  isValidTokenPosition
} from '../../engine/game-engine';
import {
  PlayerColor,
  VALID_PLAYER_COLORS,
  ValidDiceValue
} from '../../models/game.models';
import { AIPlayerSnapshot, AIStateSnapshot } from '../models/ai.models';
import {
  TacticalCaptureTarget,
  TacticalMoveCandidate
} from '../models/move-evaluation.models';
import { ThreatAnalyzer } from './threat-analyzer';

const COLOR_SET = new Set<PlayerColor>(VALID_PLAYER_COLORS);

const HOME_PATHS: Record<PlayerColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
};

/**
 * Precomputed canonical logical coordinate lookup table for O(1) board analysis (`P03.3`, `P03.11`).
 * Exact match with `GameEngine.prototype.getCoordinate(color, position)`.
 */
const PRECOMPUTED_COORDS: Readonly<Record<PlayerColor, readonly (readonly [number, number])[]>> = (() => {
  const table = {} as Record<PlayerColor, readonly (readonly [number, number])[]>;
  for (const color of VALID_PLAYER_COLORS) {
    const coords: (readonly [number, number])[] = [];
    for (let pos = 0; pos <= 57; pos++) {
      if (pos >= 52) {
        const homeCoord = HOME_PATHS[color][pos - 52];
        coords.push(Object.freeze([homeCoord[0], homeCoord[1]]));
      } else {
        const trackCoord = COMMON_PATH[(START_OFFSETS[color] + pos) % 52];
        coords.push(Object.freeze([trackCoord[0], trackCoord[1]]));
      }
    }
    table[color] = Object.freeze(coords);
  }
  return Object.freeze(table);
})();

/**
 * Precomputed safe-square boolean flags per color and position (`0..57`).
 */
const PRECOMPUTED_SAFE_FLAGS: Readonly<Record<PlayerColor, readonly boolean[]>> = (() => {
  const table = {} as Record<PlayerColor, readonly boolean[]>;
  for (const color of VALID_PLAYER_COLORS) {
    const flags: boolean[] = [];
    for (let pos = 0; pos <= 57; pos++) {
      if (pos >= 52) {
        flags.push(false);
      } else {
        const [r, c] = PRECOMPUTED_COORDS[color][pos];
        flags.push(SAFE_SQUARES.has(`${r},${c}`));
      }
    }
    table[color] = Object.freeze(flags);
  }
  return Object.freeze(table);
})();

export function getCanonicalCoordinate(
  color: PlayerColor,
  position: number
): readonly [number, number] | null {
  if (!COLOR_SET.has(color) || !isValidTokenPosition(position) || position < 0) {
    return null;
  }
  return PRECOMPUTED_COORDS[color][position] ?? null;
}

export function isProtectedSafeSquare(color: PlayerColor, position: number): boolean {
  if (!COLOR_SET.has(color) || !isValidTokenPosition(position) || position < 0 || position >= 52) {
    return false;
  }
  return PRECOMPUTED_SAFE_FLAGS[color][position] === true;
}

export interface PlayerBoardSummary {
  readonly playerId: number;
  readonly color: PlayerColor;
  readonly yardCount: number;
  readonly activeCommonPathCount: number;
  readonly homeLaneCount: number;
  readonly finishedCount: number;
  readonly releasedCount: number;
  readonly totalProgressSteps: number;
  readonly normalizedProgress: number;
  readonly isLeadingOpponent: boolean;
}

/**
 * Reusable tactical board analyzer operating strictly on canonical logical coordinates (`P03.3`).
 * Invariant across all display orientations and player counts (`2..4`).
 */
export class BoardAnalyzer {
  /**
   * Enumerates authoritative legal token indices (`0..3`) for `player` with `dice`.
   * Matches `GameEngine.prototype.legalMoves` 1-for-1.
   */
  static getLegalMoves(
    snapshot: AIStateSnapshot,
    dice: number = snapshot.dice ?? Number.NaN,
    playerIndex: number = snapshot.currentPlayerIndex
  ): number[] {
    if (!isValidDiceValue(dice)) return [];
    const player = snapshot.players[playerIndex];
    if (!player || !Array.isArray(player.tokens) || player.tokens.length !== 4) {
      return [];
    }
    if (player.finished >= 4 || snapshot.ranking.includes(player.id)) {
      return [];
    }
    const legal: number[] = [];
    for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
      const pos = player.tokens[tokenIndex];
      if (!isValidTokenPosition(pos) || pos === 57) continue;
      if (pos < 0) {
        if (dice === 6) legal.push(tokenIndex);
      } else if (pos + dice <= 57) {
        legal.push(tokenIndex);
      }
    }
    return legal;
  }

  /**
   * Identifies all opponent tokens legally captured if `player` moves `tokenIndex` by `dice`.
   * Matches `GameEngine.prototype.previewCaptures` 1-for-1 while enriching with lead-opponent status.
   */
  static previewCaptures(
    snapshot: AIStateSnapshot,
    tokenIndex: number,
    dice: number = snapshot.dice ?? Number.NaN,
    playerIndex: number = snapshot.currentPlayerIndex
  ): TacticalCaptureTarget[] {
    if (!isValidTokenIndex(tokenIndex) || !isValidDiceValue(dice)) return [];
    const player = snapshot.players[playerIndex];
    if (!player) return [];
    const legal = BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
    if (!legal.includes(tokenIndex)) return [];

    const oldPos = player.tokens[tokenIndex];
    const nextPos = oldPos < 0 ? 0 : oldPos + dice;
    if (nextPos >= 52) return [];
    if (isProtectedSafeSquare(player.color, nextPos)) return [];

    const coord = getCanonicalCoordinate(player.color, nextPos);
    if (!coord) return [];
    const [row, col] = coord;

    const leadingOpponentId = BoardAnalyzer.findLeadingOpponentId(snapshot, player.id);
    const captured: TacticalCaptureTarget[] = [];

    for (const opponent of snapshot.players) {
      if (opponent.id === player.id) continue;
      for (let i = 0; i < 4; i++) {
        const oppPos = opponent.tokens[i];
        if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
        const oppCoord = getCanonicalCoordinate(opponent.color, oppPos);
        if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
          captured.push(
            Object.freeze({
              playerId: opponent.id,
              tokenIndex: i,
              color: opponent.color,
              position: oppPos,
              coordinate: Object.freeze([row, col] as const),
              isLeadingOpponent: opponent.id === leadingOpponentId,
              opponentFinishedCount: opponent.finished
            })
          );
        }
      }
    }
    return captured;
  }

  /**
   * Computes total logical progress (`0..232`) for a player across all 4 tokens (`yard = 0`, `board pos p = p + 1`, `57 = 58`).
   */
  static calculatePlayerProgress(player: AIPlayerSnapshot): number {
    let total = 0;
    for (let i = 0; i < 4; i++) {
      const pos = player.tokens[i];
      if (pos >= 0) {
        total += pos + 1;
      }
    }
    return total;
  }

  /**
   * Finds the active opponent with the highest overall match completion progress.
   */
  static findLeadingOpponentId(snapshot: AIStateSnapshot, activePlayerId: number): number | null {
    let bestId: number | null = null;
    let bestScore = -1;
    for (const p of snapshot.players) {
      if (p.id === activePlayerId || p.finished >= 4 || snapshot.ranking.includes(p.id)) {
        continue;
      }
      const progressScore = p.finished * 60 + BoardAnalyzer.calculatePlayerProgress(p);
      if (progressScore > bestScore) {
        bestScore = progressScore;
        bestId = p.id;
      }
    }
    return bestId;
  }

  /**
   * Summarizes token distribution and progress for a player (`P03.3`).
   */
  static summarizePlayer(snapshot: AIStateSnapshot, playerIndex: number): PlayerBoardSummary {
    const player = snapshot.players[playerIndex];
    const leadingOpponentId = BoardAnalyzer.findLeadingOpponentId(
      snapshot,
      snapshot.players[snapshot.currentPlayerIndex]?.id ?? -1
    );
    let yardCount = 0;
    let activeCommonPathCount = 0;
    let homeLaneCount = 0;
    let finishedCount = 0;

    for (let i = 0; i < 4; i++) {
      const pos = player.tokens[i];
      if (pos < 0) {
        yardCount++;
      } else if (pos < 52) {
        activeCommonPathCount++;
      } else if (pos < 57) {
        homeLaneCount++;
      } else {
        finishedCount++;
      }
    }

    const totalProgressSteps = BoardAnalyzer.calculatePlayerProgress(player);
    return Object.freeze({
      playerId: player.id,
      color: player.color,
      yardCount,
      activeCommonPathCount,
      homeLaneCount,
      finishedCount,
      releasedCount: activeCommonPathCount + homeLaneCount,
      totalProgressSteps,
      normalizedProgress: totalProgressSteps / (4 * 58),
      isLeadingOpponent: player.id === leadingOpponentId
    });
  }

  /**
   * Checks whether a safe square destination already holds at least one opponent token.
   */
  static isSafeSquareCoOccupiedByOpponent(
    snapshot: AIStateSnapshot,
    playerId: number,
    coord: readonly [number, number]
  ): boolean {
    const [row, col] = coord;
    if (!SAFE_SQUARES.has(`${row},${col}`)) return false;
    for (const opponent of snapshot.players) {
      if (opponent.id === playerId) continue;
      for (let i = 0; i < 4; i++) {
        const oppPos = opponent.tokens[i];
        if (oppPos < 0 || oppPos >= 52) continue;
        const oppCoord = getCanonicalCoordinate(opponent.color, oppPos);
        if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Counts friendly tokens already standing on `toPosition` (excluding the moving token itself).
   */
  static countFriendlyTokensAtPosition(
    player: AIPlayerSnapshot,
    movingTokenIndex: number,
    toPosition: number
  ): number {
    if (toPosition < 0 || toPosition >= 57) return 0;
    let count = 0;
    for (let i = 0; i < 4; i++) {
      if (i !== movingTokenIndex && player.tokens[i] === toPosition) {
        count++;
      }
    }
    return count;
  }

  /**
   * Builds a rich `TacticalMoveCandidate` for a legal token move (`P03.3`).
   */
  static analyzeCandidateMove(
    snapshot: AIStateSnapshot,
    tokenIndex: number,
    dice: ValidDiceValue,
    threatAnalyzer: ThreatAnalyzer,
    playerIndex: number = snapshot.currentPlayerIndex
  ): TacticalMoveCandidate {
    const player = snapshot.players[playerIndex];
    const fromPosition = player.tokens[tokenIndex];
    const toPosition = fromPosition < 0 ? 0 : fromPosition + dice;
    const fromCoordinate = fromPosition >= 0 ? getCanonicalCoordinate(player.color, fromPosition) : null;
    const toCoordinate = getCanonicalCoordinate(player.color, toPosition)!;

    const progressGained = fromPosition < 0 ? 1 : dice;
    const isReleaseMove = fromPosition < 0 && toPosition === 0;
    const fromSafeSquare = fromPosition >= 0 && isProtectedSafeSquare(player.color, fromPosition);
    const toSafeSquare = isProtectedSafeSquare(player.color, toPosition);
    const toOpponentOccupiedSafeSquare =
      toSafeSquare && BoardAnalyzer.isSafeSquareCoOccupiedByOpponent(snapshot, player.id, toCoordinate);
    const entersHomeLane = fromPosition < 52 && toPosition >= 52 && toPosition < 57;
    const staysInHomeLane = fromPosition >= 52 && toPosition >= 52 && toPosition < 57;
    const finishesToken = toPosition === 57;
    const isMatchWinningMove = finishesToken && player.finished === 3;

    const capturedTargets = BoardAnalyzer.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
    const captureCount = capturedTargets.length;

    const exceedsSixes =
      dice === 6 &&
      snapshot.maxConsecutiveSixes > 0 &&
      snapshot.consecutiveSixes + 1 >= snapshot.maxConsecutiveSixes;
    const grantsBonusTurn =
      !isMatchWinningMove &&
      !exceedsSixes &&
      (dice === 6 || (snapshot.extraTurnOnCapture && captureCount > 0));

    const friendlyStackCountAtDestination = BoardAnalyzer.countFriendlyTokensAtPosition(
      player,
      tokenIndex,
      toPosition
    );

    const threatBefore = threatAnalyzer.assessPositionThreat(
      snapshot,
      playerIndex,
      fromPosition
    );

    // Evaluate post-move threat on the board state AFTER any captured opponent tokens are sent back to yard (-1)
    const threatAfter = threatAnalyzer.assessPostMoveThreat(
      snapshot,
      playerIndex,
      tokenIndex,
      toPosition,
      capturedTargets
    );

    return Object.freeze({
      tokenIndex,
      playerColor: player.color,
      dice,
      fromPosition,
      toPosition,
      fromCoordinate,
      toCoordinate,
      progressGained,
      isReleaseMove,
      fromSafeSquare,
      toSafeSquare,
      toOpponentOccupiedSafeSquare,
      entersHomeLane,
      staysInHomeLane,
      finishesToken,
      isMatchWinningMove,
      capturedTargets: Object.freeze(capturedTargets),
      captureCount,
      grantsBonusTurn,
      friendlyStackCountAtDestination,
      threatBefore,
      threatAfter
    });
  }
}
