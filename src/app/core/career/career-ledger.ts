import { LEGACY_RULESET, TRADITIONAL_RULESET, isRulesetVersion } from '../engine/board-routes';
import { VALID_PLAYER_COLORS } from '../models/game.models';
import type { PersistedGameV2 } from '../models/persistence.models';
import { SEAT_METRICS, emptySeatMetrics, type CareerEdition, type SeatMetrics } from '../models/session.models';
import {
  ACHIEVEMENTS, MAX_HISTORY, MAX_PROFILES, MAX_RECEIPTS, levelFor,
  type AchievementId, type CareerLedger, type CareerProfile, type CareerTotals, type CompletedMatch,
  type ResultSeat
} from './career.models';

const MODES = ['classic', 'mild', 'strong', 'custom'] as const;
const OPPONENTS = ['local', 'easy', 'medium', 'hard'] as const;
const CATEGORY = new Set([LEGACY_RULESET, TRADITIONAL_RULESET].flatMap(r =>
  MODES.flatMap(m => OPPONENTS.map(o => [r, m, o].join('/')))));
const IDENTIFIER = /^[a-zA-Z0-9_-]{8,128}$/;
const PROFILE = /^profile-[a-f0-9-]{36}$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const includes = (values: readonly string[], v: unknown): boolean => typeof v === 'string' && values.includes(v);
const add = (a: number, b: number) => Math.min(Number.MAX_SAFE_INTEGER, a + b);

function emptyTotals(): CareerTotals {
  return {
    matches: 0, wins: 0, ranks: [0, 0, 0, 0], captures: 0, finishes: 0,
    trackedMatches: 0, events: emptySeatMetrics(), fastestWinRolls: null
  };
}

export function emptyLedger(edition: CareerEdition): CareerLedger {
  return { version: 2, edition, profiles: [], history: [], receipts: [] };
}

function validEvents(v: unknown): v is SeatMetrics {
  return isObject(v) && Object.keys(v).length === SEAT_METRICS.length && SEAT_METRICS.every(k => count(v[k]));
}

function validTotals(v: unknown): boolean {
  if (!isObject(v)) return false;
  return ['matches', 'wins', 'captures', 'finishes', 'trackedMatches'].every(k => count(v[k])) &&
    Array.isArray(v['ranks']) && v['ranks'].length === 4 && v['ranks'].every(count) &&
    validEvents(v['events']) && (v['fastestWinRolls'] === null || count(v['fastestWinRolls']));
}

const validAchievement = (id: unknown): id is AchievementId =>
  typeof id === 'string' && Object.hasOwn(ACHIEVEMENTS, id);
const validProfileId = (v: unknown): v is string => typeof v === 'string' && PROFILE.test(v);
const validName = (v: unknown): v is string =>
  typeof v === 'string' && v === v.trim() && v.length >= 1 && v.length <= 40 && !/[\x00-\x1f\x7f]/.test(v);
const allowedKeys = (v: object, fields: string[]) => Object.keys(v).every(k => fields.includes(k));

function validProfile(v: unknown): v is CareerProfile {
  if (!isObject(v) || !allowedKeys(v, ['id', 'name', 'createdAt', 'xp', 'achievements', 'totals', 'categories'])) return false;
  return validProfileId(v['id']) && validName(v['name']) && count(v['createdAt']) && count(v['xp']) &&
    Array.isArray(v['achievements']) && v['achievements'].every(validAchievement) &&
    new Set(v['achievements']).size === v['achievements'].length &&
    validTotals(v['totals']) && isObject(v['categories']) &&
    Object.entries(v['categories']).every(([k, x]) => CATEGORY.has(k) && validTotals(x));
}

function validResultSeat(v: unknown): v is ResultSeat {
  if (!isObject(v) || !allowedKeys(v, ['rank', 'color', 'type', 'profileId', 'captures', 'finishes', 'events', 'xp', 'unlocks'])) return false;
  return count(v['rank']) && v['rank'] >= 1 && v['rank'] <= 4 &&
    includes(VALID_PLAYER_COLORS, v['color']) && includes(['human', 'computer'], v['type']) &&
    (v['profileId'] === null || (v['type'] === 'human' && validProfileId(v['profileId']))) &&
    count(v['captures']) && count(v['finishes']) && v['finishes'] <= 4 &&
    (v['events'] === undefined || validEvents(v['events'])) &&
    count(v['xp']) && Array.isArray(v['unlocks']) && v['unlocks'].every(validAchievement);
}

function validRecord(v: unknown, edition: CareerEdition): v is CompletedMatch {
  if (!isObject(v) || !allowedKeys(v, ['id','completedAt','edition','ruleset','mode','opponents','probabilities','rolls','seats'])) return false;
  const id = v['id'];
  const mode = v['mode'];
  const seats = v['seats'];
  const probabilities = v['probabilities'];
  return typeof id === 'string' && IDENTIFIER.test(id) && count(v['completedAt']) &&
    v['completedAt'] <= 8_640_000_000_000_000 && v['edition'] === edition && isRulesetVersion(v['ruleset']) &&
    includes(MODES, mode) && (edition === 'personal' || mode === 'classic') && includes(OPPONENTS, v['opponents']) &&
    (v['rolls'] === null || count(v['rolls'])) &&
    (mode !== 'custom' ? probabilities === undefined : isObject(probabilities) &&
      allowedKeys(probabilities, ['blueGreenSixPercent','redYellowSixPercent']) &&
      ['blueGreenSixPercent', 'redYellowSixPercent'].every(k => typeof probabilities[k] === 'number' &&
        Number.isFinite(probabilities[k]) && (probabilities[k] as number) >= 1 && (probabilities[k] as number) <= 99)) &&
    Array.isArray(seats) && seats.length >= 2 && seats.length <= 4 &&
    seats.every((seat, i) => validResultSeat(seat) && seat.rank === i + 1) &&
    new Set(seats.map(seat => seat.color)).size === seats.length &&
    seats.every((seat, i) => seat.profileId === null || seats.findIndex(p => p.profileId === seat.profileId) === i);
}

export function decodeLedger(raw: string | null, edition: CareerEdition): CareerLedger {
  if (raw === null) return emptyLedger(edition);
  if (typeof raw !== 'string' || raw.length > 4_000_000) throw new Error('Statistics payload is too large or invalid.');
  const data: unknown = JSON.parse(raw, (key, value: unknown) => {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new Error('Invalid statistics data.');
    return value;
  });
  if (!isObject(data) || data['edition'] !== edition) throw new Error('Statistics belong to another edition.');
  const profiles = data['profiles'];
  const history = data['history'];
  if (!Array.isArray(profiles) || profiles.length > MAX_PROFILES || !profiles.every(validProfile) ||
      new Set(profiles.map(p => p.id)).size !== profiles.length ||
      !Array.isArray(history) || history.length > MAX_HISTORY || !history.every(m => validRecord(m, edition)) ||
      new Set(history.map(m => m.id)).size !== history.length) throw new Error('Invalid saved statistics.');
  // V1 used retained history as its receipt list. Migrate it only when no earlier receipts were evicted.
  const receipts = data['version'] === 1 && data['fullHistory'] === true ? history.map(m => m.id) : data['receipts'];
  if ((data['version'] !== 2 && !(data['version'] === 1 && data['fullHistory'] === true)) ||
      !Array.isArray(receipts) || receipts.length > MAX_RECEIPTS ||
      !receipts.every(id => typeof id === 'string' && IDENTIFIER.test(id))) {
    throw new Error('Unsupported or incomplete statistics format.');
  }
  const ids = new Set(receipts);
  if (ids.size !== receipts.length || history.some(m => !ids.has(m.id))) throw new Error('Invalid match receipts.');
  return { version: 2, edition, profiles, history, receipts };
}

export function createProfile(ledger: CareerLedger, id: string, name: string, now: number): void {
  name = name.trim();
  if (!validName(name)) throw new Error('Use a name between 1 and 40 characters.');
  if (!validProfileId(id) || ledger.profiles.some(p => p.id === id) || ledger.profiles.length >= MAX_PROFILES) {
    throw new Error('The profile limit has been reached.');
  }
  ledger.profiles.push({ id, name, createdAt: now, xp: 0, achievements: [], totals: emptyTotals(), categories: {} });
}

export function renameProfile(ledger: CareerLedger, id: string, name: string): void {
  const profile = ledger.profiles.find(p => p.id === id);
  if (!profile || !validName(name.trim())) throw new Error('Choose a profile and enter a valid name.');
  profile.name = name.trim();
}

export function deleteProfile(ledger: CareerLedger, id: string): void {
  ledger.profiles = ledger.profiles.filter(p => p.id !== id);
  for (const match of ledger.history) {
    for (const seat of match.seats) {
      if (seat.profileId !== id) continue;
      seat.profileId = null;
      seat.xp = 0;
      seat.unlocks = [];
    }
  }
}

export function resetLedger(ledger: CareerLedger): void {
  ledger.history = [];
  for (const profile of ledger.profiles) {
    Object.assign(profile, { xp: 0, achievements: [], totals: emptyTotals(), categories: {} });
  }
  // Preserve receipt IDs so an old GAME_OVER checkpoint cannot recreate deleted statistics.
}

export function buildRecord(snapshot: PersistedGameV2, edition: CareerEdition): CompletedMatch {
  const { configuration: cfg, engine, metadata } = snapshot;
  if (engine.phase !== 'GAME_OVER' || cfg.careerEdition !== edition ||
      metadata.completedAt === undefined || engine.ranking.length !== engine.players.length) {
    throw new Error('A final checkpoint for this edition is required.');
  }
  const mode = cfg.gameMode === 'classic' ? 'classic' : cfg.advantagePreset;
  const record: CompletedMatch = {
    id: snapshot.sessionId, completedAt: metadata.completedAt, edition,
    ruleset: cfg.ruleset ?? LEGACY_RULESET, mode,
    opponents: engine.players.some(p => p.type === 'computer') ? cfg.difficulty : 'local',
    ...(mode === 'custom' && cfg.customProbabilities ? { probabilities: { ...cfg.customProbabilities } } : {}),
    rolls: engine.accounting?.reduce((total, seat) => total + seat.rolls, 0) ?? null,
    seats: engine.ranking.map((id, rank) => {
      const index = engine.players.findIndex(p => p.id === id);
      const player = engine.players[index];
      const events = engine.accounting?.[index];
      return {
        rank: rank + 1, color: player.color, type: player.type,
        profileId: cfg.profileIds?.[index] ?? null, finishes: player.finished, captures: player.captured,
        ...(events ? { events: { ...events } } : {}), xp: 0, unlocks: []
      };
    })
  };
  if (!validRecord(record, edition)) throw new Error('The completed result failed validation.');
  return record;
}

function accumulate(totals: CareerTotals, seat: ResultSeat, rolls: number | null, sameRoute: boolean): void {
  totals.matches = add(totals.matches, 1);
  totals.ranks[seat.rank - 1] = add(totals.ranks[seat.rank - 1], 1);
  totals.captures = add(totals.captures, seat.captures);
  totals.finishes = add(totals.finishes, seat.finishes);
  if (seat.rank === 1) {
    totals.wins = add(totals.wins, 1);
    if (rolls !== null) totals.fastestWinRolls = Math.min(totals.fastestWinRolls ?? rolls, rolls);
  }
  if (!seat.events) return;
  totals.trackedMatches = add(totals.trackedMatches, 1);
  for (const key of SEAT_METRICS) {
    if (key !== 'distance' || sameRoute) totals.events[key] = add(totals.events[key], seat.events[key]);
  }
}

export function recordCompletion(ledger: CareerLedger, record: CompletedMatch): boolean {
  if (!validRecord(record, ledger.edition)) throw new Error('Invalid completed match.');
  if (ledger.receipts.includes(record.id)) return false;
  if (ledger.receipts.length >= MAX_RECEIPTS) throw new Error('The local match receipt limit has been reached.');
  const category = [record.ruleset, record.mode, record.opponents].join('/');
  const latest = { ...record, seats: record.seats.map(seat => ({ ...seat, xp: 0, unlocks: [] as AchievementId[] })) };
  for (const seat of latest.seats) {
    const profile = ledger.profiles.find(p => p.id === seat.profileId);
    if (!profile) {
      seat.profileId = null;
      continue;
    }
    const xp = 20 + (seat.rank === 1 ? 30 : 0) + seat.finishes * 5 + Math.min(seat.captures, 10) * 2;
    profile.xp = add(profile.xp, xp);
    seat.xp = xp;
    accumulate(profile.totals, seat, record.rolls, false);
    accumulate(profile.categories[category] ??= emptyTotals(), seat, record.rolls, true);
    const earned: [AchievementId, boolean][] = [
      ['first-match', true],
      ['first-victory', seat.rank === 1],
      ['hard-classic', seat.rank === 1 && record.mode === 'classic' && record.opponents === 'hard'],
      ['capture-ten', profile.totals.captures >= 10],
      ['reach-level-five', levelFor(profile.xp) >= 5],
      ['safe-victory', seat.rank === 1 && seat.events?.captured === 0]
    ];
    for (const [id, granted] of earned) {
      if (!granted || profile.achievements.includes(id)) continue;
      profile.achievements.push(id);
      seat.unlocks.push(id);
    }
  }
  ledger.history = [...ledger.history, latest].sort((a, b) => b.completedAt - a.completedAt).slice(0, MAX_HISTORY);
  ledger.receipts.push(record.id);
  return true;
}
