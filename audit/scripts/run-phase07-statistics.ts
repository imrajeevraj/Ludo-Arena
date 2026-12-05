import { strict as assert } from 'node:assert';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createProfile, decodeLedger, emptyLedger, recordCompletion } from '../../src/app/core/career/career-ledger';
import type { CompletedMatch } from '../../src/app/core/career/career.models';
import { MAX_HISTORY } from '../../src/app/core/career/career.models';
import { emptySeatMetrics, type CareerEdition } from '../../src/app/core/models/session.models';
import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../src/app/core/engine/board-routes';

const id = 'profile-00000000-0000-4000-8000-000000000001';
const categories = new Map<string, { wins: number; matches: number; distance: number }>();
const cases = [];
for (const edition of ['personal', 'commercial'] as CareerEdition[]) {
  let ledger = emptyLedger(edition);
  createProfile(ledger, id, 'Local player', 1);
  categories.clear();
  const repeats = 5_000;
  let wins = 0;
  let xp = 0;
  let repeatedTransactions = 0;
  let readBacks = 0;
  let rejected = 0;
  const work: number[] = [];
  for (let i = 0; i < repeats; i++) {
    const traditional = i % 3 === 0;
    const first = i % 2 === 0;
    const events = emptySeatMetrics();
    const rank = first ? 1 : 2;
    events.rolls = 15 + i % 6;
    events.manual = 2 + i % 4;
    events.automatic = traditional ? i % 5 : 0;
    events.distance = 20 + i % 13;
    events.captures = i % 8;
    const seat = { color: 'red' as const, type: 'human' as const, profileId: id,
      rank, events, captures: events.captures, finishes: first ? 4 : 2, xp: 0, unlocks: [] };
    const bot = { color: 'green' as const, type: 'computer' as const, profileId: null,
      rank: first ? 2 : 1, captures: 0, finishes: first ? 0 : 4, xp: 0, unlocks: [] };
    const record: CompletedMatch = {
      id: 'phase07-' + edition + '-' + i.toString(36),
      completedAt: 1700000000000 + i * 3, edition, mode: edition === 'commercial' || i % 5 < 2 ? 'classic' : 'strong',
      ruleset: traditional ? TRADITIONAL_RULESET : LEGACY_RULESET,
      opponents: i % 4 === 0 ? 'easy' : 'hard',
      rolls: events.rolls + 15, seats: first ? [seat, bot] : [bot, seat]
    };
    const category = [record.ruleset, record.mode, record.opponents].join('/');
    const expectation = categories.get(category) ?? { wins: 0, matches: 0, distance: 0 };
    expectation.matches++;
    expectation.distance += events.distance;
    if (first) { expectation.wins++; wins++; }
    categories.set(category, expectation);
    xp += 20 + (first ? 30 : 0) + seat.finishes * 5 + seat.captures * 2;
    const start = performance.now();
    assert.equal(recordCompletion(ledger, record), true);
    work.push(performance.now() - start);
    if (i % 5 === 0) {
      assert.equal(recordCompletion(ledger, record), false);
      repeatedTransactions++;
    }
    if (i % 17 === 0) {
      ledger = decodeLedger(JSON.stringify(ledger), edition);
      readBacks++;
    }
    if (edition === 'commercial' && i % 23 === 0) {
      assert.throws(() => recordCompletion(ledger, { ...record, mode: 'strong' }));
      rejected++;
    }
  }
  const { totals, categories: saved, achievements } = ledger.profiles[0];
  assert.equal(totals.matches, repeats);
  assert.equal(totals.wins, wins);
  assert.equal(totals.events.distance, 0);
  assert.equal(ledger.profiles[0].xp, xp);
  assert.equal(ledger.history.length, MAX_HISTORY);
  assert.equal(ledger.receipts.length, repeats);
  assert.equal(new Set(achievements).size, achievements.length);
  for (const [key, expected] of categories) {
    assert.equal(saved[key].matches, expected.matches);
    assert.equal(saved[key].wins, expected.wins);
    assert.equal(saved[key].events.distance, expected.distance);
  }
  work.sort((a, b) => a - b);
  cases.push({ edition, matches: repeats, repeatedTransactions, readBacks, rejected, wins, xp,
    partitions: categories.size, retainedMatches: ledger.history.length, retainedReceipts: ledger.receipts.length,
    payloadBytes: Buffer.byteLength(JSON.stringify(ledger)), reducerP95Ms: work[Math.ceil(work.length * 0.95) - 1] });
}
const report = { cases, duplicateRecords: 0, duplicateXP: 0, duplicateAchievements: 0, accountingMismatches: 0 };
mkdirSync('audit/phase-07/evidence/simulations', { recursive: true });
writeFileSync('audit/phase-07/evidence/simulations/statistical-simulation.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
