import { Injectable, Optional } from '@angular/core';
import { AIDecision, AIDifficulty } from '../ai/models/ai.models';
import { AIDecisionService } from '../ai/services/ai-decision.service';
import { GameEngine, isValidDiceValue } from '../engine/game-engine';
import { DiceConfiguration } from '../models/game.models';

export interface ChooseMoveOptions {
  readonly diceConfig?: Readonly<DiceConfiguration>;
  readonly simulationSeed?: number;
  readonly sessionId?: string;
  readonly turnId?: number;
  readonly expectedRevision?: number;
  readonly sessionEpoch?: number;
}

@Injectable({ providedIn: 'root' })
export class BotPlayerService {
  readonly aiDecisionService: AIDecisionService;

  constructor(@Optional() aiDecisionService?: AIDecisionService) {
    this.aiDecisionService = aiDecisionService ?? new AIDecisionService();
  }

  chooseMove(
    engine: GameEngine,
    difficulty: AIDifficulty,
    options?: ChooseMoveOptions
  ): number {
    const decision = this.decideMove(engine, difficulty, options);
    return decision ? decision.tokenIndex : -1;
  }

  decideMove(
    engine: GameEngine,
    difficulty: AIDifficulty,
    options?: ChooseMoveOptions
  ): AIDecision | null {
    if (!engine) return null;
    const dice = engine.dice;
    if (!isValidDiceValue(dice) || !engine.currentPlayer) return null;
    if (!engine.legalMoves(dice, engine.currentPlayer).length) return null;

    const context = this.aiDecisionService.createDecisionContext(engine, difficulty, options);
    return context ? this.aiDecisionService.decideSync(context) : null;
  }
}
