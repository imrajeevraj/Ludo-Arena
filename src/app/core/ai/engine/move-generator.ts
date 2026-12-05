import { isValidDiceValue } from '../../engine/game-engine';
import { ValidDiceValue } from '../../models/game.models';
import { AIStateSnapshot } from '../models/ai.models';
import { TacticalMoveCandidate } from '../models/move-evaluation.models';
import { BoardAnalyzer } from './board-analyzer';
import { ThreatAnalyzer } from './threat-analyzer';

/**
 * Generates enriched `TacticalMoveCandidate` objects for every authoritative legal move
 * available to `playerIndex` with `dice` (`P03.1`, `P03.3`).
 */
export class MoveGenerator {
  static generateCandidates(
    snapshot: AIStateSnapshot,
    dice: ValidDiceValue,
    threatAnalyzer: ThreatAnalyzer,
    playerIndex: number = snapshot.currentPlayerIndex,
    precomputedLegalMoves?: readonly number[]
  ): TacticalMoveCandidate[] {
    if (!isValidDiceValue(dice)) return [];
    const legalMoves =
      precomputedLegalMoves ?? BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
    if (legalMoves.length === 0) return [];

    const candidates: TacticalMoveCandidate[] = [];
    for (const tokenIndex of legalMoves) {
      candidates.push(
        BoardAnalyzer.analyzeCandidateMove(
          snapshot,
          tokenIndex,
          dice,
          threatAnalyzer,
          playerIndex
        )
      );
    }
    return candidates;
  }
}
