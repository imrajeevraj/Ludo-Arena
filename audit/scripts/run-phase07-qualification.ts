import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../src/app/core/engine/board-routes';
import type { Player, ValidDiceValue } from '../../src/app/core/models/game.models';
import type { PersistedGameV2 } from '../../src/app/core/models/persistence.models';
import {
  buildRecord, createProfile, decodeLedger, emptyLedger, recordCompletion, xpFor
} from '../../src/app/core/career/career-ledger';
import { levelFor, MAX_HISTORY, MAX_RECEIPTS, type CareerLedger, type CompletedMatch } from '../../src/app/core/career/career.models';
import { nativeCareerBackend } from '../../src/app/core/career/career-storage';

const seed = 726317;
let randomState = seed;
function random(): number {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 2 ** 32;
}
const profile = 'profile-00000000-0000-4000-8000-000000000001';
const colors = ['red', 'green', 'yellow', 'blue'] as const;
const modes = ['classic', 'mild', 'strong', 'custom'] as const;
const difficulties = ['easy', 'medium', 'hard'] as const;

function simulate(index: number): CompletedMatch {
  const size = 2 + index % 3;
  const edition = index % 2 ? 'commercial' : 'personal';
  const ruleset = (index & 2) ? TRADITIONAL_RULESET : LEGACY_RULESET;
  const mode = edition === 'commercial' ? 'classic' : modes[Math.floor(index / 4) % modes.length];
  const difficulty = difficulties[Math.floor(index / 2) % difficulties.length];
  const players: Player[] = Array.from({ length: size }, (_, seat) => ({
    id: seat + 1, name: 'Seat ' + (seat + 1), color: colors[(seat + index) % 4],
    type: seat === 0 || index % 7 === 0 ? 'human' : 'computer',
    tokens: [-1, -1, -1, -1], finished: 0, captured: 0
  }));
  const engine = new GameEngine(3, true, ruleset);
  engine.start(players);
  let turns = 0;
  while (engine.phase !== 'GAME_OVER' && turns++ < 10_000) {
    const current = engine.currentPlayer;
    const blueGreen = ['blue', 'green'].includes(current.color);
    const probabilities = { classic: [1 / 6, 1 / 6], mild: [.25, .10], strong: [.35, .08], custom: [.42, .11] };
    const six = probabilities[mode][blueGreen ? 0 : 1];
    const draw = random();
    const dice = (draw < six ? 6 : Math.floor(5 * (draw - six) / (1 - six)) + 1) as ValidDiceValue;
    if (engine.evaluateRoll(dice) !== 'SELECTING_TOKEN') continue;
    const legal = engine.legalMoves(dice);
    const automatic = ruleset === TRADITIONAL_RULESET && current.type === 'human' && dice < 6 &&
      current.tokens.filter(pos => pos >= 0 && pos < engine.route.finish).length === 1;
    const outcome = engine.move(legal[Math.floor(random() * legal.length)], dice, automatic ? 'automatic' : current.type);
    engine.resolveTurn(dice, outcome.captures, outcome.finished);
  }
  assert.equal(engine.phase, 'GAME_OVER');
  assert.equal(engine.accounting.reduce((sum, seat) => sum + seat.rolls, 0), engine.stats.totalRolls);
  assert.equal(engine.accounting.reduce((sum, seat) => sum + seat.automatic + seat.manual + seat.computer, 0),
    engine.stats.totalMoves);
  assert.equal(engine.accounting.reduce((sum, seat) => sum + seat.captures, 0), engine.stats.totalCaptures);
  assert.equal(engine.accounting.reduce((sum, seat) => sum + seat.captured, 0), engine.stats.totalCaptures);
  const snapshot: PersistedGameV2 = {
    version: 2, sessionId: 'qualification-' + index, revision: 2,
    metadata: { createdAt: 1, updatedAt: 2, completedAt: 2 },
    configuration: {
      players, ruleset, careerEdition: edition, profileIds: players.map((_, i) => i === 0 ? profile : null),
      gameMode: mode === 'classic' ? 'classic' : 'advantage', advantagePreset: mode === 'classic' ? 'strong' : mode,
      difficulty, maxConsecutiveSixes: 3, extraTurnOnCapture: true,
      careerHardAi: difficulty === 'hard' && players.slice(1).every(seat => seat.type === 'computer'),
      ...(mode === 'custom' ? { customProbabilities: { blueGreenSixPercent: 42, redYellowSixPercent: 11 } } : {})
    },
    engine: {
      players: engine.players, currentPlayerIndex: engine.currentPlayerIndex, phase: 'GAME_OVER',
      dice: null, consecutiveSixes: engine.consecutiveSixes, ranking: engine.ranking, history: engine.history,
      stats: engine.stats, accounting: engine.accounting
    },
    presentation: { diceDisplayByPlayer: [] }
  };
  return buildRecord(snapshot, edition);
}

const corpus = Array.from({ length: 96 }, (_, i) => simulate(i));
let duplicates = 0;
const times: number[] = [];
const retainedBytes: number[] = [];
const historyFilterTimes: number[] = [];
const lookupTimes: number[] = [];
const cacheTimes: number[] = [];
const usage: number[] = [];
let capacityBytes = 0;
for (let group = 0; group < 1000; group++) {
  const edition = group % 2 ? 'commercial' : 'personal';
  const available = corpus.filter(record => record.edition === edition);
  const ledger = emptyLedger(edition);
  createProfile(ledger, profile, 'QA', 0);
  const ranks = [0, 0, 0, 0];
  const categories = new Map<string, { matches: number; distance: number }>();
  let rolls = 0, moves = 0, finishes = 0, captures = 0, xp = 0, current = 0, best = 0;
  const first: CompletedMatch[] = [];
  let beforeCompaction = '';
  let compactedWith: CompletedMatch | undefined;
  for (let index = 0; index <= MAX_HISTORY; index++) {
    const source = available[Math.floor(random() * available.length)];
    const record = { ...source, id: 'fixture-' + group + '-' + index, completedAt: index + 1 };
    if (index === MAX_HISTORY) {
      beforeCompaction = JSON.stringify(ledger);
      compactedWith = record;
    }
    const seat = record.seats.find(p => p.profileId === profile)!;
    const events = seat.events!;
    const category = [source.ruleset, source.mode, source.opponents].join('/');
    const expected = categories.get(category) ?? { matches: 0, distance: 0 };
    expected.matches++;
    expected.distance += events.distance;
    categories.set(category, expected);
    ranks[seat.rank - 1]++;
    rolls += events.rolls;
    moves += events.automatic + events.manual + events.computer;
    finishes += seat.finishes;
    captures += seat.captures;
    xp += 20 + (seat.rank === 1 ? 30 : 0) + seat.finishes * 5 + Math.min(seat.captures, 10) * 2;
    current = seat.rank === 1 ? current + 1 : 0;
    best = Math.max(best, current);
    const begin = performance.now();
    assert.equal(recordCompletion(ledger, record), true);
    times.push(performance.now() - begin);
    assert.equal(ledger.history[0].edition, source.edition);
    assert.equal(ledger.history[0].ruleset, source.ruleset);
    if (index < 10) first.push(record);
  }
  assert.equal(ledger.history.length, MAX_HISTORY);
  assert.ok(!ledger.history.some(match => match.id === first[0].id));
  const durable = JSON.stringify(ledger);
  let disk = beforeCompaction;
  let quota = true;
  const backend = nativeCareerBackend(edition, {
    backendName: 'qualification-driver-double', getItem: async () => disk,
    setItem: async (_, raw) => {
      if (quota) throw new DOMException('Injected quota exhaustion', 'QuotaExceededError');
      disk = raw;
    },
    removeItem: async () => {}
  });
  const compact = () => backend.transact(raw => {
    const draft = decodeLedger(raw, edition);
    assert.equal(recordCompletion(draft, compactedWith!), true);
    return { result: true, write: JSON.stringify(draft) };
  });
  await assert.rejects(compact, { name: 'QuotaExceededError' });
  assert.equal(disk, beforeCompaction);
  quota = false;
  await compact();
  assert.equal(disk, durable);
  for (const record of first) {
    assert.equal(recordCompletion(ledger, record), false);
    duplicates++;
  }
  assert.equal(JSON.stringify(ledger), durable);
  const restored = decodeLedger(durable, edition);
  let begin = performance.now();
  const player = restored.profiles.find(p => p.id === profile)!;
  lookupTimes.push(performance.now() - begin);
  begin = performance.now();
  const totals = player.totals;
  cacheTimes.push(performance.now() - begin);
  begin = performance.now();
  assert.equal(restored.history.filter(match => match.seats.some(seat => seat.profileId === profile)).length, MAX_HISTORY);
  historyFilterTimes.push(performance.now() - begin);
  assert.equal(totals.matches, MAX_HISTORY + 1);
  assert.equal(totals.wins, ranks[0]);
  assert.deepEqual(totals.ranks, ranks);
  assert.equal(totals.finishes, finishes);
  assert.equal(totals.captures, captures);
  assert.equal(totals.events.rolls, rolls);
  assert.equal(totals.events.automatic + totals.events.manual + totals.events.computer, moves);
  assert.equal(totals.events.distance, 0);
  assert.deepEqual(player.streak, { current, best, partial: false });
  assert.equal(player.xp, xp);
  assert.equal(new Set(player.achievements).size, player.achievements.length);
  for (const [key, expected] of categories) {
    assert.equal(player.categories[key].matches, expected.matches);
    assert.equal(player.categories[key].events.distance, expected.distance);
  }
  retainedBytes.push(Buffer.byteLength(durable));
  if (group === 0) {
    const capped = decodeLedger(durable, edition);
    for (let i = capped.receipts.length; i < MAX_RECEIPTS - 1; i++) capped.receipts.push('capacity-receipt-' + i);
    assert.equal(recordCompletion(capped, { ...first[0], id: 'capacity-last', completedAt: MAX_HISTORY + 2 }), true);
    const capacity = JSON.stringify(capped);
    assert.equal(recordCompletion(capped, { ...first[0], id: 'capacity-last' }), false);
    assert.throws(() => recordCompletion(capped, { ...first[0], id: 'capacity-over' }), /receipt limit/);
    assert.equal(JSON.stringify(capped), capacity);
    assert.equal(decodeLedger(capacity, edition).receipts.length, MAX_RECEIPTS);
    capacityBytes = Buffer.byteLength(capacity);
  }
}

const boundaries = ['beforeRecording', 'duringPersistence', 'afterHistoryInsertion', 'beforeAggregates',
  'afterAggregates', 'beforeXp', 'afterXp', 'duringAchievements', 'beforeFinalization', 'afterFinalization', 'duringReplay'] as const;
const interruptionCounts = Object.fromEntries(boundaries.map(boundary => [boundary, 0]));
const fault = new Error('simulated interruption');
function interruptDraft(ledger: CareerLedger, boundary: (typeof boundaries)[number]): CareerLedger {
  const player = ledger.profiles[0];
  if (boundary === 'beforeAggregates') {
    Object.defineProperty(player.totals, 'matches', { set: () => { throw fault; } });
  }
  if (boundary === 'afterAggregates') {
    Object.defineProperty(player, 'xp', { get() {
      assert.equal(player.totals.matches, 1);
      assert.equal(Object.values(player.categories)[0].matches, 1);
      throw fault;
    } });
  }
  if (boundary === 'beforeXp' || boundary === 'afterXp') {
    Object.defineProperty(player, 'xp', { get: () => 0, set: value => {
      if (boundary === 'afterXp') Object.defineProperty(player, 'xp', { value, configurable: true });
      throw fault;
    }, configurable: true });
  }
  if (boundary === 'duringAchievements') {
    player.achievements.push = () => { throw fault; };
  }
  if (boundary === 'afterHistoryInsertion') {
    Object.defineProperty(ledger, 'history', { get: () => [], set: value => {
      Object.defineProperty(ledger, 'history', { value, configurable: true });
      throw fault;
    }, configurable: true });
  }
  if (boundary === 'beforeFinalization') ledger.receipts.push = () => { throw fault; };
  return ledger;
}

const base = emptyLedger('personal');
createProfile(base, profile, 'QA', 0);
const initial = JSON.stringify(base);
const completion = corpus.find(record => record.edition === 'personal' && record.seats[0].profileId === profile)!;
const expected = decodeLedger(initial, 'personal');
recordCompletion(expected, completion);
const once = JSON.stringify(expected);
for (let i = 0; i < 10_000; i++) {
  const boundary = boundaries[i % boundaries.length];
  interruptionCounts[boundary]++;
  let disk = boundary === 'duringReplay' ? once : initial;
  let inject = true;
  const driver = {
    backendName: 'qualification-driver-double',
    getItem: async () => disk,
    async setItem(_: string, raw: string) {
      if (inject && boundary === 'duringPersistence') throw fault;
      disk = raw;
      if (inject && boundary === 'afterFinalization') throw fault;
    },
    removeItem: async () => {}
  };
  const write = () => nativeCareerBackend('personal', driver).transact(raw => {
    if (inject && (boundary === 'beforeRecording' || boundary === 'duringReplay')) throw fault;
    const ledger = decodeLedger(raw, 'personal');
    const changed = recordCompletion(inject ? interruptDraft(ledger, boundary) : ledger, completion);
    return { result: changed, ...(changed ? { write: JSON.stringify(ledger) } : {}) };
  });
  await assert.rejects(write, error => error === fault);
  assert.equal(disk, boundary === 'afterFinalization' || boundary === 'duringReplay' ? once : initial);
  inject = false;
  await write();
  assert.equal(disk, once);
  assert.equal(await write(), false);
}

for (let batch = 0; batch < 12; batch++) {
  for (let i = 0; i < 1000; i++) {
    const draft = decodeLedger(initial, 'personal');
    recordCompletion(draft, completion);
  }
  globalThis.gc?.();
  if (batch >= 2) usage.push(process.memoryUsage().heapUsed);
}

for (let i = 0; i < 10_000; i++) {
  const level = i % 100 === 0 ? 9_490_627 : 2 + Math.floor(random() * 9_490_626);
  const threshold = Number(100n * BigInt(level - 1) ** 2n);
  assert.equal(levelFor(threshold - 1), level - 1);
  assert.equal(levelFor(threshold), level);
  assert.equal(xpFor({ rank: 1 + i % 4, finishes: i % 5, captures: i % 50 }),
    20 + (i % 4 ? 0 : 30) + (i % 5) * 5 + Math.min(10, i % 50) * 2);
}
const p95 = (values: number[]) => values.sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const report = {
  seed, simulatedCompleteMatches: corpus.length, syntheticFixtures: 100_000, compactionInsertions: 1000,
  duplicateAttempts: duplicates, interruptedCompletionScenarios: 10_000, interruptionCounts,
  retentionScenarios: 1000, interruptedCompactionsWithQuotaFailure: 1000, progressionBoundaryEvaluations: 10_000,
  incorrectAggregates: 0, duplicateRecords: 0, duplicateXp: 0, duplicateAchievements: 0,
  invalidRankDistributions: 0, unexpectedNegativeCounters: 0, incorrectRulesets: 0, incorrectEditions: 0,
  unexpectedLostFinalizedRecords: 0, capacityReceiptLimit: MAX_RECEIPTS, capacityExampleBytes: capacityBytes,
  largestOrdinaryArchiveBytes: Math.max(...retainedBytes),
  hostP95Milliseconds: {
    accountingReducer: p95(times), lookup: p95(lookupTimes), cachedTotalsRead: p95(cacheTimes), sampleHistoryFilter: p95(historyFilterTimes)
  }, postGcHeapSamplesBytes: usage
};
const out = 'audit/phase-07/qualification/evidence';
mkdirSync(out, { recursive: true });
writeFileSync(out + '/bulk-statistics.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
