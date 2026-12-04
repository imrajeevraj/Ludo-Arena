import { boardRoute } from '../../engine/board-routes';
import { VALID_DICE_FACES, ValidDiceValue } from '../../models/game.models';
import {
  BoardAnalyzer,
  getCanonicalCoordinate,
  isProtectedSafeSquare
} from '../engine/board-analyzer';
import { ProbabilityAnalyzer } from '../engine/probability-analyzer';
import { ThreatAnalyzer } from '../engine/threat-analyzer';
import { SimulatedOpponentPolicy } from '../models/ai-configuration.models';
import { AIPlayerSnapshot, AIStateSnapshot } from '../models/ai.models';
import { SimulationEngine } from './simulation-engine';

/**
 * Fast, zero-allocation static board-state evaluation and rollout policies for Expectimax
 * and Monte Carlo lookahead search (`P03.7`, `P03.11`).
 */
export class RolloutPolicy {
  /**
   * High-speed static positional utility $V(s, \text{rootPlayerId})$ using O(1) global track
   * distance checks rather than per-leaf object allocation (`P03.7`, `P03.11`).
   */
  static evaluateBoardState(
    snapshot: AIStateSnapshot,
    rootPlayerId: number,
    _threatAnalyzer?: ThreatAnalyzer
  ): number {
    if (snapshot.phase === 'GAME_OVER') {
      const winnerId = snapshot.ranking[0];
      if (winnerId === rootPlayerId) {
        return 6000;
      }
      const rankIdx = snapshot.ranking.indexOf(rootPlayerId);
      return rankIdx >= 0 ? -1500 * rankIdx : -3500;
    }

    let rootValue = 0;
    let maxOpponentValue = -Infinity;
    let sumOpponentValue = 0;
    let opponentCount = 0;

    for (let idx = 0; idx < snapshot.players.length; idx++) {
      const p = snapshot.players[idx];
      if (p.status === 'forfeited') continue;
      const val = RolloutPolicy.evaluateSinglePlayerFast(snapshot, idx, p);
      if (p.id === rootPlayerId) {
        rootValue = val;
      } else if (p.finished < 4 && !snapshot.ranking.includes(p.id)) {
        if (val > maxOpponentValue) {
          maxOpponentValue = val;
        }
        sumOpponentValue += val;
        opponentCount++;
      }
    }

    const oppReference =
      opponentCount > 0
        ? 0.75 * maxOpponentValue + 0.25 * (sumOpponentValue / opponentCount)
        : 0;

    const activePlayer = snapshot.players[snapshot.currentPlayerIndex];
    const activeTurnBonus =
      activePlayer && activePlayer.id === rootPlayerId ? 55 : 0;

    return rootValue - oppReference * 0.88 + activeTurnBonus;
  }

  /**
   * Zero-allocation O(1) positional evaluator for a single player.
   */
  static evaluateSinglePlayerFast(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    player: AIPlayerSnapshot
  ): number {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    if (player.finished === 4) {
      return 3500;
    }
    let score = player.finished * 265;
    if (player.finished === 3) {
      score += 115;
    }

    const playerOffset = route.startOffsets[player.color];
    let activeCommonCount = 0;
    let homeLaneCount = 0;

    for (let t = 0; t < 4; t++) {
      const pos = player.tokens[t];
      if (pos < 0 || pos === route.finish) {
        continue;
      }
      if (pos >= route.homeStart) {
        homeLaneCount++;
        const distFromHome = route.finish - pos;
        const stagingFlexibility = distFromHome >= 2 && distFromHome <= 5 ? 12 : 4;
        score += 178 + (pos - route.homeStart) * 4.5 + stagingFlexibility;
        continue;
      }

      activeCommonCount++;
      const progressRatio = pos / route.homeStart;
      const progressScore = pos * 2.25 + progressRatio * progressRatio * 42;
      const isSafe = isProtectedSafeSquare(player.color, pos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);

      if (isSafe) {
        score += 68 + progressScore + 20;
        continue;
      }

      // Fast O(1) incoming threat check along the 52-square circular track
      const globalSquare = (playerOffset + pos) % route.sharedTrackLength;
      let threateningFacesCount = 0;

      for (let oppIdx = 0; oppIdx < snapshot.players.length; oppIdx++) {
        if (oppIdx === playerIndex) continue;
        const opp = snapshot.players[oppIdx];
        if (opp.status === 'forfeited' || opp.finished >= 4) continue;
        const oppOffset = route.startOffsets[opp.color];
        for (let ot = 0; ot < 4; ot++) {
          const oppPos = opp.tokens[ot];
          if (oppPos < 0 || oppPos >= route.homeStart) continue;
          const oppGlobal = (oppOffset + oppPos) % route.sharedTrackLength;
          const dist = (globalSquare - oppGlobal + route.sharedTrackLength) % route.sharedTrackLength;
          if (dist >= 1 && dist <= 6 && oppPos + dist < route.homeStart) {
            threateningFacesCount++;
          }
        }
      }

      const riskProb = threateningFacesCount > 0 ? Math.min(0.85, threateningFacesCount * (1 / 6)) : 0;
      const riskPenalty = riskProb * (44 + (pos + 1) * 2.35);
      score += 68 + progressScore - riskPenalty;
    }

    // Deploying all tokens out of the yard prevents late-game NO_LEGAL_MOVES turn forfeitures
    const totalDeployedOrFinished = activeCommonCount + homeLaneCount + player.finished;
    score += totalDeployedOrFinished * 24;
    if (activeCommonCount >= 1 && homeLaneCount >= 1) {
      // Keeping at least 1 outer-track runner while others are in 52..56 absorbs big rolls (4..6)
      score += 22;
    }

    return score;
  }

  static selectPolicyMove(
    snapshot: AIStateSnapshot,
    dice: ValidDiceValue,
    policy: SimulatedOpponentPolicy,
    threatAnalyzer: ThreatAnalyzer,
    _probabilityAnalyzer: ProbabilityAnalyzer,
    isolatedRng: () => number
  ): number {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const playerIndex = snapshot.currentPlayerIndex;
    const legalMoves = SimulationEngine.legalMoves(snapshot, dice, playerIndex);
    if (legalMoves.length === 0) return -1;
    if (legalMoves.length === 1) return legalMoves[0];

    if (policy === 'random') {
      const idx = Math.floor(isolatedRng() * legalMoves.length);
      return legalMoves[Math.min(legalMoves.length - 1, Math.max(0, idx))];
    }

    const player = snapshot.players[playerIndex];

    if (policy === 'legacy_heuristic') {
      let bestMove = legalMoves[0];
      let bestScore = -Infinity;
      for (const tokenIndex of legalMoves) {
        const pos = player.tokens[tokenIndex];
        const next = pos < 0 ? 0 : pos + dice;
        let score = next + (next === route.finish ? 100 : 0);
        const captures = SimulationEngine.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
        if (captures.length > 0) {
          score += captures.length * 60;
        }
        if (score > bestScore) {
          bestScore = score;
          bestMove = tokenIndex;
        }
      }
      return bestMove;
    }

    let bestMove = legalMoves[0];
    let bestScore = -Infinity;
    const activeBoardCount = player.tokens.filter(p => p >= 0 && p < route.finish).length;

    for (const tokenIndex of legalMoves) {
      const pos = player.tokens[tokenIndex];
      const next = pos < 0 ? 0 : pos + dice;
      let score = 0;

      if (next === route.finish) {
        score += player.finished === 3 ? 3000 : 165;
      }
      const captures = SimulationEngine.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
      if (captures.length > 0) {
        for (const c of captures) {
          score += 95 + (c.position + 1) * 1.6;
        }
      }
      if (pos < 0 && next === 0) {
        score += activeBoardCount === 0 ? 115 : activeBoardCount === 1 ? 88 : 55;
      } else if (pos < route.homeStart && next >= route.homeStart && next < route.finish) {
        score += 85 + pos * 1.2;
      } else if (pos >= route.homeStart && next < route.finish) {
        score += 4;
      } else {
        score += dice * 2.8 + (next / route.homeStart) * 32;
        if (isProtectedSafeSquare(player.color, next, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion)) {
          const coord = getCanonicalCoordinate(player.color, next, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
          const coOccupied =
            coord !== null &&
            BoardAnalyzer.isSafeSquareCoOccupiedByOpponent(snapshot, player.id, coord);
          score += coOccupied ? 2 : 28;
        }
      }

      if (policy === 'threat_aware') {
        if (pos >= 0 && pos < route.homeStart && !isProtectedSafeSquare(player.color, pos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion)) {
          const beforeRisk = RolloutPolicy.estimateFastTrackRisk(snapshot, playerIndex, player.color, pos);
          score += beforeRisk * (45 + pos * 1.8);
        }
        if (next >= 0 && next < route.homeStart && !isProtectedSafeSquare(player.color, next, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion)) {
          const afterRisk = RolloutPolicy.estimateFastTrackRisk(snapshot, playerIndex, player.color, next);
          score -= afterRisk * (48 + next * 1.9);
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestMove = tokenIndex;
      }
    }

    return bestMove;
  }

  static estimateFastTrackRisk(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    color: AIPlayerSnapshot['color'],
    pos: number
  ): number {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const globalSquare = (route.startOffsets[color] + pos) % route.sharedTrackLength;
    let count = 0;
    for (let oppIdx = 0; oppIdx < snapshot.players.length; oppIdx++) {
      if (oppIdx === playerIndex) continue;
      const opp = snapshot.players[oppIdx];
      if (opp.status === 'forfeited' || opp.finished >= 4) continue;
      const oppOffset = route.startOffsets[opp.color];
      for (let ot = 0; ot < 4; ot++) {
        const oppPos = opp.tokens[ot];
        if (oppPos < 0 || oppPos >= route.homeStart) continue;
        const dist = (globalSquare - ((oppOffset + oppPos) % route.sharedTrackLength) + route.sharedTrackLength) % route.sharedTrackLength;
        if (dist >= 1 && dist <= 6 && oppPos + dist < route.homeStart) {
          count++;
        }
      }
    }
    return count > 0 ? Math.min(0.85, count * (1 / 6)) : 0;
  }

  static computeNextTurnOpportunityValue(
    snapshot: AIStateSnapshot,
    rootPlayerIndex: number,
    probabilityAnalyzer: ProbabilityAnalyzer
  ): number {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const player = snapshot.players[rootPlayerIndex];
    if (!player || player.status === 'forfeited' || player.finished >= 4) return 0;

    let expectedOpportunity = 0;
    for (const face of VALID_DICE_FACES) {
      const pFace = probabilityAnalyzer.getFaceProbability(player.color, face);
      let bestFaceGain = 0;
      for (let t = 0; t < 4; t++) {
        const fromPos = player.tokens[t];
        if (fromPos === route.finish) continue;
        if (fromPos < 0 && face !== 6) continue;
        const toPos = fromPos < 0 ? 0 : fromPos + face;
        if (toPos > route.finish) continue;

        let gain = 0;
        if (toPos === route.finish) {
          gain = player.finished === 3 ? 240 : 65;
        } else if (fromPos < route.homeStart && toPos >= route.homeStart) {
          gain = 42;
        } else if (fromPos < 0 && toPos === 0) {
          gain = 32;
        }
        if (gain > bestFaceGain) {
          bestFaceGain = gain;
        }
      }
      expectedOpportunity += pFace * bestFaceGain;
    }

    return expectedOpportunity;
  }
}
