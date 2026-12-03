import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { TRADITIONAL_RULESET } from '../engine/board-routes';
import { GameEngine } from '../engine/game-engine';
import type { Player } from '../models/game.models';
import type { PersistedGameV2 } from '../models/persistence.models';
import {
  buildRecord,
  clearHistory,
  createProfile,
  decodeLedger,
  emptyLedger,
  readStreak,
  recordCompletion,
  renameProfile,
  resetProgression
} from './career-ledger';
import { MAX_PROFILES } from './career.models';
import { CAREER_BACKEND, CareerService, CURRENT_CAREER_EDITION } from './career.service';
import { browserCareerBackend } from './career-storage';

interface FakeIdbOptions {
  failOpen?: Error;
  blockOpen?: boolean;
}

function installFakeIndexedDb(options: FakeIdbOptions = {}): Map<string, Map<string, unknown>> {
  const databases = new Map<string, Map<string, unknown>>();

  const fakeIndexedDb = {
    open(name: string) {
      const req: Record<string, unknown> = {
        result: null,
        error: options.failOpen ?? null,
        onupgradeneeded: null,
        onerror: null,
        onblocked: null,
        onsuccess: null
      };

      queueMicrotask(() => {
        if (options.failOpen) {
          (req['onerror'] as (() => void) | null)?.();
          return;
        }
        if (options.blockOpen) {
          (req['onblocked'] as (() => void) | null)?.();
          return;
        }
        const isNew = !databases.has(name);
        const storeData = databases.get(name) ?? new Map<string, unknown>();
        databases.set(name, storeData);

        const db = {
          createObjectStore() {
            return {};
          },
          transaction() {
            let aborted = false;
            const tx: Record<string, unknown> = {
              error: null,
              onabort: null,
              oncomplete: null,
              abort() {
                aborted = true;
                queueMicrotask(() => {
                  (tx['onabort'] as (() => void) | null)?.();
                });
              },
              objectStore() {
                return {
                  get(key: string) {
                    const getReq: Record<string, unknown> = {
                      result: storeData.get(key),
                      onsuccess: null
                    };
                    queueMicrotask(() => {
                      (getReq['onsuccess'] as (() => void) | null)?.();
                      if (!aborted) {
                        queueMicrotask(() => {
                          if (!aborted) {
                            (tx['oncomplete'] as (() => void) | null)?.();
                          }
                        });
                      }
                    });
                    return getReq;
                  },
                  put(value: unknown, key: string) {
                    if (!aborted) {
                      storeData.set(key, value);
                    }
                  }
                };
              }
            };
            return tx;
          }
        };

        req['result'] = db;
        if (isNew) {
          (req['onupgradeneeded'] as (() => void) | null)?.();
        }
        (req['onsuccess'] as (() => void) | null)?.();
      });

      return req;
    }
  };

  Object.defineProperty(globalThis, 'indexedDB', {
    value: fakeIndexedDb,
    configurable: true,
    writable: true
  });

  return databases;
}

function createCompletedSnapshot(
  sessionId: string,
  profileId: string | null,
  edition = CURRENT_CAREER_EDITION
): PersistedGameV2 {
  const players: Player[] = [
    { id: 1, name: 'Aria', color: 'red', type: 'human', tokens: [56, 56, 56, 55], finished: 3, captured: 2 },
    { id: 2, name: 'Bot', color: 'green', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
  ];
  const game = new GameEngine(3, true, TRADITIONAL_RULESET);
  game.start(players);
  game.players[0].tokens = [56, 56, 56, 55];
  game.players[0].finished = 3;
  game.players[0].captured = 2;
  game.evaluateRoll(1);
  const out = game.move(3, 1, 'automatic');
  game.resolveTurn(1, out.captures, out.finished);

  return {
    version: 2,
    sessionId,
    revision: 4,
    metadata: { createdAt: 100, updatedAt: 500, completedAt: 500 },
    configuration: {
      players,
      ruleset: TRADITIONAL_RULESET,
      careerEdition: edition,
      careerHardAi: true,
      profileIds: [profileId, null],
      gameMode: 'classic',
      advantagePreset: 'strong',
      difficulty: 'hard',
      maxConsecutiveSixes: 3,
      extraTurnOnCapture: true
    },
    engine: {
      players: game.players,
      currentPlayerIndex: 0,
      phase: 'GAME_OVER',
      dice: null,
      consecutiveSixes: 0,
      ranking: game.ranking,
      history: game.history,
      stats: game.stats,
      accounting: game.accounting
    },
    presentation: { diceDisplayByPlayer: [] }
  };
}

describe('browserCareerBackend & CareerService full lifecycle', () => {
  const originalIndexedDb = globalThis.indexedDB;

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      value: originalIndexedDb,
      configurable: true,
      writable: true
    });
    TestBed.resetTestingModule();
  });

  it('persists, reads, and aborts transactions cleanly in browserCareerBackend and handles open errors', async () => {
    installFakeIndexedDb();
    const backend = await browserCareerBackend('personal');

    const initial = await backend.transact(raw => ({ result: raw }));
    expect(initial).toBeNull();

    const written = await backend.transact(() => ({
      result: 'ok',
      write: '{"saved":true}'
    }));
    expect(written).toBe('ok');

    const readBack = await backend.transact(raw => ({ result: raw }));
    expect(readBack).toBe('{"saved":true}');

    await expect(
      backend.transact(() => {
        throw new Error('Validation exploded');
      })
    ).rejects.toThrow('Validation exploded');

    // Verify open blocked & open error handling
    installFakeIndexedDb({ blockOpen: true });
    await expect(browserCareerBackend('personal')).rejects.toThrow(
      'Another window is blocking local statistics.'
    );

    installFakeIndexedDb({ failOpen: new Error('IDB quota failure') });
    await expect(browserCareerBackend('personal')).rejects.toThrow('IDB quota failure');
  });

  it('manages profiles, rewards, resets, and concurrent completion commits via CareerService over IndexedDB', async () => {
    installFakeIndexedDb();
    TestBed.configureTestingModule({});
    const service = TestBed.inject(CareerService);

    await service.refresh();
    expect(service.ledger()?.profiles).toEqual([]);

    expect(await service.addProfile('Aria', 'blue')).toBe(true);
    expect(await service.addProfile('   ')).toBe(false); // invalid empty name handled safely

    const profileId = service.ledger()!.profiles[0].id;
    expect(await service.renameProfile(profileId, 'Aria Prime', 'green')).toBe(true);
    expect(service.ledger()!.profiles[0]).toMatchObject({ name: 'Aria Prime', avatar: 'green' });

    const snap = createCompletedSnapshot('sess-career-svc-01', profileId);
    expect(service.requiresCommit(snap)).toBe(true);

    // Concurrent calls share the same in-flight promise
    const [r1, r2] = await Promise.all([
      service.observeCompletion(snap, async () => snap),
      service.observeCompletion(snap, async () => snap)
    ]);
    expect(r1).toBeUndefined();
    expect(r2).toBeUndefined();
    expect(service.requiresCommit(snap)).toBe(false);

    const committed = service.reward('sess-career-svc-01');
    expect(committed).toBeDefined();
    expect(committed!.seats[0].xp).toBeGreaterThan(0);

    // Exercise resetStatistics scopes ('rewards', 'history', 'all', 'clear') and deleteProfile
    expect(await service.resetStatistics('rewards')).toBe(true);
    expect(service.ledger()!.profiles[0].xp).toBe(0);
    expect(service.ledger()!.history[0].seats[0].xp).toBe(0);

    expect(await service.resetStatistics('history')).toBe(true);
    expect(service.ledger()!.history).toEqual([]);

    expect(await service.addProfile('Second Player', 'yellow')).toBe(true);
    const secondId = service.ledger()!.profiles[1].id;
    expect(await service.deleteProfile(secondId)).toBe(true);
    expect(service.ledger()!.profiles).toHaveLength(1);

    expect(await service.resetStatistics('all')).toBe(true);
    expect(service.ledger()!.profiles).toHaveLength(1);

    expect(await service.resetStatistics('clear')).toBe(true);
    expect(service.ledger()!.profiles).toHaveLength(0);
  });

  it('validates custom probability records, profile limits, streak reconstruction, and buildRecord guards', () => {
    const ledger = emptyLedger('personal');
    const p1 = 'profile-00000000-0000-4000-8000-000000000011';
    createProfile(ledger, p1, ' Tactician ', 10, 'red');
    expect(() => createProfile(ledger, p1, 'Duplicate', 11)).toThrow('profile limit');
    expect(() => renameProfile(ledger, 'missing', 'Valid')).toThrow('Choose a profile');

    // Custom probability record round-trip in Personal edition
    const baseSnap = createCompletedSnapshot('sess-custom-odds-01', p1, 'personal');
    const customSnap: PersistedGameV2 = {
      ...baseSnap,
      configuration: {
        ...baseSnap.configuration,
        gameMode: 'advantage',
        advantagePreset: 'custom',
        customProbabilities: {
          blueGreenSixPercent: 42,
          redYellowSixPercent: 11
        }
      }
    };
    const customRecord = buildRecord(customSnap, 'personal');
    expect(customRecord.probabilities).toEqual({ blueGreenSixPercent: 42, redYellowSixPercent: 11 });
    expect(recordCompletion(ledger, customRecord)).toBe(true);

    const decoded = decodeLedger(JSON.stringify(ledger), 'personal');
    expect(decoded.history[0].probabilities).toEqual({
      blueGreenSixPercent: 42,
      redYellowSixPercent: 11
    });

    // Reconstruct streak when profile.streak is absent
    const legacyProfile = { ...decoded.profiles[0], streak: undefined };
    expect(readStreak(decoded, legacyProfile)).toEqual({ current: 1, best: 1, partial: false });

    resetProgression(decoded, 900);
    expect(decoded.history[0].seats[0].xp).toBe(0);
    clearHistory(decoded, 950);
    expect(decoded.history).toEqual([]);

    // Non-GAME_OVER snapshot rejected by buildRecord
    const incomplete = createCompletedSnapshot('sess-incomplete-01', p1, 'personal');
    incomplete.engine.phase = 'WAITING_FOR_ROLL';
    expect(() => buildRecord(incomplete, 'personal')).toThrow('final checkpoint');

    // Profile cap enforcement
    const capped = emptyLedger('personal');
    for (let i = 0; i < MAX_PROFILES; i++) {
      const id = `profile-00000000-0000-4000-8000-${String(i + 100).padStart(12, '0')}`;
      createProfile(capped, id, `Player ${i + 1}`, i + 1);
    }
    expect(() =>
      createProfile(capped, 'profile-00000000-0000-4000-8000-999999999999', 'Overflow', 999)
    ).toThrow('profile limit');
  });

  it('records error state when Career_Backend fails', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CAREER_BACKEND,
          useValue: {
            transact: async () => {
              throw new Error('Disk write denied');
            }
          }
        }
      ]
    });
    const service = TestBed.inject(CareerService);
    expect(await service.addProfile('Tester')).toBe(false);
    expect(service.error()).toBe('Disk write denied');
  });
});
