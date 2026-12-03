import assert from 'node:assert/strict';
import { readJson } from './release-checks.mjs';

const tournament = readJson(process.argv[2]);
const expected = tournament.competitions.length * 10_000;
assert.ok(expected > 0);
assert.equal(tournament.totalTournamentMatchesAttempted, expected);
assert.equal(tournament.totalTournamentMatchesCompleted, expected);
assert.equal(tournament.totalStalledMatches, 0);
assert.equal(tournament.totalInvalidMoves, 0);
const productionCompetitions = tournament.competitions.filter(row => row.focalCompetitor !== 'new_expert');
assert.ok(productionCompetitions.every(row => row.meetsStrengthTarget),
  'One or more production competitions missed the inherited strength target');
