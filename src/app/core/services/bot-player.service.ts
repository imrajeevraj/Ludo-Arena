import { Injectable } from '@angular/core';
import { GameEngine } from '../engine/game-engine';
import { Difficulty } from '../models/game.models';

@Injectable({ providedIn: 'root' })
export class BotPlayerService {
  chooseMove(engine: GameEngine, difficulty: Difficulty): number {
    const dice = engine.dice;
    const moves = engine.legalMoves(dice ?? 1);
    if (!moves.length) return -1;
    if (difficulty === 'easy') return moves[Math.floor(Math.random() * moves.length)];

    let bestMove = moves[0];
    let bestScore = -Infinity;
    for (const tokenIndex of moves) {
      const position = engine.currentPlayer.tokens[tokenIndex];
      const next = position < 0 ? 0 : position + (dice ?? 0);
      let score = next + (next === 57 ? 100 : 0);
      if (difficulty === 'hard' && next < 52) {
        const destination = engine.getCoordinate(engine.currentPlayer.color, next);
        if (!destination) continue;
        for (const opponent of engine.players) {
          if (opponent.id === engine.currentPlayer.id) continue;
          if (opponent.tokens.some(opponentPosition => {
            if (opponentPosition < 0 || opponentPosition >= 52) return false;
            const opponentCell = engine.getCoordinate(opponent.color, opponentPosition);
            return !!opponentCell && opponentCell[0] === destination[0] && opponentCell[1] === destination[1];
          })) score += 60;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestMove = tokenIndex;
      }
    }
    return bestMove;
  }
}
