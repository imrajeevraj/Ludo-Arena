import { TestBed } from '@angular/core/testing';
import { GameEngine } from '../engine/game-engine';
import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../engine/board-routes';
import type { Player } from '../models/game.models';
import type { PersistedGameV2 } from '../models/persistence.models';
import {
  buildRecord, createProfile, decodeLedger, deleteProfile, emptyLedger, recordCompletion, resetLedger
} from './career-ledger';
import { MAX_HISTORY } from './career.models';
import { CAREER_BACKEND, CareerService } from './career.service';
import { nativeCareerBackend } from './career-storage';

const PROFILE = 'profile-00000000-0000-4000-8000-000000000001';
const players: Player[] = [
  { id: 1, color: 'red', type: 'human', name: 'Robin', finished: 0, captured: 0, tokens: [-1, -1, -1, -1] },
  { id: 2, color: 'green', type: 'computer', name: 'Computer', finished: 0, captured: 0, tokens: [-1, -1, -1, -1] }
];

function match(id = 'sess-test-0001', rule: import('../engine/board-routes').RulesetVersion = TRADITIONAL_RULESET): PersistedGameV2 {
  const game = new GameEngine(3, true, rule);
  game.start(players);
  const finish = game.route.finish;
  game.players[0].tokens = [finish, finish, finish, finish - 1];
  game.players[0].finished = 3;
  game.evaluateRoll(1);
  const move = game.move(3, 1, rule === TRADITIONAL_RULESET ? 'automatic' : 'human');
  game.resolveTurn(1, move.captures, move.finished);
  return {
    version: 2, sessionId: id, revision: 2, metadata: { createdAt: 1, updatedAt: 2, completedAt: 2 },
    configuration: {
      players, ruleset: rule, careerEdition: 'personal', profileIds: [PROFILE, null],
      gameMode: 'classic', advantagePreset: 'strong', difficulty: 'hard',
      maxConsecutiveSixes: 3, extraTurnOnCapture: true
    },
    engine: { players: game.players, currentPlayerIndex: 0, phase: 'GAME_OVER', dice: null,
      consecutiveSixes: 0, ranking: game.ranking, history: game.history, stats: game.stats, accounting: game.accounting },
    presentation: { diceDisplayByPlayer: [] }
  };
}

describe('Authoritative career accounting', () => {
  it('counts a manual six, a release, an automatic hop and a home bonus once each', () => {
    const game = new GameEngine(3, true, TRADITIONAL_RULESET);
    game.start(players);
    game.evaluateRoll(6);
    expect(() => game.move(0, 6, 'automatic')).toThrow();
    let moved = game.move(0, 6, 'human');
    game.resolveTurn(6, moved.captures, moved.finished);
    game.players[0].tokens[0] = game.route.finish - 3;
    game.evaluateRoll(3);
    moved = game.move(0, 3, 'automatic');
    game.resolveTurn(3, moved.captures, moved.finished);
    expect(game.accounting[0]).toMatchObject({
      rolls: 2, sixes: 1, manual: 1, automatic: 1, distance: 3,
      releases: 1, finishes: 1, homeBonuses: 1, sixBonuses: 1
    });
  });

  it('awards one capture opportunity for two captured tokens on a six and excludes the final finish', () => {
    const game = new GameEngine(3, true, TRADITIONAL_RULESET);
    game.start(players);
    game.players[0].tokens[0] = 12;
    game.players[1].tokens = [5, 5, -1, -1];
    game.evaluateRoll(6);
    const moved = game.move(0, 6, 'human');
    game.resolveTurn(6, moved.captures, moved.finished);
    expect(game.accounting[0]).toMatchObject({ rolls: 1, manual: 1, captureMoves: 1, captures: 2, captureBonuses: 1, sixBonuses: 0 });
    expect(game.accounting[1].captured).toBe(2);
    expect(match().engine.accounting?.[0].homeBonuses).toBe(0);
  });
});

describe('Edition career ledger', () => {
  it('keeps distinct route distances and never repeats a result after history eviction or reset', () => {
    const ledger = emptyLedger('personal');
    createProfile(ledger, PROFILE, 'Robin', 1);
    const legacy = buildRecord(match('sess-legacy-1', LEGACY_RULESET), 'personal');
    recordCompletion(ledger, legacy);
    for (let i = 0; i < MAX_HISTORY + 3; i++) {
      const record = buildRecord(match('sess-test-' + i), 'personal');
      record.completedAt = i + 3;
      recordCompletion(ledger, record);
    }
    expect(ledger.history.length).toBe(MAX_HISTORY);
    expect(ledger.history.every(result => result.id !== legacy.id)).toBe(true);
    expect(recordCompletion(ledger, legacy)).toBe(false);
    expect(ledger.profiles[0].categories['legacy-v1/classic/hard'].events.distance).toBe(1);
    expect(ledger.profiles[0].categories['traditional-v2/classic/hard'].matches).toBe(MAX_HISTORY + 3);
    resetLedger(ledger);
    expect(recordCompletion(ledger, legacy)).toBe(false);
    expect(ledger.profiles[0].xp).toBe(0);
  });

  it('migrates a complete v1 receipt set and rejects asymmetric commercial import', () => {
    const ledger = emptyLedger('personal');
    const record = buildRecord(match(), 'personal');
    recordCompletion(ledger, record);
    expect(decodeLedger(JSON.stringify({ ...ledger, version: 1, fullHistory: true }), 'personal').receipts).toEqual([record.id]);
    expect(() => decodeLedger(JSON.stringify({ ...ledger, version: 3 }), 'personal')).toThrow();
    expect(() => decodeLedger(JSON.stringify(ledger), 'commercial')).toThrow();
    expect(() => recordCompletion(emptyLedger('commercial'), { ...record, edition: 'commercial', mode: 'strong' })).toThrow();
  });

  it('keeps the ranking and marks dice totals unknown for legacy checkpoints without accounting', () => {
    const snapshot = match('sess-legacy-metrics', LEGACY_RULESET);
    delete snapshot.engine.accounting;
    const record = buildRecord(snapshot, 'personal');
    expect(record.rolls).toBeNull();
    expect(record.seats[0]).toMatchObject({ rank: 1, finishes: 4 });
    expect(record.seats[0].events).toBeUndefined();
  });

  it('redacts deleted profile seats while preserving receipt IDs and other players', () => {
    const ledger = emptyLedger('personal');
    createProfile(ledger, PROFILE, 'Robin', 1);
    const record = buildRecord(match(), 'personal');
    recordCompletion(ledger, record);
    expect(ledger.history[0].seats[0].xp).toBeGreaterThan(0);
    deleteProfile(ledger, PROFILE);
    expect(ledger.history[0].seats[0]).toMatchObject({ profileId: null, xp: 0, unlocks: [] });
    expect(recordCompletion(ledger, record)).toBe(false);
  });

  it('retries powered-off transactions before write and after commit acknowledgement loss without duplicate rewards', async () => {
    const ledger = emptyLedger('personal');
    createProfile(ledger, PROFILE, 'Robin', 1);
    let disk = JSON.stringify(ledger);
    let fault: 'before' | 'after' | null = 'before';
    const backend = nativeCareerBackend('personal', {
      backendName: 'test-device',
      getItem: async () => disk,
      setItem: async (_, value) => {
        if (fault === 'before') throw new Error('Interrupted before commit');
        disk = value;
        if (fault === 'after') throw new Error('Interrupted after commit');
      },
      removeItem: async () => {}
    });
    const boot = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: CAREER_BACKEND, useValue: backend }] });
      return TestBed.inject(CareerService);
    };
    const snapshot = match();
    await boot().observeCompletion(snapshot, async () => null);
    expect(decodeLedger(disk, 'personal').receipts).toHaveLength(0);
    await boot().observeCompletion(snapshot, async () => snapshot);
    expect(decodeLedger(disk, 'personal').profiles[0].xp).toBe(0);
    fault = 'after';
    await boot().observeCompletion(snapshot, async () => snapshot);
    const committed = disk;
    fault = null;
    const restored = boot();
    await Promise.all([restored.observeCompletion(snapshot, async () => snapshot),
      restored.observeCompletion(snapshot, async () => snapshot)]);
    expect(disk).toBe(committed);
    const profile = decodeLedger(disk, 'personal').profiles[0];
    expect(profile.totals.matches).toBe(1);
    expect(profile.xp).toBe(70);
    expect(new Set(profile.achievements).size).toBe(profile.achievements.length);
  });

  it('refuses a stale checkpoint and records the validated durable revision on retry', async () => {
    const ledger = emptyLedger('personal');
    createProfile(ledger, PROFILE, 'Robin', 1);
    let disk = JSON.stringify(ledger);
    const backend = nativeCareerBackend('personal', {
      backendName: 'test-device',
      getItem: async () => disk,
      setItem: async (_, value) => { disk = value; },
      removeItem: async () => {}
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: CAREER_BACKEND, useValue: backend }] });
    const career = TestBed.inject(CareerService);
    const candidate = match();
    await career.observeCompletion(candidate, async () => ({ ...candidate, revision: 1 }));
    await career.observeCompletion(candidate, async () => match('sess-other-1'));
    expect(decodeLedger(disk, 'personal').receipts).toHaveLength(0);
    const durable = match();
    durable.revision++;
    durable.engine.players[0].captured = 2;
    await career.observeCompletion(candidate, async () => durable);
    expect(decodeLedger(disk, 'personal').profiles[0].xp).toBe(74);
  });
});

