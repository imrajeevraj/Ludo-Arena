import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { ALLOW_ADVANTAGE } from '../../edition';
import type { PersistedGameV2 } from '../models/persistence.models';
import type { CareerEdition } from '../models/session.models';
import { NATIVE_KV_DRIVER } from '../platform/platform.models';
import { isNativeAndroidRuntime } from '../platform/platform.service';
import type { CareerBackend } from './career-storage';
import type { CareerAvatar, CareerLedger, CompletedMatch } from './career.models';

export const CURRENT_CAREER_EDITION: CareerEdition = ALLOW_ADVANTAGE ? 'personal' : 'commercial';
export const CAREER_BACKEND = new InjectionToken<CareerBackend>('Career archive transaction backend');

@Injectable({ providedIn: 'root' })
export class CareerService {
  private readonly override = inject(CAREER_BACKEND, { optional: true });
  private readonly driver = inject(NATIVE_KV_DRIVER, { optional: true });
  private readonly native = isNativeAndroidRuntime();
  private backend?: Promise<CareerBackend>;
  private queued = Promise.resolve();
  private readonly recorded = new Set<string>();
  private readonly recording = new Map<string, Promise<void>>();
  private readonly data = signal<CareerLedger | null>(null);
  readonly ledger = this.data.asReadonly();
  readonly supported = Boolean(this.override || this.native || typeof indexedDB !== 'undefined');
  readonly error = signal('');
  readonly recordingCount = signal(0);

  private open(): Promise<CareerBackend> {
    return this.backend ??= (async () => {
      if (this.override) return this.override;
      const storage = await import('./career-storage');
      if (!this.native) return storage.browserCareerBackend(CURRENT_CAREER_EDITION);
      const { createCapacitorKeyValueDriver } = await import('../platform/storage/capacitor-kv.driver');
      const driver = this.driver ?? createCapacitorKeyValueDriver();
      if (!this.driver && driver.backendName !== 'android-durable-checkpoint-fsync') {
        throw new Error('Android career storage requires the durable checkpoint service.');
      }
      return storage.nativeCareerBackend(CURRENT_CAREER_EDITION, driver);
    })().catch(error => {
      this.backend = undefined;
      throw error;
    });
  }

  private update(change?: (ledger: CareerLedger, logic: typeof import('./career-ledger')) => boolean): Promise<CareerLedger> {
    const task = this.queued.then(async () => {
      if (!this.supported) throw new Error('Statistics storage is unavailable on this device.');
      const [backend, logic] = await Promise.all([this.open(), import('./career-ledger')]);
      const ledger = await backend.transact(raw => {
        const state = logic.decodeLedger(raw, CURRENT_CAREER_EDITION);
        const changed = change?.(state, logic);
        return { result: state, ...(changed ? { write: JSON.stringify(state) } : {}) };
      });
      this.data.set(ledger);
      this.error.set('');
      return ledger;
    });
    this.queued = task.then(() => undefined, error => {
      this.error.set(error instanceof Error ? error.message : 'Local statistics could not be saved.');
    });
    return task;
  }

  async refresh(): Promise<void> {
    if (this.supported) await this.update().catch(() => undefined);
  }

  async addProfile(name: string, avatar?: CareerAvatar): Promise<boolean> {
    return this.mutate((ledger, logic) => logic.createProfile(ledger, 'profile-' + crypto.randomUUID(), name, Date.now(), avatar));
  }

  async renameProfile(id: string, name: string, avatar?: CareerAvatar): Promise<boolean> {
    return this.mutate((ledger, logic) => logic.renameProfile(ledger, id, name, avatar));
  }

  async deleteProfile(id: string): Promise<boolean> {
    return this.mutate((ledger, logic) => logic.deleteProfile(ledger, id));
  }

  async resetStatistics(scope: 'all' | 'history' | 'rewards' | 'clear' = 'all'): Promise<boolean> {
    const now = Date.now();
    return this.mutate((ledger, logic) => {
      if (scope === 'history') logic.clearHistory(ledger, now);
      else if (scope === 'rewards') logic.resetProgression(ledger, now);
      else logic.resetLedger(ledger, now, scope === 'clear');
    });
  }

  private async mutate(action: (ledger: CareerLedger, logic: typeof import('./career-ledger')) => void): Promise<boolean> {
    return this.update((ledger, logic) => {
      action(ledger, logic);
      return true;
    }).then(() => true, () => false);
  }

  reward(id: string | null): CompletedMatch | undefined {
    return this.ledger()?.history.find(match => match.id === id);
  }

  requiresCommit(snapshot: PersistedGameV2 | null): boolean {
    return snapshot !== null && snapshot.engine.phase === 'GAME_OVER' &&
      snapshot.configuration.careerEdition === CURRENT_CAREER_EDITION && !this.recorded.has(snapshot.sessionId);
  }

  observeCompletion(snapshot: PersistedGameV2, readCheckpoint: () => Promise<PersistedGameV2 | null>): Promise<void> {
    if (!this.requiresCommit(snapshot)) return Promise.resolve();
    const id = snapshot.sessionId;
    const pending = this.recording.get(id);
    if (pending) return pending;
    const task = (async () => {
      try {
        const durable = await readCheckpoint();
        if (!durable || durable.sessionId !== id || durable.revision < snapshot.revision) {
          throw new Error('The final match checkpoint is awaiting durable storage.');
        }
        await this.update((ledger, logic) => {
          if (ledger.receipts.includes(id)) return false;
          return logic.recordCompletion(ledger, logic.buildRecord(durable, CURRENT_CAREER_EDITION));
        });
        this.recorded.add(id);
      } catch (error) {
        this.error.set(error instanceof Error ? error.message : 'Match statistics could not be recorded.');
      } finally {
        this.recording.delete(id);
        this.recordingCount.set(this.recording.size);
      }
    })();
    this.recording.set(id, task);
    this.recordingCount.set(this.recording.size);
    return task;
  }
}
