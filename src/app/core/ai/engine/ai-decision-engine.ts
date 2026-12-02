import { isValidDiceValue } from '../../engine/game-engine';
import { isSupportedPlayerCount } from '../../models/game.models';
import { hasDangerousPrototypeKeys } from '../../persistence/game-save-validator';
import {
  AISearchBudget,
  DEFAULT_SEARCH_BUDGETS
} from '../models/ai-configuration.models';
import {
  AIDecision,
  AIDecisionContext,
  AIDifficulty,
  isValidAIDifficulty
} from '../models/ai.models';
import { EasyStrategy } from '../strategies/easy.strategy';
import { HardStrategy } from '../strategies/hard.strategy';
import { MediumStrategy } from '../strategies/medium.strategy';
import { BoardAnalyzer } from './board-analyzer';

/** Minimal contract for the lazily registered Expert strategy (keeps it out of the initial bundle). */
export interface RegisterableStrategy {
  decide(
    context: AIDecisionContext,
    startTimeMs: number,
    shouldCancel?: () => boolean
  ): AIDecision;
}

let registeredExpertStrategy: RegisterableStrategy | null = null;

export function registerExpertStrategy(strategy: RegisterableStrategy | null): void {
  registeredExpertStrategy = strategy;
}

export function isExpertStrategyRegistered(): boolean {
  return registeredExpertStrategy !== null;
}

/**
 * Modular, stateless AI Decision Engine (`P03.1`, `P03.6`, `P03.7`, Section 8).
 *
 * Security & Integrity Guarantees:
 * - Validates input context and rejects prototype-pollution keys or malformed snapshots.
 * - Cross-checks `context.legalMoves` against authoritative `BoardAnalyzer.getLegalMoves(snapshot, dice)`.
 * - Enforces search budget and deterministic legal fallback (`legalMoves[0]`) if any strategy fails or times out.
 * - Never mutates live `GameEngine` state or consumes live gameplay RNG.
 */
export class AIDecisionEngine {
  private readonly easyStrategy = new EasyStrategy();
  private readonly mediumStrategy = new MediumStrategy();
  private readonly hardStrategy = new HardStrategy();

  decide(
    context: AIDecisionContext,
    shouldCancel?: () => boolean
  ): AIDecision {
    const startTimeMs = AIDecisionEngine.nowMs();

    if (!context || typeof context !== 'object' || hasDangerousPrototypeKeys(context)) {
      return {
        tokenIndex: -1,
        strategy: 'invalid-context-rejected',
        score: 0,
        evaluatedMoves: 0,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, AIDecisionEngine.nowMs() - startTimeMs),
        fallbackUsed: true,
        fallbackReason: 'INVALID_DECISION_CONTEXT'
      };
    }

    const snapshot = context.snapshot;
    if (
      !snapshot ||
      !Array.isArray(snapshot.players) ||
      !isSupportedPlayerCount(snapshot.players.length) ||
      snapshot.currentPlayerIndex < 0 ||
      snapshot.currentPlayerIndex >= snapshot.players.length ||
      !isValidDiceValue(context.dice)
    ) {
      return {
        tokenIndex: -1,
        strategy: 'invalid-snapshot-rejected',
        score: 0,
        evaluatedMoves: 0,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, AIDecisionEngine.nowMs() - startTimeMs),
        fallbackUsed: true,
        fallbackReason: 'INVALID_SNAPSHOT_OR_DICE'
      };
    }

    // Recompute authoritative legal moves from snapshot so caller cannot inject illegal token indices
    const authoritativeLegal = BoardAnalyzer.getLegalMoves(
      snapshot,
      context.dice,
      context.currentPlayerIndex
    );

    if (authoritativeLegal.length === 0) {
      return {
        tokenIndex: -1,
        strategy: 'no-legal-moves',
        score: 0,
        evaluatedMoves: 0,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, AIDecisionEngine.nowMs() - startTimeMs),
        fallbackUsed: false
      };
    }

    if (shouldCancel?.()) {
      return {
        tokenIndex: authoritativeLegal[0],
        strategy: 'cancelled-fallback',
        score: 0,
        evaluatedMoves: 0,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, AIDecisionEngine.nowMs() - startTimeMs),
        fallbackUsed: true,
        fallbackReason: 'SEARCH_CANCELLED'
      };
    }

    const validDifficulty: AIDifficulty = isValidAIDifficulty(context.difficulty)
      ? context.difficulty
      : 'medium';
    const difficultyFallbacked = validDifficulty !== context.difficulty;

    const sanitizedBudget = AIDecisionEngine.sanitizeBudget(
      context.searchBudget,
      validDifficulty
    );

    const validatedContext: AIDecisionContext = {
      ...context,
      difficulty: validDifficulty,
      legalMoves: Object.freeze(authoritativeLegal),
      searchBudget: sanitizedBudget
    };

    try {
      let rawDecision: AIDecision;
      switch (validDifficulty) {
        case 'easy':
          rawDecision = this.easyStrategy.decide(validatedContext, startTimeMs);
          break;
        case 'medium':
          rawDecision = this.mediumStrategy.decide(validatedContext, startTimeMs);
          break;
        case 'hard':
          rawDecision = this.hardStrategy.decide(validatedContext, startTimeMs, shouldCancel);
          break;
        case 'expert': {
          const expert = registeredExpertStrategy;
          rawDecision = expert
            ? expert.decide(validatedContext, startTimeMs, shouldCancel)
            : {
                ...this.hardStrategy.decide(validatedContext, startTimeMs, shouldCancel),
                fallbackUsed: true,
                fallbackReason: 'EXPERT_STRATEGY_NOT_LOADED'
              };
          break;
        }
      }

      if (!authoritativeLegal.includes(rawDecision.tokenIndex)) {
        return {
          ...rawDecision,
          tokenIndex: authoritativeLegal[0],
          fallbackUsed: true,
          fallbackReason: 'ILLEGAL_CANDIDATE_GUARD_FALLBACK'
        };
      }

      if (difficultyFallbacked && !rawDecision.fallbackUsed) {
        return {
          ...rawDecision,
          fallbackUsed: true,
          fallbackReason: 'INVALID_DIFFICULTY_DEFAULTED_TO_MEDIUM'
        };
      }

      return rawDecision;
    } catch {
      return {
        tokenIndex: authoritativeLegal[0],
        strategy: `${validDifficulty}-exception-fallback`,
        score: 0,
        evaluatedMoves: authoritativeLegal.length,
        simulatedNodes: 0,
        computationTimeMs: Math.max(0, AIDecisionEngine.nowMs() - startTimeMs),
        fallbackUsed: true,
        fallbackReason: 'STRATEGY_EXCEPTION_FALLBACK'
      };
    }
  }

  static sanitizeBudget(
    rawBudget: Partial<AISearchBudget> | undefined,
    difficulty: AIDifficulty
  ): Readonly<AISearchBudget> {
    const def = DEFAULT_SEARCH_BUDGETS[difficulty] ?? DEFAULT_SEARCH_BUDGETS.medium;
    if (!rawBudget || typeof rawBudget !== 'object') {
      return def;
    }
    const maxTimeMs =
      typeof rawBudget.maxTimeMs === 'number' && Number.isFinite(rawBudget.maxTimeMs)
        ? Math.min(500, Math.max(0, rawBudget.maxTimeMs))
        : def.maxTimeMs;
    const maxSimulatedNodes =
      typeof rawBudget.maxSimulatedNodes === 'number' && Number.isFinite(rawBudget.maxSimulatedNodes)
        ? Math.min(16384, Math.max(1, Math.trunc(rawBudget.maxSimulatedNodes)))
        : def.maxSimulatedNodes;
    const maxDepthPly =
      typeof rawBudget.maxDepthPly === 'number' && Number.isFinite(rawBudget.maxDepthPly)
        ? Math.min(4, Math.max(0, Math.trunc(rawBudget.maxDepthPly)))
        : def.maxDepthPly;
    const maxRolloutsPerCandidate =
      typeof rawBudget.maxRolloutsPerCandidate === 'number' &&
      Number.isFinite(rawBudget.maxRolloutsPerCandidate)
        ? Math.min(256, Math.max(0, Math.trunc(rawBudget.maxRolloutsPerCandidate)))
        : def.maxRolloutsPerCandidate;
    const rolloutHorizonTurns =
      typeof rawBudget.rolloutHorizonTurns === 'number' &&
      Number.isFinite(rawBudget.rolloutHorizonTurns)
        ? Math.min(16, Math.max(0, Math.trunc(rawBudget.rolloutHorizonTurns)))
        : def.rolloutHorizonTurns;

    return Object.freeze({
      maxTimeMs,
      maxSimulatedNodes,
      maxDepthPly,
      maxRolloutsPerCandidate,
      rolloutHorizonTurns
    });
  }

  private static nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }
}
