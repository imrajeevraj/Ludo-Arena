import { LEGACY_RULESET, TRADITIONAL_RULESET, isRulesetVersion } from '../engine/board-routes';
import { isBoardVersion } from '../engine/board-definitions';
import { boardTypeForPlayerCount, colorsForBoardType, isSupportedPlayerCount, OCTAGONAL_PLAYER_COLORS } from '../models/game.models';
import type { PersistedGameV2 } from '../models/persistence.models';
import { SEAT_METRICS, emptySeatMetrics, type CareerEdition, type SeatMetrics } from '../models/session.models';
import { hasDangerousPrototypeKeys, parseBoundedJson } from '../persistence/bounded-json';
import {
  ACHIEVEMENTS, AVATARS, MAX_HISTORY, MAX_PROFILES, MAX_RECEIPTS, XP_POLICY_VERSION, levelFor,
  type AchievementId, type CareerAvatar, type CareerLedger, type CareerProfile, type CareerTotals, type CompletedMatch,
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
  const { matches, wins, ranks, trackedMatches } = v;
  return count(matches) && count(wins) && count(trackedMatches) && trackedMatches <= matches &&
    count(v['captures']) && count(v['finishes']) && Array.isArray(ranks) &&
    (ranks.length === 4 || ranks.length === 8) && ranks.every(count) && ranks[0] === wins &&
    ranks.reduce((sum, rank) => sum + rank, 0) === matches &&
    validEvents(v['events']) && (v['fastestWinRolls'] === null || count(v['fastestWinRolls']));
}

const validAchievement = (id: unknown): id is AchievementId =>
  typeof id === 'string' && Object.hasOwn(ACHIEVEMENTS, id);
const validProfileId = (v: unknown): v is string => typeof v === 'string' && PROFILE.test(v);
const validName = (v: unknown): v is string =>
  typeof v === 'string' && v === v.trim() && v.length >= 1 && v.length <= 40 && !/[\x00-\x1f\x7f]/.test(v);
const allowedKeys = (v: object, fields: string[]) => Object.keys(v).every(k => fields.includes(k));

function validProfile(v: unknown, edition: CareerEdition): v is CareerProfile {
  if (!isObject(v) || !allowedKeys(v, ['id', 'name', 'createdAt', 'avatar', 'xp', 'achievements', 'totals', 'categories', 'streak'])) return false;
  const streak = v['streak'];
  return validProfileId(v['id']) && validName(v['name']) && count(v['createdAt']) && count(v['xp']) &&
    (v['avatar'] === undefined || includes(AVATARS, v['avatar'])) &&
    (streak === undefined || isObject(streak) && count(streak['current']) && count(streak['best']) &&
      streak['current'] <= streak['best'] && typeof streak['partial'] === 'boolean' &&
      isObject(v['totals']) && count(v['totals']['wins']) && streak['best'] <= v['totals']['wins']) &&
    Array.isArray(v['achievements']) && v['achievements'].every(validAchievement) &&
    new Set(v['achievements']).size === v['achievements'].length &&
    validTotals(v['totals']) && isObject(v['categories']) &&
    Object.entries(v['categories']).every(([k, x]) =>
      CATEGORY.has(k.replace(/\/(2|3|4|5|6|7|8)$/, '')) && (edition === 'personal' || k.includes('/classic/')) && validTotals(x));
}

function validResultSeat(v: unknown): v is ResultSeat {
  if (!isObject(v) || !allowedKeys(v, ['rank', 'color', 'type', 'profileId', 'captures', 'finishes', 'events', 'forfeited', 'xp', 'unlocks'])) return false;
  return count(v['rank']) && v['rank'] >= 1 && v['rank'] <= 8 &&
    includes(OCTAGONAL_PLAYER_COLORS, v['color']) && includes(['human', 'computer'], v['type']) &&
    (v['profileId'] === null || (v['type'] === 'human' && validProfileId(v['profileId']))) &&
    count(v['captures']) && count(v['finishes']) && v['finishes'] <= 4 &&
    (v['events'] === undefined || validEvents(v['events'])) &&
    (v['forfeited'] === undefined || typeof v['forfeited'] === 'boolean') &&
    count(v['xp']) && Array.isArray(v['unlocks']) && v['unlocks'].every(validAchievement) &&
    new Set(v['unlocks']).size === v['unlocks'].length;
}

function validRecord(v: unknown, edition: CareerEdition): v is CompletedMatch {
  if (!isObject(v) || !allowedKeys(v, ['id','completedAt','edition','ruleset','mode','opponents','probabilities','rolls','seats',
    'rewardPolicy','hardAiEligible','boardId','boardVersion','playerCount','completionReason'])) return false;
  const id = v['id'];
  const mode = v['mode'];
  const seats = v['seats'];
  const probabilities = v['probabilities'];
  return typeof id === 'string' && IDENTIFIER.test(id) && count(v['completedAt']) &&
    v['completedAt'] <= 8_640_000_000_000_000 && v['edition'] === edition && isRulesetVersion(v['ruleset']) &&
    includes(MODES, mode) && (edition === 'personal' || mode === 'classic') && includes(OPPONENTS, v['opponents']) &&
    (v['rolls'] === null || count(v['rolls'])) &&
    (v['rewardPolicy'] === undefined || v['rewardPolicy'] === XP_POLICY_VERSION) &&
    (v['hardAiEligible'] === undefined || typeof v['hardAiEligible'] === 'boolean') &&
    (v['completionReason'] === undefined || includes(['standard', 'forfeit', 'abandoned'], v['completionReason'])) &&
    (mode !== 'custom' ? probabilities === undefined : isObject(probabilities) &&
      allowedKeys(probabilities, ['blueGreenSixPercent','redYellowSixPercent']) &&
      ['blueGreenSixPercent', 'redYellowSixPercent'].every(k => typeof probabilities[k] === 'number' &&
        Number.isFinite(probabilities[k]) && (probabilities[k] as number) >= 1 && (probabilities[k] as number) <= 99)) &&
    Array.isArray(seats) && isSupportedPlayerCount(seats.length) &&
    (v['boardId'] === undefined ? seats.length <= 4 && v['boardVersion'] === undefined && v['playerCount'] === undefined
      : v['boardId'] === boardTypeForPlayerCount(seats.length) && isBoardVersion(boardTypeForPlayerCount(seats.length), v['boardVersion']) &&
        v['playerCount'] === seats.length && (seats.length <= 4 || mode === 'classic' && v['ruleset'] === TRADITIONAL_RULESET)) &&
    seats.every((seat, i) => validResultSeat(seat) && seat.rank === i + 1 &&
      colorsForBoardType(boardTypeForPlayerCount(seats.length)).includes(seat.color)) &&
    new Set(seats.map(seat => seat.color)).size === seats.length &&
    seats.every((seat, i) => seat.profileId === null || seats.findIndex(p => p.profileId === seat.profileId) === i);
}

export function decodeLedger(raw: string | null, edition: CareerEdition): CareerLedger {
  if (raw === null) return emptyLedger(edition);
  const data = parseBoundedJson(raw, 4_000_000);
  if (hasDangerousPrototypeKeys(data)) throw new Error('Invalid statistics data.');
  if (!isObject(data) || data['edition'] !== edition) throw new Error('Statistics belong to another edition.');
  const profiles = data['profiles'];
  const history = data['history'];
  if (!Array.isArray(profiles) || profiles.length > MAX_PROFILES || !profiles.every(profile => validProfile(profile, edition)) ||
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
  const cutoffs: Pick<CareerLedger, 'statisticsResetAt' | 'progressionResetAt' | 'historyClearedAt'> = {};
  for (const key of ['statisticsResetAt', 'progressionResetAt', 'historyClearedAt'] as const) {
    const value = data[key];
    if (value === undefined) continue;
    if (!count(value)) throw new Error('Invalid statistics reset marker.');
    cutoffs[key] = value;
  }
  return { version: 2, edition, profiles, history, receipts, ...cutoffs };
}

export function createProfile(ledger: CareerLedger, id: string, name: string, now: number, avatar: CareerAvatar = 'red'): void {
  name = name.trim();
  if (!validName(name)) throw new Error('Use a name between 1 and 40 characters.');
  if (!validProfileId(id) || ledger.profiles.some(p => p.id === id) || ledger.profiles.length >= MAX_PROFILES) {
    throw new Error('The profile limit has been reached.');
  }
  if (!includes(AVATARS, avatar)) throw new Error('Choose a local avatar.');
  ledger.profiles.push({ id, name, createdAt: now, avatar, xp: 0, achievements: [], totals: emptyTotals(),
    categories: {}, streak: { current: 0, best: 0, partial: false } });
}

export function renameProfile(ledger: CareerLedger, id: string, name: string, avatar?: CareerAvatar): void {
  const profile = ledger.profiles.find(p => p.id === id);
  if (!profile || !validName(name.trim())) throw new Error('Choose a profile and enter a valid name.');
  if (avatar !== undefined && !includes(AVATARS, avatar)) throw new Error('Choose a local avatar.');
  profile.name = name.trim();
  if (avatar !== undefined) profile.avatar = avatar;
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

export function clearHistory(ledger: CareerLedger, now: number): void {
  for (const profile of ledger.profiles) profile.streak ??= readStreak(ledger, profile);
  ledger.historyClearedAt = Math.max(now, ledger.historyClearedAt ?? 0);
  ledger.history = [];
}

export function resetProgression(ledger: CareerLedger, now: number): void {
  ledger.progressionResetAt = Math.max(now, ledger.progressionResetAt ?? 0);
  for (const profile of ledger.profiles) {
    profile.xp = 0;
    profile.achievements = [];
  }
  for (const match of ledger.history) {
    for (const seat of match.seats) {
      seat.xp = 0;
      seat.unlocks = [];
    }
  }
}

export function resetLedger(ledger: CareerLedger, now = Date.now(), clearProfiles = false): void {
  ledger.statisticsResetAt = Math.max(now, ledger.statisticsResetAt ?? 0);
  ledger.history = [];
  resetProgression(ledger, now);
  if (clearProfiles) ledger.profiles = [];
  for (const profile of ledger.profiles) {
    profile.totals = emptyTotals();
    profile.categories = {};
    profile.streak = { current: 0, best: 0, partial: false };
  }
}

export function readStreak(ledger: CareerLedger, profile: CareerProfile): NonNullable<CareerProfile['streak']> {
  if (profile.streak) return profile.streak;
  const matches = ledger.history.flatMap(match => match.seats.filter(seat => seat.profileId === profile.id));
  const streak = { current: 0, best: 0, partial: matches.length !== profile.totals.matches };
  if (streak.partial) return streak;
  for (const match of matches.reverse()) {
    streak.current = match.rank === 1 ? streak.current + 1 : 0;
    streak.best = Math.max(streak.best, streak.current);
  }
  return streak;
}

export function buildRecord(snapshot: PersistedGameV2, edition: CareerEdition): CompletedMatch {
  const { configuration: cfg, engine, metadata } = snapshot;
  if (engine.phase !== 'GAME_OVER' || cfg.careerEdition !== edition ||
      metadata.completedAt === undefined || engine.ranking.length !== engine.players.length) {
    throw new Error('A final checkpoint for this edition is required.');
  }
  const mode = cfg.gameMode === 'classic' ? 'classic' : cfg.advantagePreset;
  const hasForfeit = engine.players.some(p => p.status === 'forfeited');
  const allForfeited = engine.players.every(p => p.status === 'forfeited');
  const record: CompletedMatch = {
    id: snapshot.sessionId, completedAt: metadata.completedAt, edition,
    ruleset: cfg.ruleset ?? LEGACY_RULESET, mode,
    ...(cfg.boardId ? { boardId: cfg.boardId, boardVersion: cfg.boardVersion,
      playerCount: engine.players.length as CompletedMatch['playerCount'] } : {}),
    opponents: engine.players.some(p => p.type === 'computer') ? cfg.difficulty : 'local',
    rewardPolicy: XP_POLICY_VERSION,
    hardAiEligible: cfg.careerHardAi === true,
    ...(hasForfeit ? { completionReason: allForfeited ? 'abandoned' : 'forfeit' } : {}),
    ...(mode === 'custom' && cfg.customProbabilities ? { probabilities: { ...cfg.customProbabilities } } : {}),
    rolls: engine.accounting?.reduce((total, seat) => total + seat.rolls, 0) ?? null,
    seats: engine.ranking.map((id, rank) => {
      const index = engine.players.findIndex(p => p.id === id);
      const player = engine.players[index];
      const events = engine.accounting?.[index];
      return {
        rank: rank + 1, color: player.color, type: player.type,
        profileId: cfg.profileIds?.[index] ?? null, finishes: player.finished, captures: player.captured,
        ...(events ? { events: { ...events } } : {}),
        ...(player.status === 'forfeited' ? { forfeited: true } : {}),
        xp: 0, unlocks: []
      };
    })
  };
  if (!validRecord(record, edition)) throw new Error('The completed result failed validation.');
  return record;
}

function accumulate(totals: CareerTotals, seat: ResultSeat, rolls: number | null, sameRoute: boolean, expanded: boolean): void {
  if (expanded && totals.ranks.length === 4) totals.ranks.push(0, 0, 0, 0);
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

export function xpFor(seat: Pick<ResultSeat, 'rank' | 'finishes' | 'captures'>): number {
  return 20 + (seat.rank === 1 ? 30 : 0) + seat.finishes * 5 + Math.min(seat.captures, 10) * 2;
}

export function recordCompletion(ledger: CareerLedger, record: CompletedMatch): boolean {
  if (!validRecord(record, ledger.edition)) throw new Error('Invalid completed match.');
  if (ledger.receipts.includes(record.id)) return false;
  if (ledger.receipts.length >= MAX_RECEIPTS) throw new Error('The local match receipt limit has been reached.');
  if (record.completedAt <= (ledger.statisticsResetAt ?? -1)) {
    ledger.receipts.push(record.id);
    return true;
  }
  const category = [record.ruleset, record.mode, record.opponents, ...(record.playerCount ? [record.playerCount] : [])].join('/');
  const latest = { ...record, seats: record.seats.map(seat => ({ ...seat, xp: 0, unlocks: [] as AchievementId[] })) };
  const isForfeitEnd = record.completionReason === 'forfeit' || record.completionReason === 'abandoned';
  const trackedMoves = record.seats.reduce(
    (sum, s) => sum + (s.events ? s.events.manual + s.events.automatic + s.events.computer : 0),
    0
  );
  const preventForfeitFarming =
    record.completionReason === 'abandoned' ||
    (isForfeitEnd && (record.rolls === 0 || (record.seats.every(s => s.events !== undefined) && trackedMoves === 0)));

  for (const seat of latest.seats) {
    const profile = ledger.profiles.find(p => p.id === seat.profileId);
    if (!profile) {
      seat.profileId = null;
      continue;
    }
    if (preventForfeitFarming) {
      continue;
    }
    const isEffectiveWin = seat.rank === 1 && !seat.forfeited;
    const streak = profile.streak ??= readStreak(ledger, profile);
    streak.current = isEffectiveWin ? add(streak.current, 1) : 0;
    streak.best = Math.max(streak.current, streak.best);
    const expanded = record.seats.length > 4;
    accumulate(profile.totals, seat, record.rolls, false, expanded);
    accumulate(profile.categories[category] ??= emptyTotals(), seat, record.rolls, true, expanded);
    if (seat.forfeited || record.completedAt <= (ledger.progressionResetAt ?? -1)) continue;
    seat.xp = Math.min(xpFor(seat), Number.MAX_SAFE_INTEGER - profile.xp);
    profile.xp += seat.xp;
    const classicWin = isEffectiveWin && record.mode === 'classic';
    const earned: [AchievementId, boolean][] = [
      ['first-match', true],
      ['first-victory', isEffectiveWin],
      ['hard-classic', classicWin && record.hardAiEligible === true && record.opponents === 'hard' &&
        record.seats.slice(1).every(opponent => opponent.type === 'computer')],
      ['capture-ten', profile.totals.captures >= 10],
      ['reach-level-five', levelFor(profile.xp) >= 5],
      ['safe-victory', isEffectiveWin && seat.events?.captured === 0],
      ['match-ten', profile.totals.matches >= 10],
      ['finish-twenty', profile.totals.finishes >= 20],
      ['win-three', streak.current >= 3],
      ['four-human-win', classicWin && record.seats.length === 4 && record.opponents === 'local']
    ];
    for (const [id, granted] of earned) {
      if (!granted || profile.achievements.includes(id)) continue;
      profile.achievements.push(id);
      seat.unlocks.push(id);
    }
  }
  if (record.completedAt > (ledger.historyClearedAt ?? -1)) {
    ledger.history = [latest, ...ledger.history].sort((a, b) => b.completedAt - a.completedAt).slice(0, MAX_HISTORY);
  }
  ledger.receipts.push(record.id);
  return true;
}
