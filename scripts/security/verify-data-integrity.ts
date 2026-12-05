import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createProfile, decodeLedger, deleteProfile, emptyLedger, recordCompletion } from '../../src/app/core/career/career-ledger';
import type { CompletedMatch } from '../../src/app/core/career/career.models';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { boardTypeForPlayerCount, colorsForBoardType } from '../../src/app/core/models/game.models';
import type { PersistedGameV2 } from '../../src/app/core/models/persistence.models';
import { migratePersistedGame } from '../../src/app/core/persistence/game-save-migrator';

const sizes = [2, 3, 4, 6, 8] as const;
const started = performance.now();
const matches = sizes.map(count => {
  const boardId = boardTypeForPlayerCount(count);
  const players = colorsForBoardType(boardId).slice(0, count).map((color, index) => ({
    id: index + 1, name: `QA seat ${index + 1}`, color, type: 'human' as const,
    tokens: [-1, -1, -1, -1], finished: 0, captured: 0
  }));
  const engine = new GameEngine(3, true, 'traditional-v2', boardId);
  engine.start(players, boardId);
  const state: PersistedGameV2 = {
    version: 2, sessionId: `phase08-board-${count}`, revision: 1,
    metadata: { createdAt: 1, updatedAt: 1 },
    configuration: { boardId, boardVersion: engine.boardDefinition.version, careerEdition: 'commercial',
      players, ruleset: 'traditional-v2', gameMode: 'classic',
      advantagePreset: 'strong', difficulty: 'medium', maxConsecutiveSixes: 3, extraTurnOnCapture: true },
    engine: { players, currentPlayerIndex: 0, phase: 'WAITING_FOR_ROLL', dice: null,
      ranking: [], history: [], consecutiveSixes: 0, stats: engine.stats, accounting: engine.accounting },
    presentation: { diceDisplayByPlayer: [] }
  };
  assert.equal(migratePersistedGame(state).status, 'SUCCESS');
  return state;
});

let random = 0x18bb65e4;
const change = (i: number) => {
  random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
  return (random % 997) + i + 1;
};
for (let i = 0; i < 10_000; i++) {
  const state = structuredClone(matches[i % matches.length]);
  const n = change(i);
  switch (i % 5) {
    case 0: state.engine.players[0].tokens[0] = 200 + n; break;
    case 1: state.engine.players[1].id = state.engine.players[0].id; break;
    case 2: state.engine.pendingRoll = { playerId: n + 9, dice: 1 }; break;
    case 3: state.engine.consecutiveSixes = -n; break;
    case 4: state.engine.stats!.totalRolls = -n; break;
  }
  assert.equal(migratePersistedGame(state).status, 'INVALID_DATA');
}

for (let i = 0; i < 1_000; i++) {
  const state = structuredClone(matches[i % matches.length]);
  const fixture = { ...state, configuration: { ...state.configuration, gameMode: 'advantage' } };
  assert.equal(migratePersistedGame(fixture).status, 'INVALID_DATA');
}

const ledger = emptyLedger('personal');
const profileId = 'profile-00000000-0000-4000-8000-000000000001';
createProfile(ledger, profileId, 'QA profile', 1);
const record: CompletedMatch = {
  id: 'phase08-career-fixture', completedAt: 2, edition: 'personal', ruleset: 'traditional-v2',
  mode: 'classic', opponents: 'medium', rolls: 30,
  seats: [
    { rank: 1, color: 'red', type: 'human', profileId, captures: 1, finishes: 4, xp: 0, unlocks: [] },
    { rank: 2, color: 'green', type: 'computer', profileId: null, captures: 0, finishes: 3, xp: 0, unlocks: [] }
  ]
};
assert.equal(recordCompletion(ledger, record), true);
const once = JSON.stringify(ledger);
for (let i = 0; i < 10_000; i++) assert.equal(recordCompletion(ledger, record), false);
assert.equal(JSON.stringify(ledger), once);
for (let i = 0; i < 10_000; i++) {
  const corrupted = JSON.parse(once);
  corrupted.profiles[0].totals.ranks[i % 4] = -change(i);
  assert.throws(() => decodeLedger(JSON.stringify(corrupted), 'personal'));
}
const removed = decodeLedger(once, 'personal');
deleteProfile(removed, profileId);
assert.equal(removed.history[0].seats[0].profileId, null);
assert.equal(removed.history[0].seats[0].xp, 0);
assert.equal(recordCompletion(removed, record), false);
assert.equal(removed.profiles.length, 0);

writeFileSync((process.env['LUDO_QA_EVIDENCE'] ?? 'audit/phase-08/evidence') + '/security/persistence-career-fixtures.json', JSON.stringify({
  status: 'PASS', elapsedMs: Math.round(performance.now() - started), seed: '0x18bb65e4', playerCounts: sizes,
  invalidSaveRejections: 10_000, invalidCareerRejections: 10_000, duplicateCompletionRejections: 10_000,
  incompatibleCommercialSaveRejections: 1_000, deletedProfileRedacted: true, deletedProfileResurrected: false,
  scope: 'Deterministic local validator and ledger fixtures'
}, null, 2) + '\n');
