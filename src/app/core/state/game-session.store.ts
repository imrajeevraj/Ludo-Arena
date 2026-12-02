import { Injectable, computed, signal } from '@angular/core';
import { PersistedGameV2 } from '../models/persistence.models';
import {
  GameEngineSnapshot,
  GameSessionState,
  MatchConfiguration,
  MultiTabConflict,
  PendingRollCheckpoint,
  ResumableMatchSummary,
  SessionLifecycle
} from '../models/session.models';
import { StorageMode } from '../models/storage.models';

export interface SaveStatusSnapshot {
  ok: boolean;
  durable: boolean;
  mode: StorageMode;
  revision: number;
  timestamp: number;
}

export function cloneMatchConfiguration(config: MatchConfiguration): MatchConfiguration {
  const frozenPlayers = Object.freeze(
    config.players.map(p =>
      Object.freeze({
        id: p.id,
        name: p.name,
        color: p.color,
        type: p.type,
        ...(p.difficulty !== undefined ? { difficulty: p.difficulty } : {})
      })
    )
  );
  const frozenCustom = config.customProbabilities
    ? Object.freeze({
        blueGreenSixPercent: config.customProbabilities.blueGreenSixPercent,
        redYellowSixPercent: config.customProbabilities.redYellowSixPercent
      })
    : undefined;
  return Object.freeze({
    players: frozenPlayers,
    ...(config.boardId ? { boardId: config.boardId, boardVersion: config.boardVersion } : {}),
    ...(config.careerEdition ? { careerEdition: config.careerEdition } : {}),
    ...(config.careerHardAi !== undefined ? { careerHardAi: config.careerHardAi } : {}),
    ...(config.profileIds ? { profileIds: Object.freeze([...config.profileIds]) } : {}),
    ...(config.ruleset ? { ruleset: config.ruleset } : {}),
    gameMode: config.gameMode,
    advantagePreset: config.advantagePreset,
    difficulty: config.difficulty,
    maxConsecutiveSixes: config.maxConsecutiveSixes,
    extraTurnOnCapture: config.extraTurnOnCapture,
    ...(frozenCustom ? { customProbabilities: frozenCustom } : {})
  });
}

/**
 * Centralized reactive game-session store using Angular Signals (P02.4).
 *
 * Keeps session lifecycle (`NONE | CONFIGURING | ACTIVE | PAUSED | COMPLETED | DISCARDED`),
 * immutable `MatchConfiguration`, concurrency revision metadata, resumable match summary,
 * and multi-tab conflict signals cleanly separated from presentation state and from the
 * authoritative `GameEngine` rule engine.
 */
@Injectable({ providedIn: 'root' })
export class GameSessionStore {
  private readonly sessionIdSignal = signal<string | null>(null);
  private readonly revisionSignal = signal<number>(0);
  private readonly lifecycleSignal = signal<SessionLifecycle>('NONE');
  private readonly configurationSignal = signal<MatchConfiguration | null>(null);
  private readonly createdAtSignal = signal<number>(0);
  private readonly updatedAtSignal = signal<number>(0);
  private readonly completedAtSignal = signal<number | undefined>(undefined);
  private readonly pendingRollSignal = signal<PendingRollCheckpoint | null>(null);
  private readonly hadDurableWriteSignal = signal<boolean>(false);
  private readonly resumableSummarySignal = signal<ResumableMatchSummary | null>(null);
  private readonly completedSnapshotSignal = signal<PersistedGameV2 | null>(null);
  readonly hasEditionIncompatibleSave = signal(false);
  private readonly unsupportedSaveVersionSignal = signal<number | null>(null);
  private readonly multiTabConflictSignal = signal<MultiTabConflict | null>(null);
  private readonly saveStatusSignal = signal<SaveStatusSnapshot | null>(null);

  readonly sessionId = this.sessionIdSignal.asReadonly();
  readonly revision = this.revisionSignal.asReadonly();
  readonly lifecycle = this.lifecycleSignal.asReadonly();
  readonly configuration = computed<MatchConfiguration | null>(() => {
    const cfg = this.configurationSignal();
    return cfg ? cloneMatchConfiguration(cfg) : null;
  });
  readonly createdAt = this.createdAtSignal.asReadonly();
  readonly updatedAt = this.updatedAtSignal.asReadonly();
  readonly completedAt = this.completedAtSignal.asReadonly();
  readonly pendingRoll = this.pendingRollSignal.asReadonly();
  readonly hadDurableWrite = this.hadDurableWriteSignal.asReadonly();
  readonly resumableSummary = this.resumableSummarySignal.asReadonly();
  readonly completedSnapshot = this.completedSnapshotSignal.asReadonly();
  readonly unsupportedSaveVersion = this.unsupportedSaveVersionSignal.asReadonly();
  readonly multiTabConflict = this.multiTabConflictSignal.asReadonly();
  readonly saveStatus = this.saveStatusSignal.asReadonly();

  readonly hasResumableMatch = computed<boolean>(() => this.resumableSummarySignal() !== null);
  readonly hasCompletedMatch = computed<boolean>(() => this.completedSnapshotSignal() !== null);

  enterConfiguring(): void {
    const current = this.lifecycleSignal();
    if (current === 'NONE' || current === 'PAUSED' || current === 'COMPLETED' || current === 'DISCARDED') {
      this.lifecycleSignal.set('CONFIGURING');
    }
  }

  activateSession(params: {
    sessionId: string;
    revision: number;
    configuration: MatchConfiguration;
    createdAt: number;
    updatedAt: number;
    completedAt?: number;
    lifecycle: 'ACTIVE' | 'COMPLETED';
    durable: boolean;
    pendingRoll?: PendingRollCheckpoint | null;
  }): void {
    this.sessionIdSignal.set(params.sessionId);
    this.revisionSignal.set(params.revision);
    this.configurationSignal.set(cloneMatchConfiguration(params.configuration));
    this.createdAtSignal.set(params.createdAt);
    this.updatedAtSignal.set(params.updatedAt);
    this.completedAtSignal.set(params.completedAt);
    this.lifecycleSignal.set(params.lifecycle);
    this.pendingRollSignal.set(params.pendingRoll ? { ...params.pendingRoll } : null);
    this.hadDurableWriteSignal.set(params.durable);
    this.multiTabConflictSignal.set(null);
    this.unsupportedSaveVersionSignal.set(null);
  }

  markPaused(): void {
    if (this.lifecycleSignal() === 'ACTIVE') {
      this.lifecycleSignal.set('PAUSED');
    }
  }

  markCompleted(completedAt: number): void {
    this.lifecycleSignal.set('COMPLETED');
    this.completedAtSignal.set(completedAt);
    this.updatedAtSignal.set(completedAt);
    this.pendingRollSignal.set(null);
  }

  markDiscarded(): void {
    this.sessionIdSignal.set(null);
    this.revisionSignal.set(0);
    this.lifecycleSignal.set('DISCARDED');
    this.pendingRollSignal.set(null);
    this.hadDurableWriteSignal.set(false);
    this.resumableSummarySignal.set(null);
    this.completedSnapshotSignal.set(null);
    this.unsupportedSaveVersionSignal.set(null);
    this.multiTabConflictSignal.set(null);
  }

  setPendingRoll(checkpoint: PendingRollCheckpoint | null): void {
    this.pendingRollSignal.set(checkpoint ? { ...checkpoint } : null);
  }

  excludeFromCareer(): void {
    const config = this.configurationSignal();
    if (config) this.configurationSignal.set(cloneMatchConfiguration({
      ...config, careerEdition: undefined, careerHardAi: undefined
    }));
  }

  updateActiveConfiguration(patch: {
    difficulty?: MatchConfiguration['difficulty'];
    maxConsecutiveSixes?: number;
  }): void {
    const current = this.configurationSignal();
    if (!current) return;
    const next: MatchConfiguration = {
      ...cloneMatchConfiguration(current),
      ...(patch.difficulty !== undefined ? { difficulty: patch.difficulty } : {}),
      ...(current.careerHardAi && patch.difficulty && patch.difficulty !== 'hard' ? { careerHardAi: false } : {}),
      ...(patch.maxConsecutiveSixes !== undefined
        ? { maxConsecutiveSixes: patch.maxConsecutiveSixes }
        : {})
    };
    this.configurationSignal.set(next);
  }

  recordCommittedRevision(params: {
    revision: number;
    updatedAt: number;
    completedAt?: number;
    durable: boolean;
    mode: StorageMode;
  }): void {
    this.revisionSignal.set(params.revision);
    this.updatedAtSignal.set(params.updatedAt);
    if (params.completedAt !== undefined) {
      this.completedAtSignal.set(params.completedAt);
    }
    if (params.durable) {
      this.hadDurableWriteSignal.set(true);
    }
    this.saveStatusSignal.set({
      ok: true,
      durable: params.durable,
      mode: params.mode,
      revision: params.revision,
      timestamp: params.updatedAt
    });
  }

  recordFailedSave(mode: StorageMode): void {
    this.saveStatusSignal.set({
      ok: false,
      durable: false,
      mode,
      revision: this.revisionSignal(),
      timestamp: Date.now()
    });
  }

  setStoredSummaries(params: {
    resumable: ResumableMatchSummary | null;
    completedSnapshot: PersistedGameV2 | null;
    unsupportedVersion: number | null;
  }): void {
    this.resumableSummarySignal.set(params.resumable ? { ...params.resumable } : null);
    this.completedSnapshotSignal.set(params.completedSnapshot);
    this.unsupportedSaveVersionSignal.set(params.unsupportedVersion);
  }

  setMultiTabConflict(conflict: MultiTabConflict | null): void {
    this.multiTabConflictSignal.set(conflict ? { ...conflict } : null);
  }

  /**
   * Derives a complete `GameSessionState` view combining store metadata with an authoritative engine snapshot.
   */
  buildSessionState(engineSnapshot: GameEngineSnapshot): GameSessionState | null {
    const sessionId = this.sessionIdSignal();
    const config = this.configurationSignal();
    if (!sessionId || !config) return null;
    const completedAt = this.completedAtSignal();
    return {
      sessionId,
      revision: this.revisionSignal(),
      lifecycle: this.lifecycleSignal(),
      configuration: cloneMatchConfiguration(config),
      engineSnapshot,
      createdAt: this.createdAtSignal(),
      updatedAt: this.updatedAtSignal(),
      ...(completedAt !== undefined ? { completedAt } : {})
    };
  }
}
