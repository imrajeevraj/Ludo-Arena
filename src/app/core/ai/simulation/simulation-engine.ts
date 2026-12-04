import { boardRoute, earnsBonusRoll, LEGACY_RULESET } from '../../engine/board-routes';
import {
  isValidDiceValue,
  isValidTokenIndex,
  isValidTokenPosition
} from '../../engine/game-engine';
import {
  BoardAnalyzer,
  getCanonicalCoordinate
} from '../engine/board-analyzer';
import { cloneAIStateSnapshot } from '../engine/ai-state-snapshot';
import { AIPlayerSnapshot, AIStateSnapshot } from '../models/ai.models';

export type SimulationRollEvaluationOutcome =
  | 'CONSECUTIVE_SIXES_FORFEIT'
  | 'NO_LEGAL_MOVES'
  | 'SELECTING_TOKEN';

export interface SimulationMoveResult {
  readonly state: AIStateSnapshot;
  readonly captures: number;
  readonly finished: boolean;
}

export interface SimulationRollEvaluationResult {
  readonly state: AIStateSnapshot;
  readonly outcome: SimulationRollEvaluationOutcome;
}

export class SimulationEngine {
  static legalMoves(
    snapshot: AIStateSnapshot,
    dice: number = snapshot.dice ?? Number.NaN,
    playerIndex: number = snapshot.currentPlayerIndex
  ): number[] {
    return BoardAnalyzer.getLegalMoves(snapshot, dice, playerIndex);
  }

  static previewCaptures(
    snapshot: AIStateSnapshot,
    tokenIndex: number,
    dice: number = snapshot.dice ?? Number.NaN,
    playerIndex: number = snapshot.currentPlayerIndex
  ) {
    return BoardAnalyzer.previewCaptures(snapshot, tokenIndex, dice, playerIndex);
  }

  static wouldExceedConsecutiveSixes(snapshot: AIStateSnapshot, dice: number): boolean {
    if (!isValidDiceValue(dice)) return false;
    return (
      dice === 6 &&
      snapshot.maxConsecutiveSixes > 0 &&
      snapshot.consecutiveSixes >= snapshot.maxConsecutiveSixes - 1
    );
  }

  static evaluateRoll(
    snapshot: AIStateSnapshot,
    dice: number
  ): SimulationRollEvaluationResult {
    if (snapshot.phase !== 'WAITING_FOR_ROLL' && snapshot.phase !== 'ROLLING') {
      throw new Error(`Cannot evaluate roll in phase ${snapshot.phase}`);
    }
    if (!isValidDiceValue(dice)) {
      throw new RangeError('Dice roll must be an integer between 1 and 6');
    }

    const player = snapshot.players[snapshot.currentPlayerIndex];
    if (!player || player.status === 'forfeited' || player.finished >= 4 || snapshot.ranking.includes(player.id)) {
      return {
        state: SimulationEngine.nextTurn(snapshot),
        outcome: 'NO_LEGAL_MOVES'
      };
    }

    const withDice = cloneAIStateSnapshot(snapshot, { dice });

    if (SimulationEngine.wouldExceedConsecutiveSixes(withDice, dice)) {
      const resolving = cloneAIStateSnapshot(withDice, { phase: 'RESOLVING_TURN' });
      return {
        state: SimulationEngine.resolveTurn(resolving, dice, 0, false, false),
        outcome: 'CONSECUTIVE_SIXES_FORFEIT'
      };
    }

    const moves = SimulationEngine.legalMoves(withDice, dice);
    if (moves.length === 0) {
      const resolving = cloneAIStateSnapshot(withDice, { phase: 'RESOLVING_TURN' });
      return {
        state: SimulationEngine.resolveTurn(resolving, dice, 0, false, false),
        outcome: 'NO_LEGAL_MOVES'
      };
    }

    return {
      state: cloneAIStateSnapshot(withDice, { phase: 'SELECTING_TOKEN' }),
      outcome: 'SELECTING_TOKEN'
    };
  }

  static applyMoveOnly(
    snapshot: AIStateSnapshot,
    tokenIndex: number,
    dice: number = snapshot.dice as number
  ): SimulationMoveResult {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    if (snapshot.phase !== 'SELECTING_TOKEN') {
      throw new Error('A token cannot be moved now');
    }
    if (!isValidDiceValue(snapshot.dice)) {
      throw new RangeError('No valid authoritative dice roll is active');
    }
    if (!isValidDiceValue(dice) || dice !== snapshot.dice) {
      throw new RangeError('Requested move dice does not match the authoritative dice roll');
    }
    if (!isValidTokenIndex(tokenIndex)) {
      throw new RangeError('Token index must be an integer between 0 and 3');
    }

    const playerIndex = snapshot.currentPlayerIndex;
    const player = snapshot.players[playerIndex];
    if (!player || player.status === 'forfeited' || player.finished >= 4 || snapshot.ranking.includes(player.id)) {
      throw new Error('Current player is not eligible to move');
    }
    if (!SimulationEngine.legalMoves(snapshot, dice, playerIndex).includes(tokenIndex)) {
      throw new Error('Illegal move');
    }

    const oldPos = player.tokens[tokenIndex];
    const nextPos = oldPos < 0 ? 0 : oldPos + dice;
    const destCoord = getCanonicalCoordinate(player.color, nextPos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion)!;
    const [row, col] = destCoord;
    const canCaptureAtDest = nextPos < route.homeStart && !route.safeCoordSet.has(`${row},${col}`);
    let captures = 0;

    const nextPlayers: AIPlayerSnapshot[] = snapshot.players.map((p, idx) => {
      if (idx === playerIndex || p.status === 'forfeited' || !canCaptureAtDest) {
        return p;
      }
      let opponentHit = false;
      const oppTokens: [number, number, number, number] = [
        p.tokens[0],
        p.tokens[1],
        p.tokens[2],
        p.tokens[3]
      ];
      for (let i = 0; i < 4; i++) {
        const oppPos = oppTokens[i];
        if (!isValidTokenPosition(oppPos, route.finish) || oppPos < 0 || oppPos >= route.homeStart) continue;
        const oppCoord = getCanonicalCoordinate(p.color, oppPos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
        if (oppCoord && oppCoord[0] === row && oppCoord[1] === col) {
          oppTokens[i] = -1;
          captures++;
          opponentHit = true;
        }
      }
      return opponentHit ? { ...p, tokens: oppTokens } : p;
    });

    const movedTokens: [number, number, number, number] = [
      player.tokens[0],
      player.tokens[1],
      player.tokens[2],
      player.tokens[3]
    ];
    movedTokens[tokenIndex] = nextPos;
    const newFinished = movedTokens.filter(pos => pos === route.finish).length;

    nextPlayers[playerIndex] = {
      ...player,
      tokens: movedTokens,
      finished: newFinished,
      captured: player.captured + captures,
      ...(player.status !== undefined || newFinished === 4
        ? { status: newFinished === 4 ? 'finished' : player.status }
        : {})
    };

    const nextRanking =
      newFinished === 4 && !snapshot.ranking.includes(player.id)
        ? [...snapshot.ranking, player.id]
        : snapshot.ranking;

    return {
      state: cloneAIStateSnapshot(snapshot, {
        players: nextPlayers,
        ranking: nextRanking,
        phase: 'RESOLVING_TURN'
      }),
      captures,
      finished: nextPos === route.finish
    };
  }

  static resolveTurn(
    snapshot: AIStateSnapshot,
    dice: number,
    captures: number,
    reachedHome = false,
    moveCommitted = true
  ): AIStateSnapshot {
    if (snapshot.phase === 'GAME_OVER') {
      return cloneAIStateSnapshot(snapshot, { dice: null });
    }
    if (!isValidDiceValue(dice)) {
      throw new RangeError('Cannot resolve turn with an invalid dice value');
    }
    if (!Number.isInteger(captures) || captures < 0) {
      throw new RangeError('Captures count must be a non-negative integer');
    }

    const activePlayer = snapshot.players[snapshot.currentPlayerIndex];
    if (
      SimulationEngine.isMatchComplete(snapshot) ||
      !activePlayer ||
      activePlayer.status === 'forfeited' ||
      activePlayer.finished >= 4 ||
      snapshot.ranking.includes(activePlayer.id)
    ) {
      return SimulationEngine.nextTurn(cloneAIStateSnapshot(snapshot, { consecutiveSixes: 0 }));
    }

    if (!moveCommitted) {
      return SimulationEngine.nextTurn(cloneAIStateSnapshot(snapshot, { consecutiveSixes: 0 }));
    }

    const nextConsecutiveSixes =
      dice === 6 ? Math.min(Number.MAX_SAFE_INTEGER, snapshot.consecutiveSixes + 1) : 0;

    if (snapshot.maxConsecutiveSixes > 0 && nextConsecutiveSixes >= snapshot.maxConsecutiveSixes) {
      return SimulationEngine.nextTurn(cloneAIStateSnapshot(snapshot, { consecutiveSixes: 0 }));
    }

    if (earnsBonusRoll(snapshot.ruleset ?? LEGACY_RULESET, dice, captures, reachedHome, snapshot.extraTurnOnCapture)) {
      return cloneAIStateSnapshot(snapshot, {
        consecutiveSixes: nextConsecutiveSixes,
        phase: 'WAITING_FOR_ROLL',
        dice: null
      });
    }

    return SimulationEngine.nextTurn(
      cloneAIStateSnapshot(snapshot, { consecutiveSixes: nextConsecutiveSixes })
    );
  }

  static applyMoveAndResolveTurn(
    snapshot: AIStateSnapshot,
    tokenIndex: number,
    dice: number = snapshot.dice as number
  ): SimulationMoveResult {
    const moved = SimulationEngine.applyMoveOnly(snapshot, tokenIndex, dice);
    return {
      state: SimulationEngine.resolveTurn(moved.state, dice, moved.captures, moved.finished),
      captures: moved.captures,
      finished: moved.finished
    };
  }

  static nextTurn(snapshot: AIStateSnapshot): AIStateSnapshot {
    const count = snapshot.players.length;
    if (SimulationEngine.isMatchComplete(snapshot)) {
      return SimulationEngine.finalizeGameOver(snapshot);
    }

    const baseIndex = snapshot.currentPlayerIndex;
    for (let offset = 1; offset <= count; offset++) {
      const candidateIdx = (baseIndex + offset) % count;
      const candidate = snapshot.players[candidateIdx];
      if (candidate && candidate.status !== 'forfeited' && candidate.finished < 4 && !snapshot.ranking.includes(candidate.id)) {
        return cloneAIStateSnapshot(snapshot, {
          currentPlayerIndex: candidateIdx,
          consecutiveSixes: 0,
          phase: 'WAITING_FOR_ROLL',
          dice: null
        });
      }
    }

    return SimulationEngine.finalizeGameOver(snapshot);
  }

  static isMatchComplete(snapshot: AIStateSnapshot): boolean {
    const activeEligible = snapshot.players.filter(
      p => p.status !== 'forfeited' && p.finished < 4 && !snapshot.ranking.includes(p.id)
    );
    return activeEligible.length <= 1;
  }

  static finalizeGameOver(snapshot: AIStateSnapshot): AIStateSnapshot {
    const finalRanking = [...snapshot.ranking];
    for (const p of snapshot.players) {
      if (p.status !== 'forfeited' && !finalRanking.includes(p.id)) {
        finalRanking.push(p.id);
      }
    }
    for (const p of snapshot.players) {
      if (p.status === 'forfeited' && !finalRanking.includes(p.id)) {
        finalRanking.push(p.id);
      }
    }
    return cloneAIStateSnapshot(snapshot, {
      ranking: Object.freeze(finalRanking),
      consecutiveSixes: 0,
      dice: null,
      phase: 'GAME_OVER'
    });
  }
}
