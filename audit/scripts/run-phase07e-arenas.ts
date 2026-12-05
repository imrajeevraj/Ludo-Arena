import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createAIStateSnapshot, createIsolatedSeededRng } from '../../src/app/core/ai/engine/ai-state-snapshot';
import { registerLookaheadProvider } from '../../src/app/core/ai/engine/lookahead-registry';
import { ExpectimaxEngine } from '../../src/app/core/ai/simulation/expectimax-engine';
import { SimulationEngine } from '../../src/app/core/ai/simulation/simulation-engine';
import { radialCell, validateBoardDefinition } from '../../src/app/core/engine/board-definitions';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { colorsForBoardType, VALID_DICE_FACES, type Player, type ValidDiceValue } from '../../src/app/core/models/game.models';
import type { PersistedGameV2 } from '../../src/app/core/models/persistence.models';
import { validatePersistedGameV2 } from '../../src/app/core/persistence/game-save-validator';
import { BotPlayerService } from '../../src/app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../src/app/core/services/dice.service';

const count = Number(process.argv[2] ?? 6);
assert.ok(count === 6 || count === 8);
const matches = Number(process.argv[3] ?? 20_000);
const tournament = process.argv.includes('--tournament');
assert.ok(Number.isSafeInteger(matches) && matches > 0);
const boardId = count === 6 ? 'hexagonal-arena' : 'octagonal-arena';
const seed = Number(process.env.LUDO_QA_ARENA_SEED ?? 20261200 + count);
assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffff_ffff);
const dice = new DiceProbabilityService();
dice.setPreset('strong');
const diceRng = createIsolatedSeededRng(seed);
const playRng = createIsolatedSeededRng(seed + 1);
const probabilityRng = createIsolatedSeededRng(seed + 2);
const roll = (rng: () => number) => (Math.floor(rng() * 6) + 1) as ValidDiceValue;
const difficulties = ['easy', 'medium', 'hard'] as const;
const timingSamples: Record<string, number[]> = { easy: [], medium: [], hard: [] };
const outcomes = Object.fromEntries(difficulties.map(level => [level, { seats: 0, wins: 0, ranks: 0, fallbacks: 0 }]));
const colors = colorsForBoardType(boardId);
const bots = new BotPlayerService();
registerLookaheadProvider(ExpectimaxEngine);
const result = {
  boardId, count, seed, requestedMatches: matches, completedMatches: 0, mixedDifficultyMatches: 0,
  totalRolls: 0, totalMoves: 0, captures: 0, maxRolls: 0, exactHomeMoves: 0, rankedSeats: 0,
  finishedPlayerSkips: 0, persistenceMatches: 0, roundTrips: 0, aiDifferentialStates: 0, aiDiceChecks: 0,
  pathCases: 0, routeTransitions: 0, reverseCoordinates: 0
};
const reportFolder = process.env.LUDO_QA_EVIDENCE ? process.env.LUDO_QA_EVIDENCE + '/simulations' : process.argv.includes('--phase07ef')
  ? 'audit/phase-07e-final/evidence/simulations' : process.argv.includes('--board-correction')
  ? 'audit/board-correction/evidence/simulations' : 'audit/phase-07e/evidence/simulations';
mkdirSync(reportFolder, { recursive: true });
const pathProof = new GameEngine(3, true, 'traditional-v2', boardId);
const board = pathProof.boardDefinition;
assert.ok(validateBoardDefinition(board).valid);
for (let sample = 0; !tournament && sample < 30_000; sample++) {
  const color = colors[sample % count];
  const route = pathProof.route.coordinates[color];
  const from = sample % route.length;
  const to = Math.min(from + roll(playRng), route.length - 1);
  for (let index = from; index <= to; index++) {
    const coord = pathProof.getCoordinate(color, index)!;
    const cell = radialCell(board, ...coord);
    assert.ok(cell && cell.point.x >= 0 && cell.point.x <= 1000 && cell.point.y >= 0 && cell.point.y <= 1000);
    if (index < to) assert.notDeepEqual(coord, route[index + 1]);
    result.routeTransitions++;
  }
  const capturePosition = from % pathProof.route.homeStart;
  const reverse = pathProof.getReverseTrack(color, capturePosition);
  assert.equal(reverse.length, capturePosition + 1);
  for (let step = 0; step < reverse.length; step++) {
    assert.deepEqual(reverse[step], route[capturePosition - step]);
    result.reverseCoordinates++;
  }
  result.pathCases++;
}

const probability = [];
dice.setRandomSource(probabilityRng);
for (const color of tournament ? [] : colors) {
  const faces = [0, 0, 0, 0, 0, 0];
  for (let index = 0; index < 100_000; index++) {
    faces[dice.roll(color, undefined, boardId) - 1]++;
    dice.releaseLock();
  }
  const expected = 100_000 / 6;
  const chiSquare = faces.reduce((sum, actual) => sum + (actual - expected) ** 2 / expected, 0);
  assert.ok(chiSquare < 20.515, color + ' exceeds chi-square critical value at p=0.001');
  probability.push({ color, faces, chiSquare });
}

function roundTrip(engine: GameEngine, session: string, revision: number): GameEngine {
  const completed = engine.phase === 'GAME_OVER';
  const snapshot: PersistedGameV2 = {
    version: 2, sessionId: session, revision,
    metadata: { createdAt: 1, updatedAt: revision, ...(completed ? { completedAt: revision } : {}) },
    configuration: {
      boardId, boardVersion: board.version, gameMode: 'classic', ruleset: 'traditional-v2',
      players: engine.players.map(({ id, name, color, type }) => ({ id, name, color, type })),
      difficulty: 'hard', maxConsecutiveSixes: 3, extraTurnOnCapture: true, advantagePreset: 'strong'
    },
    engine: {
      players: engine.players, phase: engine.phase as PersistedGameV2['engine']['phase'],
      currentPlayerIndex: engine.currentPlayerIndex, dice: engine.dice, consecutiveSixes: engine.consecutiveSixes,
      ranking: engine.ranking, history: engine.history, stats: engine.stats, accounting: engine.accounting
    },
    presentation: { diceDisplayByPlayer: [] }
  };
  const restored = validatePersistedGameV2(JSON.parse(JSON.stringify(snapshot)));
  assert.ok(restored.valid, restored.valid ? '' : restored.reason);
  const next = new GameEngine(3, true, 'traditional-v2', boardId);
  Object.assign(next, restored.state.engine);
  assert.deepEqual(createAIStateSnapshot(next), createAIStateSnapshot(engine));
  assert.deepEqual(next.accounting, engine.accounting);
  assert.deepEqual(next.stats, engine.stats);
  assert.deepEqual(next.history, engine.history);
  result.roundTrips++;
  return next;
}

const mixedMatches = tournament ? matches : Math.min(48, matches);
const wallStart = performance.now();
try {
  for (let match = 0; match < matches; match++) {
    // Each strategy takes each start order across successive games.
    const difficultyRotation = tournament ? match % 3 : match + Math.floor(match / count);
    const colorRotation = tournament ? Math.floor(match / 3) : match;
    const seatDifficulty = (seat: number) => difficulties[(seat + difficultyRotation) % 3];
    const players: Player[] = colors.map((_, seat) => ({
      id: seat + 1, name: 'CPU ' + (seat + 1), type: 'computer', color: colors[(seat + colorRotation) % count],
      tokens: [-1, -1, -1, -1], finished: 0, captured: 0
    }));
    let engine = new GameEngine();
    engine.start(players, boardId);
    const mixed = match < mixedMatches;
    const persistent = !tournament && match < Math.min(5000, matches);
    const session = boardId + '-' + match;
    let turns = 0;
    while (engine.phase !== 'GAME_OVER') {
      assert.ok(++turns <= 20_000, session + ' stalled');
      if (persistent && turns <= 10) engine = roundTrip(engine, session, turns);
      const seat = engine.currentPlayerIndex;
      assert.notEqual(engine.currentPlayer.finished, 4, session + ' phantom turn');
      const face = roll(diceRng);
      let simulated = !tournament && result.aiDifferentialStates < 30_000 ? createAIStateSnapshot(engine) : null;
      if (simulated) {
        for (const value of VALID_DICE_FACES) {
          const candidates = engine.legalMoves(value);
          assert.deepEqual(SimulationEngine.legalMoves(simulated, value), candidates);
          for (const token of candidates) {
            assert.equal(SimulationEngine.previewCaptures(simulated, token, value).length, engine.previewCaptures(token, value).length);
          }
          result.aiDiceChecks++;
        }
      }
      const outcome = engine.evaluateRoll(face);
      if (simulated) {
        const evaluated = SimulationEngine.evaluateRoll(simulated, face);
        assert.equal(outcome, evaluated.outcome);
        simulated = evaluated.state;
      }
      if (outcome === 'SELECTING_TOKEN') {
        const legal = engine.legalMoves(face);
        const progress = (token: number) => engine.currentPlayer.tokens[token];
        let chosen = legal[0];
        if (mixed) {
          const difficulty = seatDifficulty(seat);
          const time = performance.now();
          const decision = bots.decideMove(engine, difficulty, { simulationSeed: match * 20_000 + turns });
          timingSamples[difficulty].push(performance.now() - time);
          assert.ok(decision);
          if (decision.fallbackUsed) outcomes[difficulty].fallbacks++;
          chosen = decision.tokenIndex;
        } else if (playRng() < .25) {
          chosen = legal[Math.floor(playRng() * legal.length)];
        } else {
          for (const token of legal) if (progress(token) > progress(chosen)) chosen = token;
        }
        assert.ok(legal.includes(chosen), session + ' illegal move');
        const start = progress(chosen);
        const destination = start === -1 ? 0 : start + face;
        const targets = engine.previewCaptures(chosen, face);
        const movement = engine.move(chosen, face, 'computer');
        assert.equal(movement.captures, targets.length);
        assert.equal(progress(chosen), destination);
        assert.equal(movement.finished, destination === engine.route.finish);
        for (const target of targets) {
          assert.equal(engine.players.find(player => player.id === target.playerId)?.tokens[target.tokenIndex], -1);
        }
        if (movement.finished) result.exactHomeMoves++;
        engine.resolveTurn(face, movement.captures, movement.finished);
        if (simulated) {
          const move = SimulationEngine.applyMoveOnly(simulated, chosen, face);
          assert.equal(move.captures, movement.captures);
          assert.equal(move.finished, movement.finished);
          simulated = SimulationEngine.resolveTurn(move.state, face, move.captures, move.finished);
        }
      }
      if (simulated) {
        assert.deepEqual(simulated, createAIStateSnapshot(engine));
        result.aiDifferentialStates++;
      }
      if (engine.currentPlayerIndex !== seat && engine.players[(seat + 1) % count].finished === 4) result.finishedPlayerSkips++;
    }
    const ranking = engine.ranking.map(id => engine.players.find(player => player.id === id)!);
    assert.equal(ranking.length, count);
    assert.equal(new Set(engine.ranking).size, count);
    assert.ok(ranking.slice(0, -1).every(player => player.finished === 4));
    assert.ok(ranking.at(-1)!.finished < 4);
    if (persistent) {
      engine = roundTrip(engine, session, turns + 1);
      result.persistenceMatches++;
    }
    if (mixed) {
      ranking.forEach((player, index) => {
        const entry = outcomes[seatDifficulty(player.id - 1)];
        entry.seats++;
        entry.ranks += index + 1;
        if (index === 0) entry.wins++;
      });
      result.mixedDifficultyMatches++;
    }
    result.completedMatches++;
    result.totalRolls += engine.stats.totalRolls;
    result.totalMoves += engine.stats.totalMoves;
    result.captures += engine.stats.totalCaptures;
    result.maxRolls = Math.max(result.maxRolls, turns);
    result.rankedSeats += ranking.length;
    if ((match + 1) % 1000 === 0) console.log(boardId, match + 1, '/', matches);
  }
} finally {
  const ai = Object.fromEntries(difficulties.map(level => {
    const samples = timingSamples[level].sort((a, b) => a - b);
    return [level, { ...outcomes[level], decisions: samples.length,
      p95Ms: samples[Math.max(0, Math.ceil(samples.length * .95) - 1)] ?? null }];
  }));
  const summary = { ...result, status: result.completedMatches === matches ? 'passed' : 'incomplete',
    elapsedMs: performance.now() - wallStart, probability, ai,
    scope: 'Mixed games use all three shipped strategies and registered Hard lookahead. Remaining games use seeded legal selection and the same authoritative engine.' };
  writeFileSync(reportFolder + '/' + (tournament ? 'tournament-' : 'expanded-') + count + '.json',
    JSON.stringify(summary, null, 2) + '\n');
}
