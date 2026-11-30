import { describe, expect, it } from 'vitest';
import { PersistedGameV2, SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';
import { PREFS_STORAGE_KEY } from '../../../app/core/models/preferences.models';
import { MatchConfiguration } from '../../../app/core/models/session.models';
import { BrowserStorageAdapter } from '../../../app/core/persistence/browser-storage.adapter';
import { MemoryStorageAdapter } from '../../../app/core/persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../../../app/core/persistence/resilient-storage.adapter';
import { DiceProbabilityService } from '../../../app/core/services/dice.service';
import { GameEngineService } from '../../../app/core/services/game-engine.service';
import { GamePersistenceService } from '../../../app/core/services/game-persistence.service';
import { PreferencesService } from '../../../app/core/services/preferences.service';
import { GameSessionFacade } from '../../../app/core/state/game-session.facade';
import { GameSessionStore } from '../../../app/core/state/game-session.store';
import { CAREER_BACKEND, CareerService } from '../../../app/core/career/career.service';
import { Injector } from '@angular/core';

interface IsolatedTabContext {
  facade: GameSessionFacade;
  store: GameSessionStore;
  engine: GameEngineService;
  prefs: PreferencesService;
  persistence: GamePersistenceService;
}

function createIsolatedTab(sharedStorage: Storage, careerAvailable = false): IsolatedTabContext {
  const injector = Injector.create({
    providers: [
      { provide: BrowserStorageAdapter, useFactory: () => new BrowserStorageAdapter(() => sharedStorage) },
      { provide: MemoryStorageAdapter, useClass: MemoryStorageAdapter },
      {
        provide: ResilientStorageAdapter,
        useFactory: (primary: BrowserStorageAdapter, fallback: MemoryStorageAdapter) =>
          new ResilientStorageAdapter(primary, fallback),
        deps: [BrowserStorageAdapter, MemoryStorageAdapter]
      },
      {
        provide: GamePersistenceService,
        useFactory: (s: ResilientStorageAdapter) => new GamePersistenceService(s),
        deps: [ResilientStorageAdapter]
      },
      {
        provide: PreferencesService,
        useFactory: (s: ResilientStorageAdapter) => new PreferencesService(s),
        deps: [ResilientStorageAdapter]
      },
      { provide: DiceProbabilityService, useClass: DiceProbabilityService },
      { provide: GameEngineService, useClass: GameEngineService },
      { provide: GameSessionStore, useClass: GameSessionStore },
      ...(careerAvailable ? [{ provide: CAREER_BACKEND, useValue: { transact: () => {
        throw new Error('A memory-only board should never write a Career result.');
      } } }] : []),
      { provide: CareerService, useClass: CareerService },
      { provide: GameSessionFacade, useClass: GameSessionFacade }
    ]
  });

  return {
    facade: injector.get(GameSessionFacade),
    store: injector.get(GameSessionStore),
    engine: injector.get(GameEngineService),
    prefs: injector.get(PreferencesService),
    persistence: injector.get(GamePersistenceService)
  };
}

const MATCH_CFG: MatchConfiguration = {
  players: [
    { id: 1, name: 'TabPlayer1', color: 'red', type: 'human' },
    { id: 2, name: 'TabPlayer2', color: 'yellow', type: 'human' }
  ],
  gameMode: 'classic',
  advantagePreset: 'strong',
  difficulty: 'medium',
  maxConsecutiveSixes: 3,
  extraTurnOnCapture: true
};

describe('P02.8 §5 — Multi-Tab Persistence Conflict Detection, Discard Anti-Resurrection & Sync/Takeover', () => {
  it('lets a game complete and replay after the first checkpoint falls back to memory', () => {
    const storage: Storage = {
      length: 0, clear() {}, key: () => null, getItem: () => null,
      setItem() { throw new DOMException('Simulated quota exhaustion', 'QuotaExceededError'); },
      removeItem() {}
    };
    const tab = createIsolatedTab(storage, true);
    expect(tab.facade.createAndStartSession(MATCH_CFG)).toMatchObject({ ok: true, mode: 'memory-only' });
    expect(tab.store.configuration()?.careerEdition).toBeUndefined();
    const finish = tab.engine.route.finish;
    tab.engine.players[0].tokens = [finish, finish, finish, finish - 1];
    tab.engine.players[0].finished = 3;
    tab.engine.evaluateRoll(1);
    const move = tab.engine.move(3, 1, 'automatic');
    tab.engine.resolveTurn(1, move.captures, move.finished);
    expect(tab.facade.saveCheckpoint(new Map()).ok).toBe(true);
    expect(tab.facade.hasPendingCareerCompletion()).toBe(false);
    const id = tab.store.sessionId();
    expect(tab.facade.replaySession().started).toBe(true);
    expect(tab.store.sessionId()).not.toBe(id);
    tab.facade.ngOnDestroy();
  });

  it('does not let a stale active tab take over a finalized checkpoint', () => {
    localStorage.clear();
    const tabA = createIsolatedTab(localStorage);
    const tabB = createIsolatedTab(localStorage);
    expect(tabA.facade.createAndStartSession(MATCH_CFG).ok).toBe(true);
    expect(tabB.facade.restoreSessionFromStorage().status).toBe('SUCCESS');
    const finish = tabA.engine.route.finish;
    tabA.engine.players[0].tokens = [finish, finish, finish, finish - 1];
    tabA.engine.players[0].finished = 3;
    tabA.engine.evaluateRoll(1);
    const move = tabA.engine.move(3, 1, 'automatic');
    tabA.engine.resolveTurn(1, move.captures, move.finished);
    expect(tabA.facade.saveCheckpoint(new Map()).ok).toBe(true);
    const final = localStorage.getItem(SAVE_STORAGE_KEY);
    expect(JSON.parse(final!).engine.phase).toBe('GAME_OVER');
    expect(tabB.facade.takeOverSession(new Map())).toMatchObject({
      ok: false, reason: 'CONFLICT_DETECTED', detail: 'COMPLETED_CHECKPOINT_PROTECTED'
    });
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(final);
    tabA.facade.ngOnDestroy();
    tabB.facade.ngOnDestroy();
  });

  it('blocks Tab B stale writes when Tab A saves a newer revision, and allows Sync Latest or explicit Takeover', () => {
    localStorage.clear();
    const tabA = createIsolatedTab(localStorage);
    const tabB = createIsolatedTab(localStorage);

    // Tab A starts match (revision 1)
    expect(tabA.facade.createAndStartSession(MATCH_CFG).ok).toBe(true);
    const sessionId = tabA.store.sessionId()!;

    // Tab B resumes the exact same match (revision 1)
    const resumeB = tabB.facade.restoreSessionFromStorage();
    expect(resumeB.status).toBe('SUCCESS');
    expect(tabB.store.sessionId()).toBe(sessionId);
    expect(tabB.store.revision()).toBe(1);

    // Tab A advances match and saves revision 2
    tabA.engine.players[0].tokens[0] = 6;
    const saveA = tabA.facade.saveCheckpoint(new Map([[1, 6]]));
    expect(saveA.ok && saveA.revision === 2).toBe(true);

    // Tab B (still holding stale revision 1) attempts a checkpoint save -> MUST BE BLOCKED!
    tabB.engine.players[0].tokens[0] = 0;
    const staleSaveB = tabB.facade.saveCheckpoint(new Map([[1, 1]]));
    expect(staleSaveB.ok).toBe(false);
    if (!staleSaveB.ok) {
      expect(staleSaveB.reason).toBe('CONFLICT_DETECTED');
      expect(staleSaveB.detail).toBe('REMOTE_REVISION_NEWER');
    }
    expect(tabB.store.multiTabConflict()?.kind).toBe('STALE_WRITE_BLOCKED');

    // Durable storage still holds Tab A's authoritative token position (6) at revision 2!
    const storedAfterBlock = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    expect(storedAfterBlock.revision).toBe(2);
    expect(storedAfterBlock.engine.players[0].tokens[0]).toBe(6);

    // Tab B chooses "Sync Latest" -> hydrates Tab A's revision 2 cleanly!
    const synced = tabB.facade.restoreSessionFromStorage();
    expect(synced.status).toBe('SUCCESS');
    expect(tabB.store.revision()).toBe(2);
    expect(tabB.engine.players[0].tokens[0]).toBe(6);
    expect(tabB.store.multiTabConflict()).toBeNull();

    tabA.facade.ngOnDestroy();
    tabB.facade.ngOnDestroy();
  });

  it('prevents Tab B from resurrecting a match discarded by Tab A, while allowing explicit Takeover or preference sync', () => {
    localStorage.clear();
    const tabA = createIsolatedTab(localStorage);
    const tabB = createIsolatedTab(localStorage);

    tabA.facade.createAndStartSession(MATCH_CFG);
    tabB.facade.restoreSessionFromStorage();

    // Tab A discards the match!
    tabA.facade.discardSession();
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // Tab B attempts an automatic checkpoint save -> MUST BE BLOCKED (EXTERNAL_DISCARD)!
    const blockedResurrect = tabB.facade.saveCheckpoint(new Map());
    expect(blockedResurrect.ok).toBe(false);
    if (!blockedResurrect.ok) {
      expect(blockedResurrect.detail).toBe('EXTERNAL_DISCARD');
    }
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(tabB.store.multiTabConflict()?.kind).toBe('EXTERNAL_DISCARD');

    // Explicit user-authorized Takeover on Tab B intentionally persists Tab B's session
    const takeover = tabB.facade.takeOverSession(new Map());
    expect(takeover.ok).toBe(true);
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    // Cross-tab preference update in Tab A syncs cleanly into Tab B without affecting Tab B's match
    tabA.prefs.updateTheme('dark');
    window.dispatchEvent(new StorageEvent('storage', { key: PREFS_STORAGE_KEY }));
    expect(tabB.prefs.theme()).toBe('dark');

    tabA.facade.ngOnDestroy();
    tabB.facade.ngOnDestroy();
  });
});
