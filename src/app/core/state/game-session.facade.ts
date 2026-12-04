import { CareerService, CURRENT_CAREER_EDITION } from '../career/career.service';
import { ALLOW_ADVANTAGE } from '../../edition';
import { boardRoute, LEGACY_RULESET, TRADITIONAL_RULESET } from '../engine/board-routes';
import { resolveAutomaticBoard, TOKENS_PER_PLAYER } from '../engine/board-selection';
import { isSupportedPlayerCount } from '../models/game.models';
import { DestroyRef, Injectable, OnDestroy, Optional, inject } from '@angular/core';
import { Difficulty, Player } from '../models/game.models';
import {
  LoadSessionResult,
  PersistedGameV2,
  SAVE_STORAGE_KEY,
  SaveSessionResult
} from '../models/persistence.models';
import { PREFS_STORAGE_KEY } from '../models/preferences.models';
import {
  GameEngineSnapshot,
  MatchConfiguration,
  PendingRollCheckpoint,
  StableEnginePhase
} from '../models/session.models';
import { DiceProbabilityService } from '../services/dice.service';
import { GameEngineService } from '../services/game-engine.service';
import { GamePersistenceService } from '../services/game-persistence.service';
import { PreferencesService } from '../services/preferences.service';
import { GameSessionStore, cloneMatchConfiguration } from './game-session.store';

export const SESSION_SYNC_CHANNEL = 'ludo-arena-session-sync';

export interface SessionSyncMessage {
  type: 'SESSION_UPDATED' | 'SESSION_DISCARDED' | 'PREFERENCES_UPDATED';
  tabId: string;
  sessionId?: string;
  revision?: number;
  timestamp: number;
}

function generateId(prefix: string): string {
  const ts = Date.now().toString(36);
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    rand = buf[0].toString(16).padStart(8, '0') + buf[1].toString(16).padStart(8, '0');
  } else {
    rand = Math.floor(Math.random() * 0xffffffff)
      .toString(16)
      .padStart(8, '0');
  }
  return `${prefix}-${ts}-${rand}`;
}

/**
 * Application-layer Game Session Facade (P02.3, P02.4, P02.5, P02.6, P02.7, P02.8).
 *
 * Orchestrates:
 * - Session creation, pause, resume, replay, completion, and discard lifecycles
 * - Valid session write guards (`REC-014`)
 * - Bounded history resets between matches (`REC-010`)
 * - Replay configuration preservation from immutable `MatchConfiguration` (`REC-009`)
 * - Deterministic V1->V2 migration & atomic engine hydration (`P02.7`)
 * - Authoritative `pendingRoll` checkpointing (`P02.3 §5` & `P02.8 §3`)
 * - Multi-tab `storage` / `BroadcastChannel` synchronization and conflict safety (`P02.8 §5`)
 */
@Injectable({ providedIn: 'root' })
export class GameSessionFacade implements OnDestroy {
  readonly store = inject(GameSessionStore);
  readonly engine = inject(GameEngineService);
  readonly diceService = inject(DiceProbabilityService);
  readonly persistence = inject(GamePersistenceService);
  readonly preferences = inject(PreferencesService);
  readonly career = inject(CareerService);

  readonly tabId = generateId('tab');
  private readonly destroyRef = inject(DestroyRef, { optional: true });
  private broadcastChannel: BroadcastChannel | null = null;
  private storageListener: ((event: StorageEvent) => void) | null = null;

  constructor() {
    this.initCrossTabSync();
    this.refreshStoredSummaries();
    this.destroyRef?.onDestroy(() => this.teardownCrossTabSync());
  }

  ngOnDestroy(): void {
    this.teardownCrossTabSync();
  }

  /**
   * Non-destructively inspects storage to keep `hasResumableMatch()`, `resumableSummary()`,
   * `hasCompletedMatch()`, and `unsupportedSaveVersion()` accurate.
   */
  refreshStoredSummaries(): void {
    const inspected = this.persistence.inspectStoredSnapshot();
    const edition = inspected.resumable?.careerEdition ?? inspected.completedSnapshot?.configuration.careerEdition;
    const incompatible = (edition !== undefined && edition !== CURRENT_CAREER_EDITION) ||
      (!ALLOW_ADVANTAGE &&
       (inspected.resumable?.gameMode === 'advantage' || inspected.completedSnapshot?.configuration.gameMode === 'advantage'));
    this.store.hasEditionIncompatibleSave.set(incompatible);
    this.store.setStoredSummaries(incompatible
      ? { resumable: null, completedSnapshot: null, unsupportedVersion: null }
      : inspected);
    if (!incompatible && inspected.completedSnapshot) this.archive(inspected.completedSnapshot);

  }

  hasPendingCareerCompletion(): boolean {
    return this.career.requiresCommit(this.store.completedSnapshot());
  }

  retryCareerCompletion(): void {
    const snapshot = this.store.completedSnapshot();
    if (!snapshot) return;
    if (!this.persistence.storage.getItem(SAVE_STORAGE_KEY).durable &&
        this.engine.phase === 'GAME_OVER' && this.store.sessionId() === snapshot.sessionId) {
      this.saveCheckpoint(new Map(snapshot.presentation.diceDisplayByPlayer));
    }
    this.archive(snapshot);
  }

  private archive(snapshot: PersistedGameV2): void {
    void this.career.observeCompletion(snapshot, async () => {
      await this.persistence.flushPendingWrites();
      return this.persistence.inspectStoredSnapshot(true).completedSnapshot;
    });
  }

  enterConfiguring(): void {
    this.store.enterConfiguring();
    this.refreshStoredSummaries();
  }

  /**
   * Starts a brand-new match from a validated `MatchConfiguration`, clearing previous
   * diagnostic histories (`REC-010`), assigning a fresh `sessionId`, and persisting revision 1.
   */
  createAndStartSession(
    config: MatchConfiguration,
    options?: { allowOverwriteUnsupported?: boolean }
  ): SaveSessionResult {
    const count = config.players.length;
    if (!isSupportedPlayerCount(count)) {
      return { ok: false, reason: 'VALIDATION_FAILED', detail: 'INVALID_BOARD_CONFIGURATION',
        durable: false, mode: this.persistence.storageHealth().mode };
    }
    const autoBoard = resolveAutomaticBoard(count);
    const boardId = autoBoard.boardId;
    if ((config.boardId !== undefined && config.boardId !== boardId) ||
        (config.boardVersion !== undefined && config.boardVersion !== boardRoute(TRADITIONAL_RULESET, boardId).boardVersion) ||
        config.players.some(player => !autoBoard.availableColors.includes(player.color)) ||
        (!autoBoard.allowAdvantageModes && config.gameMode !== 'classic')) {
      return { ok: false, reason: 'VALIDATION_FAILED', detail: 'INVALID_BOARD_CONFIGURATION',
        durable: false, mode: this.persistence.storageHealth().mode };
    }
    // Protect unsupported future-version saves unless user explicitly authorized overwrite/discard (P02.7 §7)
    this.refreshStoredSummaries();
    if (this.hasPendingCareerCompletion()) {
      return { ok: false, reason: 'CONFLICT_DETECTED', detail: 'CAREER_CHECKPOINT_PENDING',
        durable: false, mode: this.persistence.storageHealth().mode };
    }
    if ((!ALLOW_ADVANTAGE && config.gameMode !== 'classic') ||
        (!options?.allowOverwriteUnsupported && this.store.hasEditionIncompatibleSave())) {
      return {
        ok: false, reason: 'CONFLICT_DETECTED', detail: 'EDITION_INCOMPATIBLE',
        durable: false, mode: this.persistence.storageHealth().mode
      };
    }
    if (!options?.allowOverwriteUnsupported && this.store.unsupportedSaveVersion() !== null) {
      return {
        ok: false,
        reason: 'CONFLICT_DETECTED',
        detail: 'UNSUPPORTED_FUTURE_VERSION_PRESENT',
        durable: false,
        mode: this.persistence.storageHealth().mode
      };
    }

    const tracksCareer = this.career.supported && this.persistence.storageHealth().mode === 'persistent';
    const cleanConfig = cloneMatchConfiguration({
      ...config, ruleset: TRADITIONAL_RULESET, extraTurnOnCapture: true,
      ...(boardId !== 'classic-square' ? { boardId, boardVersion: boardRoute(TRADITIONAL_RULESET, boardId).boardVersion } : {}),
      careerEdition: tracksCareer ? CURRENT_CAREER_EDITION : undefined,
      careerHardAi: tracksCareer && config.difficulty === 'hard' &&
        config.players.filter(player => player.type === 'human').length === 1 &&
        config.players.every(player => player.difficulty === undefined || player.difficulty === 'hard') ? true : undefined
    });
    this.applyDiceConfiguration(cleanConfig);

    // REC-010: Explicitly clear both diagnostic ring buffers at new session start
    this.diceService.resetHistory();
    this.engine.resetHistory();

    const initialPlayers: Player[] = cleanConfig.players.map(desc => ({
      id: desc.id,
      name: desc.name.trim(),
      color: desc.color,
      type: desc.type,
      tokens: Array<number>(TOKENS_PER_PLAYER).fill(-1),
      finished: 0,
      captured: 0
    }));

    this.engine.maxConsecutiveSixes = cleanConfig.maxConsecutiveSixes;
    this.engine.extraTurnOnCapture = cleanConfig.extraTurnOnCapture;
    this.engine.ruleset = TRADITIONAL_RULESET;
    this.engine.start(initialPlayers, boardId);

    const now = Date.now();
    const sessionId = generateId('sess');

    this.store.activateSession({
      sessionId,
      revision: 0,
      configuration: cleanConfig,
      createdAt: now,
      updatedAt: now,
      lifecycle: 'ACTIVE',
      durable: false,
      pendingRoll: null
    });

    let saveRes = this.saveCheckpoint(new Map(), { allowOverwriteExternal: true });
    if (tracksCareer && saveRes.ok && saveRes.mode === 'memory-only') {
      this.store.excludeFromCareer();
      saveRes = this.saveCheckpoint(new Map(), { allowOverwriteExternal: true });
    }
    this.refreshStoredSummaries();
    return saveRes;
  }

  /**
   * Replays the active or most recently completed/restored match (`REC-009` / `P02.5`).
   * Uses a deep-cloned copy of the authoritative `MatchConfiguration` (never setup-screen defaults)
   * and assigns a brand-new `sessionId`.
   */
  replaySession(): { started: boolean; configuration: MatchConfiguration | null; saveResult?: SaveSessionResult } {
    this.refreshStoredSummaries();
    if (this.hasPendingCareerCompletion()) return { started: false, configuration: null };
    const sourceConfig =
      this.store.configuration() ??
      (this.store.completedSnapshot()
        ? cloneMatchConfiguration(this.store.completedSnapshot()!.configuration)
        : null);

    if (!sourceConfig) {
      return { started: false, configuration: null };
    }

    const replayConfig = cloneMatchConfiguration({
      ...sourceConfig, ruleset: TRADITIONAL_RULESET, extraTurnOnCapture: true,
      ...(sourceConfig.boardId ? { boardVersion: boardRoute(TRADITIONAL_RULESET, sourceConfig.boardId).boardVersion } : {})
    });
    const saveResult = this.createAndStartSession(replayConfig, { allowOverwriteUnsupported: true });
    return {
      started: true,
      configuration: replayConfig,
      saveResult
    };
  }

  /**
   * Loads, migrates (V1->V2 if needed), validates cross-field invariants, and atomically hydrates
   * `GameEngineService`, `DiceProbabilityService`, and `GameSessionStore` (`P02.3` & `P02.7`).
   */
  restoreSessionFromStorage(): LoadSessionResult {
    this.refreshStoredSummaries();
    if (this.store.hasEditionIncompatibleSave()) {
      const { mode } = this.persistence.storageHealth();
      return { status: 'EDITION_INCOMPATIBLE', durable: mode === 'persistent', mode };
    }
    const loadRes = this.persistence.loadValidatedSession({ persistMigratedV1: true });

    if (loadRes.status === 'UNSUPPORTED_VERSION') {
      this.store.setStoredSummaries({
        resumable: null,
        completedSnapshot: null,
        unsupportedVersion: loadRes.version
      });
      return loadRes;
    }

    if (loadRes.status !== 'SUCCESS') {
      this.refreshStoredSummaries();
      return loadRes;
    }

    this.hydrateValidatedSnapshot(loadRes.snapshot, loadRes.durable);
    this.refreshStoredSummaries();
    return loadRes;
  }

  /**
   * Atomically hydrates `engine`, `diceService`, and `store` from a validated `PersistedGameV2` snapshot.
   */
  hydrateValidatedSnapshot(snapshot: PersistedGameV2, durable: boolean): void {
    if (!ALLOW_ADVANTAGE && snapshot.configuration.gameMode !== 'classic') {
      throw new Error('This match requires Personal Edition.');
    }
    const cfg = cloneMatchConfiguration({
      ...snapshot.configuration,
      careerEdition: snapshot.configuration.careerEdition ??
        (snapshot.engine.phase !== 'GAME_OVER' && durable && this.career.supported ? CURRENT_CAREER_EDITION : undefined)
    });
    this.applyDiceConfiguration(cfg);

    // Reset diagnostic dice roll buffer before restoring match turn history
    this.diceService.resetHistory();

    const hydratedPlayers = snapshot.engine.players.map(p => ({
      id: p.id,
      name: p.name.trim(),
      color: p.color,
      type: p.type,
      tokens: [...p.tokens],
      finished: p.finished,
      captured: p.captured ?? 0,
      ...(p.status !== undefined ? { status: p.status } : {})
    }));
    const hydratedHistory = snapshot.engine.history.map(entry => ({ ...entry }));
    const hydratedRanking = [...snapshot.engine.ranking];
    const hydratedDice = snapshot.engine.phase === 'SELECTING_TOKEN' ? snapshot.engine.dice : null;

    this.engine.players = hydratedPlayers;
    this.engine.currentPlayerIndex = snapshot.engine.currentPlayerIndex;
    this.engine.history = hydratedHistory;
    this.engine.ranking = hydratedRanking;
    this.engine.phase = snapshot.engine.phase;
    this.engine.dice = hydratedDice;
    this.engine.consecutiveSixes = snapshot.engine.consecutiveSixes;
    this.engine.maxConsecutiveSixes = cfg.maxConsecutiveSixes;
    this.engine.extraTurnOnCapture = cfg.extraTurnOnCapture;
    this.engine.ruleset = cfg.ruleset ?? LEGACY_RULESET;
    this.engine.boardId = cfg.boardId ?? 'classic-square';
    this.engine.boardVersion = cfg.boardVersion ?? 1;
    this.engine.accounting = snapshot.engine.accounting?.map(seat => ({ ...seat })) ?? [];
    this.engine.stats = snapshot.engine.stats
      ? { ...snapshot.engine.stats }
      : {
          totalRolls: hydratedHistory.length,
          totalMoves: hydratedHistory.length,
          totalCaptures: hydratedPlayers.reduce((sum, p) => sum + p.captured, 0),
          totalSixes: hydratedHistory.filter(h => h.dice === 6).length
        };

    // Populate diagnostic dice history from restored bounded turn history so recent rolls remain inspectable
    this.diceService.history = hydratedHistory.map(h => h.dice);
    this.diceService.totalRolls = this.engine.stats.totalRolls;

    this.store.activateSession({
      sessionId: snapshot.sessionId,
      revision: snapshot.revision,
      configuration: cfg,
      createdAt: snapshot.metadata.createdAt,
      updatedAt: snapshot.metadata.updatedAt,
      completedAt: snapshot.metadata.completedAt,
      lifecycle: snapshot.engine.phase === 'GAME_OVER' ? 'COMPLETED' : 'ACTIVE',
      durable,
      pendingRoll: snapshot.engine.pendingRoll ?? null
    });
  }

  /**
   * Records an authoritative generated dice roll immediately BEFORE animation begins (`P02.3 §5` & `P02.8 §3`)
   * so closing or reloading mid-animation resolves the exact roll rather than enabling reroll exploitation.
   */
  recordPendingRoll(
    checkpoint: PendingRollCheckpoint,
    diceDisplayByPlayer: ReadonlyMap<number, number>
  ): SaveSessionResult {
    this.store.setPendingRoll(checkpoint);
    return this.saveCheckpoint(diceDisplayByPlayer);
  }

  clearPendingRoll(): void {
    this.store.setPendingRoll(null);
  }

  /**
   * Persists a validated V2 checkpoint if and only if the Valid Session Write Guard (`P02.2 §4`) passes.
   */
  saveCheckpoint(
    diceDisplayByPlayer: ReadonlyMap<number, number>,
    options?: {
      allowOverwriteExternal?: boolean;
      syncRuleOverrides?: { difficulty?: Difficulty; maxConsecutiveSixes?: number };
    }
  ): SaveSessionResult {
    const lifecycle = this.store.lifecycle();
    const sessionId = this.store.sessionId();
    if (
      !sessionId ||
      lifecycle === 'NONE' ||
      lifecycle === 'CONFIGURING' ||
      lifecycle === 'DISCARDED' ||
      !isSupportedPlayerCount(this.engine.players.length)
    ) {
      return {
        ok: false,
        reason: 'INVALID_SESSION_GUARD',
        detail: 'NO_ACTIVE_INITIALIZED_SESSION',
        durable: false,
        mode: this.persistence.storageHealth().mode
      };
    }

    if (options?.syncRuleOverrides && lifecycle !== 'COMPLETED') {
      this.store.updateActiveConfiguration(options.syncRuleOverrides);
    }

    const config = this.store.configuration();
    if (!config) {
      return {
        ok: false,
        reason: 'INVALID_SESSION_GUARD',
        detail: 'MISSING_SESSION_CONFIGURATION',
        durable: false,
        mode: this.persistence.storageHealth().mode
      };
    }

    // Normalize transient phases (`ROLLING`, `MOVING`, `RESOLVING_TURN`) to stable persisted phases (`P02.3 §5`)
    const stablePhase: StableEnginePhase =
      this.engine.phase === 'SELECTING_TOKEN' || this.engine.phase === 'GAME_OVER'
        ? this.engine.phase
        : 'WAITING_FOR_ROLL';

    const pendingRoll = stablePhase === 'WAITING_FOR_ROLL' ? this.store.pendingRoll() : null;
    const previousRevision = this.store.revision();
    const candidateRevision = previousRevision + 1;
    const now = Math.max(this.store.createdAt(), Date.now());
    const completedAt =
      stablePhase === 'GAME_OVER' ? (this.store.completedAt() ?? now) : undefined;

    const snapshot: PersistedGameV2 = {
      version: 2,
      sessionId,
      revision: candidateRevision,
      lastWriterTabId: this.tabId,
      metadata: {
        createdAt: this.store.createdAt() || now,
        updatedAt: now,
        ...(completedAt !== undefined ? { completedAt } : {})
      },
      configuration: config,
      engine: {
        players: this.engine.players.map(p => ({
          ...p,
          tokens: [...p.tokens],
          captured: p.captured ?? 0
        })),
        currentPlayerIndex: this.engine.currentPlayerIndex,
        phase: stablePhase,
        dice: stablePhase === 'SELECTING_TOKEN' ? this.engine.dice : null,
        consecutiveSixes: this.engine.consecutiveSixes,
        ranking: [...this.engine.ranking],
        history: this.engine.history,
        ...(pendingRoll ? { pendingRoll } : {}),
        stats: { ...this.engine.stats },
        ...(this.engine.accounting.length ? { accounting: this.engine.accounting.map(seat => ({ ...seat })) } : {})
      },
      presentation: {
        diceDisplayByPlayer: [...diceDisplayByPlayer.entries()]
      }
    };

    const result = this.persistence.saveValidatedSession(snapshot, {
      allowOverwriteExternal: options?.allowOverwriteExternal,
      hadPriorDurableSaveForSession: this.store.hadDurableWrite(),
      expectedBaseRevision: previousRevision,
      tabId: this.tabId
    });

    if (!result.ok) {
      this.store.recordFailedSave(result.mode);
      if (result.reason === 'CONFLICT_DETECTED') {
        const inspected = this.persistence.inspectStoredSnapshot();
        const remoteRev =
          inspected.resumable?.revision ?? inspected.completedSnapshot?.revision ?? null;
        this.store.setMultiTabConflict({
          kind: result.detail === 'EXTERNAL_DISCARD' ? 'EXTERNAL_DISCARD' : 'STALE_WRITE_BLOCKED',
          sessionId,
          localRevision: previousRevision,
          remoteRevision: remoteRev,
          detectedAt: Date.now(),
          message:
            result.detail === 'EXTERNAL_DISCARD'
              ? 'This match was discarded in another browser tab. Saving was paused to prevent restoring a deleted game.'
              : 'This match was updated in another browser tab. Sync the latest turn or take over saving in this tab.'
        });
      }
      return result;
    }

    if (stablePhase === 'GAME_OVER') {
      this.store.markCompleted(completedAt ?? now);
    }

    this.store.recordCommittedRevision({
      revision: candidateRevision,
      updatedAt: now,
      completedAt,
      durable: result.durable,
      mode: result.mode
    });
    this.store.setMultiTabConflict(null);
    this.refreshStoredSummaries();

    if (result.durable) {
      this.postSyncMessage({
        type: 'SESSION_UPDATED',
        tabId: this.tabId,
        sessionId,
        revision: candidateRevision,
        timestamp: now
      });
    }

    return result;
  }

  /**
   * Pauses an active session on Save & Exit (`P02.3 §3`), recording durability and refreshing Home summary.
   */
  pauseSession(
    diceDisplayByPlayer: ReadonlyMap<number, number>,
    syncRuleOverrides?: { difficulty?: Difficulty; maxConsecutiveSixes?: number }
  ): SaveSessionResult {
    const saveRes = this.saveCheckpoint(diceDisplayByPlayer, { syncRuleOverrides });
    this.store.markPaused();
    this.refreshStoredSummaries();
    return saveRes;
  }

  /**
   * Explicitly discards any saved match or unsupported future save and resets histories (`P02.6 §2`).
   */
  discardSession(): void {
    this.refreshStoredSummaries();
    if (this.hasPendingCareerCompletion()) return;
    const prevSessionId = this.store.sessionId() ?? undefined;
    const clearRes = this.persistence.clear();
    this.diceService.resetHistory();
    this.engine.resetHistory();
    this.store.markDiscarded();
    this.refreshStoredSummaries();
    if (clearRes.durable) {
      this.postSyncMessage({
        type: 'SESSION_DISCARDED',
        tabId: this.tabId,
        sessionId: prevSessionId,
        timestamp: Date.now()
      });
    }
  }

  /**
   * Authorized mid-match gameplay rule update (`P02.2 §3`).
   */
  updateActiveMatchConsecutiveSixes(
    limit: number,
    diceDisplayByPlayer: ReadonlyMap<number, number>
  ): SaveSessionResult | null {
    if (this.store.lifecycle() !== 'ACTIVE') return null;
    this.engine.maxConsecutiveSixes = limit;
    this.store.updateActiveConfiguration({ maxConsecutiveSixes: limit });
    return this.saveCheckpoint(diceDisplayByPlayer);
  }

  updateActiveMatchDifficulty(
    difficulty: Difficulty,
    diceDisplayByPlayer: ReadonlyMap<number, number>
  ): SaveSessionResult | null {
    if (this.store.lifecycle() !== 'ACTIVE') return null;
    this.store.updateActiveConfiguration({ difficulty });
    return this.saveCheckpoint(diceDisplayByPlayer);
  }

  /**
   * Explicit user-authorized takeover when another tab updated or discarded the match (`P02.8 §5`).
   */
  takeOverSession(diceDisplayByPlayer: ReadonlyMap<number, number>): SaveSessionResult {
    this.refreshStoredSummaries();
    const inspected = this.persistence.inspectStoredSnapshot();
    if (this.hasPendingCareerCompletion() || inspected.completedSnapshot?.sessionId === this.store.sessionId()) {
      return { ok: false, reason: 'CONFLICT_DETECTED', detail: 'COMPLETED_CHECKPOINT_PROTECTED',
        durable: false, mode: this.persistence.storageHealth().mode };
    }
    const remoteRev = inspected.resumable?.revision ?? inspected.completedSnapshot?.revision ?? 0;
    if (remoteRev > this.store.revision()) {
      this.store.recordCommittedRevision({
        revision: remoteRev,
        updatedAt: Date.now(),
        durable: this.persistence.storageHealth().durable,
        mode: this.persistence.storageHealth().mode
      });
    }
    return this.saveCheckpoint(diceDisplayByPlayer, { allowOverwriteExternal: true });
  }

  /**
   * Inspects durable storage when another tab emits a `storage` / `BroadcastChannel` event or when
   * returning to foreground (`visibilitychange` / `pageshow`).
   */
  handleExternalStorageCheck(): void {
    this.refreshStoredSummaries();
    const activeSessionId = this.store.sessionId();
    const lifecycle = this.store.lifecycle();
    if (!activeSessionId || (lifecycle !== 'ACTIVE' && lifecycle !== 'PAUSED')) {
      return;
    }

    const durablePeek = this.persistence.storage.peekDurableItem(SAVE_STORAGE_KEY);
    if (!durablePeek.ok) return;

    if (durablePeek.value === null) {
      if (this.store.hadDurableWrite()) {
        this.store.setMultiTabConflict({
          kind: 'EXTERNAL_DISCARD',
          sessionId: activeSessionId,
          localRevision: this.store.revision(),
          remoteRevision: null,
          detectedAt: Date.now(),
          message:
            'This match was discarded in another browser tab. Take over to keep playing here, or return Home.'
        });
      }
      return;
    }

    try {
      const parsed = JSON.parse(durablePeek.value) as {
        sessionId?: unknown;
        revision?: unknown;
        lastWriterTabId?: unknown;
      };
      if (parsed.lastWriterTabId === this.tabId) return;

      if (
        typeof parsed.sessionId === 'string' &&
        parsed.sessionId === activeSessionId &&
        typeof parsed.revision === 'number' &&
        parsed.revision > this.store.revision()
      ) {
        this.store.setMultiTabConflict({
          kind: 'EXTERNAL_UPDATE',
          sessionId: activeSessionId,
          localRevision: this.store.revision(),
          remoteRevision: parsed.revision,
          detectedAt: Date.now(),
          message:
            'Newer match progress was saved in another tab. Sync the latest state or take over from this tab.'
        });
      } else if (
        this.store.hadDurableWrite() &&
        typeof parsed.sessionId === 'string' &&
        parsed.sessionId !== activeSessionId
      ) {
        this.store.setMultiTabConflict({
          kind: 'EXTERNAL_UPDATE',
          sessionId: activeSessionId,
          localRevision: this.store.revision(),
          remoteRevision: typeof parsed.revision === 'number' ? parsed.revision : null,
          detectedAt: Date.now(),
          message:
            'Another match was started in a different browser tab. Sync to load that match or take over here.'
        });
      }
    } catch {
      // Ignore malformed external payload
    }
  }

  applyDiceConfiguration(config: MatchConfiguration): void {
    if (!ALLOW_ADVANTAGE || config.gameMode === 'classic') {
      this.diceService.setPreset('fair');
      return;
    }
    if (config.advantagePreset === 'custom' && config.customProbabilities) {
      this.diceService.setCustomSixPercentages(
        config.customProbabilities.blueGreenSixPercent,
        config.customProbabilities.redYellowSixPercent
      );
      return;
    }
    this.diceService.setPreset(config.advantagePreset === 'mild' ? 'mild' : 'strong');
  }

  captureEngineSnapshot(): GameEngineSnapshot {
    const stablePhase: StableEnginePhase =
      this.engine.phase === 'SELECTING_TOKEN' || this.engine.phase === 'GAME_OVER'
        ? this.engine.phase
        : 'WAITING_FOR_ROLL';
    return {
      players: this.engine.players.map(p => ({ ...p, tokens: [...p.tokens] })),
      currentPlayerIndex: this.engine.currentPlayerIndex,
      phase: stablePhase,
      dice: stablePhase === 'SELECTING_TOKEN' ? this.engine.dice : null,
      consecutiveSixes: this.engine.consecutiveSixes,
      ranking: [...this.engine.ranking],
      history: this.engine.history,
      pendingRoll: this.store.pendingRoll(),
      stats: { ...this.engine.stats },
        ...(this.engine.accounting.length ? { accounting: this.engine.accounting.map(seat => ({ ...seat })) } : {})
    };
  }

  private initCrossTabSync(): void {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.storageListener = (event: StorageEvent) => {
        if (event.key === PREFS_STORAGE_KEY || event.key === null) {
          this.preferences.syncFromExternalStorage();
        }
        if (event.key === SAVE_STORAGE_KEY || event.key === null) {
          this.handleExternalStorageCheck();
        }
      };
      window.addEventListener('storage', this.storageListener);
    }

    const isRealBrowserRuntime =
      typeof window !== 'undefined' &&
      typeof BroadcastChannel !== 'undefined' &&
      typeof (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node !==
        'string';

    if (isRealBrowserRuntime) {
      try {
        this.broadcastChannel = new BroadcastChannel(SESSION_SYNC_CHANNEL);
        this.broadcastChannel.onmessage = (ev: MessageEvent<SessionSyncMessage>) => {
          const msg = ev?.data;
          if (!msg || typeof msg !== 'object' || msg.tabId === this.tabId) return;
          if (msg.type === 'PREFERENCES_UPDATED') {
            this.preferences.syncFromExternalStorage();
          } else {
            this.handleExternalStorageCheck();
          }
        };
      } catch {
        this.broadcastChannel = null;
      }
    }
  }

  private teardownCrossTabSync(): void {
    if (this.storageListener && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.storageListener);
      this.storageListener = null;
    }
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close();
      } catch {
        // Ignore close error
      }
      this.broadcastChannel = null;
    }
  }

  private postSyncMessage(message: SessionSyncMessage): void {
    if (!this.broadcastChannel) return;
    try {
      this.broadcastChannel.postMessage(message);
    } catch {
      // Ignore broadcast channel errors
    }
  }
}
