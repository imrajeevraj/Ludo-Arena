import { ENABLE_EXPERIMENTAL_AI } from '../../../experimental-ai';
import { DestroyRef, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { GameEngine, isValidDiceValue } from '../../engine/game-engine';
import { DiceConfiguration } from '../../models/game.models';
import { DiceProbabilityService } from '../../services/dice.service';
import { GameSessionStore } from '../../state/game-session.store';
import {
  AIDecisionEngine,
  isExpertStrategyRegistered,
  registerExpertStrategy
} from '../engine/ai-decision-engine';
import {
  createAIStateSnapshot,
  deriveDeterministicTurnSeed
} from '../engine/ai-state-snapshot';
import { BoardAnalyzer } from '../engine/board-analyzer';
import { getLookaheadProvider, registerLookaheadProvider } from '../engine/lookahead-registry';
import {
  AISearchBudget,
  DEFAULT_SEARCH_BUDGETS
} from '../models/ai-configuration.models';
import {
  AIDecision,
  AIDecisionContext,
  AIDifficulty,
  AISearchWorkerRequest,
  AISearchWorkerResponse,
  isValidAIDifficulty
} from '../models/ai.models';

export interface LiveSessionValidationTarget {
  readonly engine: GameEngine;
  readonly sessionId: string | null;
  readonly revision: number;
  readonly turnId: number;
  readonly sessionEpoch: number;
}

export interface WorkerPortLike {
  postMessage(message: AISearchWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<AISearchWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

@Injectable({ providedIn: 'root' })
export class AIDecisionService implements OnDestroy {
  private readonly engine = new AIDecisionEngine();
  private readonly lastDecisionSignal = signal<AIDecision | null>(null);
  private readonly activeSearchCountSignal = signal<number>(0);

  readonly lastDecision = this.lastDecisionSignal.asReadonly();
  readonly activeSearchCount = this.activeSearchCountSignal.asReadonly();

  private searchRequestSeq = 0;
  private cancelledThroughSeq = 0;
  private customSeedOverride: number | null = null;
  private customRandomSource: (() => number) | null = null;
  private workerFactory: (() => WorkerPortLike | null) | null = null;
  private activeWorker: WorkerPortLike | null = null;

  constructor(
    @Optional() private readonly diceService?: DiceProbabilityService,
    @Optional() private readonly sessionStore?: GameSessionStore,
    @Optional() private readonly destroyRef?: DestroyRef
  ) {
    this.destroyRef?.onDestroy(() => this.ngOnDestroy());
  }

  ngOnDestroy(): void {
    this.cancelActiveSearch('SERVICE_DESTROYED');
    this.disposeWorker();
  }

  /**
   * Lazily loads the stochastic lookahead provider used by Hard (P03.11). Idempotent.
   * Until loaded, Hard deterministically falls back to tactical-only scoring (`LOOKAHEAD_NOT_LOADED`).
   */
  async loadAdvancedSearch(): Promise<void> {
    if (getLookaheadProvider()) return;
    const mod = await import('../simulation/expectimax-engine');
    registerLookaheadProvider(mod.ExpectimaxEngine);
  }

  /**
   * Lazily loads the optional Expert strategy chunk (kept out of the initial bundle, P03.11).
   * Until loaded, `expert` requests deterministically fall back to Hard with an explicit reason.
   */
  async loadExpertStrategy(): Promise<void> {
    if (!ENABLE_EXPERIMENTAL_AI) return;
    await this.loadAdvancedSearch();
    if (isExpertStrategyRegistered()) return;
    const mod = await import('../strategies/expert.strategy');
    registerExpertStrategy(new mod.ExpertStrategy());
  }

  setDeterministicSeed(seed: number | null): void {
    this.customSeedOverride =
      typeof seed === 'number' && Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : null;
  }

  setRandomSource(source: (() => number) | null): void {
    this.customRandomSource = source;
  }

  setWorkerFactory(factory: (() => WorkerPortLike | null) | null): void {
    this.disposeWorker();
    this.workerFactory = factory;
  }

  cancelActiveSearch(_reason = 'SESSION_CANCELLED'): void {
    this.cancelledThroughSeq = this.searchRequestSeq;
    this.activeSearchCountSignal.set(0);
    if (this.activeWorker) {
      try {
        this.activeWorker.postMessage({
          type: 'CANCEL_SEARCH',
          requestId: this.cancelledThroughSeq
        });
      } catch {
        this.disposeWorker();
      }
    }
  }

  disposeWorker(): void {
    if (this.activeWorker) {
      try {
        this.activeWorker.terminate();
      } catch {
        // Ignore worker termination errors
      }
      this.activeWorker = null;
    }
  }

  createDecisionContext(
    gameEngine: GameEngine,
    difficulty: AIDifficulty,
    options?: {
      diceConfig?: Readonly<DiceConfiguration>;
      searchBudget?: Partial<AISearchBudget>;
      simulationSeed?: number;
      sessionId?: string;
      turnId?: number;
      expectedRevision?: number;
      sessionEpoch?: number;
    }
  ): AIDecisionContext | null {
    const dice = gameEngine?.dice;
    const currentPlayer = gameEngine?.currentPlayer;
    if (!gameEngine || !isValidDiceValue(dice) || !currentPlayer) {
      return null;
    }

    const snapshot = createAIStateSnapshot({
      players: gameEngine.players,
      currentPlayerIndex: gameEngine.currentPlayerIndex,
      phase: gameEngine.phase,
      dice,
      consecutiveSixes: gameEngine.consecutiveSixes,
      ranking: gameEngine.ranking,
      maxConsecutiveSixes: gameEngine.maxConsecutiveSixes,
      ruleset: gameEngine.ruleset,
      extraTurnOnCapture: gameEngine.extraTurnOnCapture
    });

    const legalMoves = BoardAnalyzer.getLegalMoves(
      snapshot,
      dice,
      snapshot.currentPlayerIndex
    );

    const activeDiceConfig: Readonly<DiceConfiguration> =
      options?.diceConfig ??
      (this.diceService?.config
        ? {
            ...this.diceService.config,
            blueGreen: { ...this.diceService.config.blueGreen },
            redYellow: { ...this.diceService.config.redYellow }
          }
        : {
            name: 'fair',
            advantage: false,
            blueGreen: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
            redYellow: { 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 },
            smartBoost: 0
          });

    const validDiff: AIDifficulty = isValidAIDifficulty(difficulty) ? difficulty : 'medium';
    const budget = AIDecisionEngine.sanitizeBudget(
      options?.searchBudget ?? DEFAULT_SEARCH_BUDGETS[validDiff],
      validDiff
    );

    const sessionId = options?.sessionId ?? this.sessionStore?.sessionId() ?? 'local-session';
    const turnId = options?.turnId ?? 0;
    const expectedRevision = options?.expectedRevision ?? this.sessionStore?.revision() ?? 0;
    const sessionEpoch = options?.sessionEpoch ?? 0;

    let seed: number;
    if (typeof options?.simulationSeed === 'number' && Number.isFinite(options.simulationSeed)) {
      seed = Math.trunc(options.simulationSeed) >>> 0;
    } else if (this.customRandomSource) {
      seed = Math.max(1, Math.floor(this.customRandomSource() * 0xffffffff) >>> 0);
    } else if (this.customSeedOverride !== null) {
      seed =
        (this.customSeedOverride +
          deriveDeterministicTurnSeed(snapshot, turnId, sessionId)) >>>
        0;
    } else {
      seed = deriveDeterministicTurnSeed(snapshot, turnId, sessionId);
    }

    return Object.freeze({
      snapshot,
      currentPlayerId: currentPlayer.id,
      currentPlayerIndex: gameEngine.currentPlayerIndex,
      currentPlayerColor: currentPlayer.color,
      dice,
      legalMoves: Object.freeze(legalMoves),
      difficulty: validDiff,
      diceConfig: Object.freeze(activeDiceConfig),
      maxConsecutiveSixes: snapshot.maxConsecutiveSixes,
      extraTurnOnCapture: snapshot.extraTurnOnCapture,
      searchBudget: budget,
      simulationSeed: seed,
      sessionId,
      turnId,
      expectedRevision,
      sessionEpoch
    });
  }

  decideSync(context: AIDecisionContext): AIDecision {
    const requestId = ++this.searchRequestSeq;
    this.activeSearchCountSignal.update(c => c + 1);
    try {
      const decision = this.engine.decide(
        context,
        () => requestId <= this.cancelledThroughSeq
      );
      this.lastDecisionSignal.set(decision);
      return decision;
    } finally {
      this.activeSearchCountSignal.update(c => Math.max(0, c - 1));
    }
  }

  async decideAsync(
    context: AIDecisionContext,
    options?: { preferWorker?: boolean }
  ): Promise<AIDecision | null> {
    const requestId = ++this.searchRequestSeq;
    this.activeSearchCountSignal.update(c => c + 1);

    try {
      if (options?.preferWorker && this.workerFactory) {
        const workerDecision = await this.executeViaWorkerPort(requestId, context);
        if (requestId <= this.cancelledThroughSeq) {
          return null;
        }
        if (workerDecision) {
          this.lastDecisionSignal.set(workerDecision);
          return workerDecision;
        }
      } else if (options?.preferWorker) {
        const { handleAISearchWorkerMessage } = await import('../workers/ai-search.worker');
        const res = handleAISearchWorkerMessage({
          type: 'COMPUTE_DECISION',
          requestId,
          context
        });
        if (requestId <= this.cancelledThroughSeq) {
          return null;
        }
        if (res?.type === 'DECISION_RESULT' && res.decision) {
          this.lastDecisionSignal.set(res.decision);
          return res.decision;
        }
      }

      if (requestId <= this.cancelledThroughSeq) {
        return null;
      }

      const fallbackDecision = this.engine.decide(
        context,
        () => requestId <= this.cancelledThroughSeq
      );
      if (requestId <= this.cancelledThroughSeq) {
        return null;
      }
      this.lastDecisionSignal.set(fallbackDecision);
      return fallbackDecision;
    } finally {
      this.activeSearchCountSignal.update(c => Math.max(0, c - 1));
    }
  }

  validateDecisionForLiveSession(
    decision: AIDecision | null,
    context: AIDecisionContext,
    live: LiveSessionValidationTarget
  ): boolean {
    if (!decision || decision.tokenIndex < 0) return false;
    const liveSessionId = live.sessionId ?? 'local-session';
    if (liveSessionId !== context.sessionId) return false;
    if (live.revision !== context.expectedRevision) return false;
    if (live.sessionEpoch !== context.sessionEpoch) return false;
    if (live.turnId !== context.turnId) return false;

    const engine = live.engine;
    if (!engine || engine.phase !== 'SELECTING_TOKEN') return false;
    const activePlayer = engine.currentPlayer;
    if (
      !activePlayer ||
      activePlayer.id !== context.currentPlayerId ||
      activePlayer.type !== 'computer' ||
      activePlayer.finished >= 4 ||
      engine.ranking.includes(activePlayer.id)
    ) {
      return false;
    }
    if (engine.dice !== context.dice) return false;
    return engine.legalMoves(context.dice, activePlayer).includes(decision.tokenIndex);
  }

  private executeViaWorkerPort(
    requestId: number,
    context: AIDecisionContext
  ): Promise<AIDecision | null> {
    return new Promise<AIDecision | null>(resolve => {
      let settled = false;
      const finish = (decision: AIDecision | null): void => {
        if (settled) return;
        settled = true;
        resolve(decision);
      };

      try {
        if (!this.activeWorker && this.workerFactory) {
          this.activeWorker = this.workerFactory();
        }
        const worker = this.activeWorker;
        if (!worker) {
          finish(null);
          return;
        }

        const timeoutMs = Math.max(50, context.searchBudget.maxTimeMs + 100);
        const timer = setTimeout(() => {
          this.disposeWorker();
          finish(null);
        }, timeoutMs);

        worker.onmessage = (event: MessageEvent<AISearchWorkerResponse>) => {
          const msg = event?.data;
          if (!msg || msg.requestId !== requestId) return;
          clearTimeout(timer);
          finish(msg.type === 'DECISION_RESULT' && msg.decision ? msg.decision : null);
        };

        worker.onerror = () => {
          clearTimeout(timer);
          this.disposeWorker();
          finish(null);
        };

        worker.postMessage({
          type: 'COMPUTE_DECISION',
          requestId,
          context
        });
      } catch {
        this.disposeWorker();
        finish(null);
      }
    });
  }
}
