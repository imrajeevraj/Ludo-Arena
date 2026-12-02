import { describe, expect, it } from 'vitest';
import { emptySeatMetrics } from '../models/session.models';
import {
  clearHistory, createProfile, decodeLedger, emptyLedger, readStreak, recordCompletion,
  renameProfile, resetLedger, resetProgression, xpFor
} from './career-ledger';
import { ACHIEVEMENTS, levelFor, type CompletedMatch } from './career.models';

it('rejects Career records with deeply nested extensions before ledger validation', () => {
  const ledger = JSON.stringify(emptyLedger('personal'));
  const nested = '['.repeat(1_000) + 'null' + ']'.repeat(1_000);
  const withExtension = ledger.slice(0, -1) + ',"extension":' + nested + '}';
  expect(() => decodeLedger(withExtension, 'personal')).toThrow('Invalid statistics data.');
});

const PROFILE = 'profile-00000000-0000-4000-8000-000000000091';

function result(n: number, win = true): CompletedMatch {
  const human = {
    rank: win ? 1 : 2, color: 'red' as const, type: 'human' as const, profileId: PROFILE,
    finishes: win ? 4 : 1, captures: 1, events: emptySeatMetrics(), xp: 0, unlocks: []
  };
  const opponent = {
    rank: win ? 2 : 1, color: 'yellow' as const, type: 'computer' as const, profileId: null,
    finishes: win ? 0 : 4, captures: 0, xp: 0, unlocks: []
  };
  return {
    id: 'qual-result-' + n, completedAt: n, edition: 'personal', ruleset: 'traditional-v2',
    mode: 'classic', opponents: 'hard', hardAiEligible: true, rewardPolicy: 1, rolls: 1,
    seats: win ? [human, opponent] : [opponent, human]
  };
}

function career() {
  const ledger = emptyLedger('personal');
  createProfile(ledger, PROFILE, 'Robin', 1, 'yellow');
  return ledger;
}

describe('Career qualification', () => {
  it('keeps original policy v1 XP values, capture cap and exact level boundaries', () => {
    expect(xpFor({ rank: 1, finishes: 4, captures: 500 })).toBe(90);
    expect(xpFor({ rank: 4, finishes: 0, captures: 0 })).toBe(20);
    for (const level of [2, 3, 5, 10, 1000, 9_490_627]) {
      const xp = 100 * (level - 1) ** 2;
      expect(levelFor(xp - 1)).toBe(level - 1);
      expect(levelFor(xp)).toBe(level);
    }
  });

  it('awards all defined achievements once and keeps the actual finishes of non-winners', () => {
    const ledger = career();
    for (let n = 1; n <= 26; n++) recordCompletion(ledger, result(n, n !== 5));
    const multiplayer = result(27);
    multiplayer.opponents = 'local';
    multiplayer.hardAiEligible = false;
    multiplayer.seats[1].type = 'human';
    multiplayer.seats.push({ ...multiplayer.seats[1], rank: 3, color: 'green' },
      { ...multiplayer.seats[1], rank: 4, color: 'blue' });
    recordCompletion(ledger, multiplayer);
    const [profile] = ledger.profiles;
    expect([...profile.achievements].sort()).toEqual(Object.keys(ACHIEVEMENTS).sort());
    expect(profile.totals).toMatchObject({ matches: 27, wins: 26, finishes: 105, ranks: [26, 1, 0, 0] });
    expect(profile.streak).toEqual({ current: 22, best: 22, partial: false });
    expect(recordCompletion(ledger, multiplayer)).toBe(false);
    expect(decodeLedger(JSON.stringify(ledger), 'personal').profiles[0]).toEqual(profile);
  });

  it('requires sustained Hard and no human opponents for the Classic AI achievement', () => {
    const ledger = career();
    recordCompletion(ledger, { ...result(1), mode: 'strong' });
    recordCompletion(ledger, { ...result(2), hardAiEligible: false });
    const mixed = result(3);
    mixed.seats.push({ ...mixed.seats[1], type: 'human', color: 'green', rank: 3 });
    recordCompletion(ledger, mixed);
    expect(ledger.profiles[0].achievements).not.toContain('hard-classic');
    recordCompletion(ledger, result(4));
    expect(ledger.profiles[0].achievements).toContain('hard-classic');
  });

  it('recovers historical streaks only when all relevant ranks are available', () => {
    const ledger = career();
    for (const n of [1, 2, 3]) recordCompletion(ledger, result(n, n !== 2));
    const profile = ledger.profiles[0];
    const earned = profile.xp;
    delete profile.avatar;
    delete profile.streak;
    expect(readStreak(ledger, profile)).toEqual({ current: 1, best: 1, partial: false });
    ledger.history.pop();
    expect(readStreak(ledger, profile)).toEqual({ current: 0, best: 0, partial: true });
    renameProfile(ledger, PROFILE, 'Robin 2', 'blue');
    expect(profile).toMatchObject({ id: PROFILE, xp: earned, avatar: 'blue', name: 'Robin 2' });
    recordCompletion(ledger, result(4));
    expect(profile.streak).toEqual({ current: 1, best: 1, partial: true });
  });

  it('keeps receipts across privacy actions and fences delayed completion callbacks', () => {
    const ledger = career();
    recordCompletion(ledger, result(1));
    clearHistory(ledger, 5);
    recordCompletion(ledger, result(4));
    expect(ledger.history).toHaveLength(0);
    expect(ledger.profiles[0].totals.matches).toBe(2);
    resetProgression(ledger, 10);
    recordCompletion(ledger, result(9));
    expect(ledger.profiles[0].xp).toBe(0);
    expect(ledger.profiles[0].totals.matches).toBe(3);
    resetLedger(ledger, 20);
    recordCompletion(ledger, result(19));
    expect(ledger.history).toHaveLength(0);
    expect(ledger.profiles[0].totals.matches).toBe(0);
    recordCompletion(ledger, result(21));
    expect(ledger.profiles[0].xp).toBe(72);
    resetLedger(ledger, 22, true);
    expect(ledger.profiles).toHaveLength(0);
    expect(recordCompletion(ledger, result(21))).toBe(false);
    expect(decodeLedger(JSON.stringify(ledger), 'personal').receipts).toHaveLength(5);
  });

  it('rejects impossible aggregate and duplicate-unlock records without a rewrite', () => {
    const ledger = career();
    recordCompletion(ledger, result(1));
    const corrupted = JSON.parse(JSON.stringify(ledger));
    corrupted.profiles[0].totals.ranks[3] = 1;
    expect(() => decodeLedger(JSON.stringify(corrupted), 'personal')).toThrow();
    corrupted.profiles[0].totals.ranks[3] = 0;
    corrupted.history[0].seats[0].unlocks = ['first-match', 'first-match'];
    expect(() => decodeLedger(JSON.stringify(corrupted), 'personal')).toThrow();
  });
});
