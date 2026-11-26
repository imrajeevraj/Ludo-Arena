import { Injectable } from '@angular/core';
import { GameEngine, isValidDiceValue } from '../engine/game-engine';
import { Difficulty } from '../models/game.models';

@Injectable({ providedIn: 'root' })
export class BotPlayerService {
  chooseMove(engine: GameEngine, difficulty: Difficulty): number {
    const dice = engine.dice;
    if (!isValidDiceValue(dice) || !engine.currentPlayer) return -1;
    const moves = engine.legalMoves(dice, engine.currentPlayer);
    if (!moves.length) return -1;
    if (difficulty === 'easy') return moves[Math.floor(Math.random() * moves.length)];

    let bestMove = moves[0];
    let bestScore = -Infinity;
    for (const tokenIndex of moves) {
      const position = engine.currentPlayer.tokens[tokenIndex];
      const next = position < 0 ? 0 : position + dice;
      let score = next + (next === 57 ? 100 : 0);
      if (difficulty === 'hard') {
        const legalCaptures = engine.previewCaptures(tokenIndex, dice, engine.currentPlayer);
        if (legalCaptures.length > 0) {
          score += legalCaptures.length * 60;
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
