import { describe, expect, it } from 'vitest';
import { createAIStateSnapshot, hydrateDetachedEngineFromSnapshot } from '../ai/engine/ai-state-snapshot';
import { BoardAnalyzer } from '../ai/engine/board-analyzer';
import { SimulationEngine } from '../ai/simulation/simulation-engine';
import { buildRecord, createProfile, decodeLedger, emptyLedger, recordCompletion } from '../career/career-ledger';
import { colorsForBoardType, type Player } from '../models/game.models';
import type { PersistedGameV2 } from '../models/persistence.models';
import { validatePersistedGameV2 } from '../persistence/game-save-validator';
import { DiceProbabilityService } from '../services/dice.service';
import { radialCell, validateBoardDefinition } from './board-definitions';
import { GameEngine } from './game-engine';

for (const boardId of ['hexagonal-arena', 'octagonal-arena'] as const) {
  describe(boardId, () => {
    const profileId = 'profile-00000000-0000-4000-8000-000000000098';
    function start() {
      const players: Player[] = colorsForBoardType(boardId).map((color, index) => ({
        id: index + 1, name: color, color, type: index === 0 ? 'human' : 'computer',
        tokens: [-1, -1, -1, -1], finished: 0, captured: 0
      }));
      const engine = new GameEngine();
      engine.start(players, boardId);
      return engine;
    }
    function snapshot(engine: GameEngine): PersistedGameV2 {
      return {
        version: 2, sessionId: 'expanded-qualification', revision: 1,
        metadata: { createdAt: 1, updatedAt: 2, ...(engine.phase === 'GAME_OVER' ? { completedAt: 2 } : {}) },
        configuration: {
          boardId, boardVersion: engine.boardVersion, careerEdition: 'personal',
          profileIds: engine.players.map(p => p.id === 1 ? profileId : null),
          players: engine.players.map(({ id, name, color, type }) =>
            ({ id, name, color, type, ...(id === 2 ? { difficulty: 'easy' as const } : {}) })),
          ruleset: engine.ruleset, gameMode: 'classic', advantagePreset: 'strong', difficulty: 'hard',
          maxConsecutiveSixes: 3, extraTurnOnCapture: true
        },
        engine: {
          players: engine.players, phase: engine.phase as PersistedGameV2['engine']['phase'],
          currentPlayerIndex: engine.currentPlayerIndex, dice: engine.dice, consecutiveSixes: engine.consecutiveSixes,
          ranking: engine.ranking, history: engine.history, stats: engine.stats, accounting: engine.accounting
        },
        presentation: { diceDisplayByPlayer: [] }
      };
    }
    it('connects every symmetric shared route directly to its private lane and reverses its exact cells', () => {
      const engine = start();
      const board = engine.boardDefinition;
      expect(validateBoardDefinition(board).valid).toBe(true);
      expect(board.safeCellIds.length).toBe(2 * board.capacity);
      for (const seat of board.seats) {
        const coordinates = engine.route.coordinates[seat.color];
        expect(coordinates).toHaveLength(board.sharedTrackLength + 5);
        expect(seat.startCellId).toBe(seat.color + '-r1-c2');
        expect(seat.homeEntryCellId).toBe(seat.color + '-r0-c1');
        expect(radialCell(board, ...coordinates[0])?.id).toBe(seat.startCellId);
        expect(radialCell(board, ...coordinates[engine.route.homeStart - 1])?.id).toBe(seat.homeEntryCellId);
        expect(radialCell(board, ...coordinates[engine.route.homeStart])?.id).toBe(seat.homeLane[0].id);
        expect(engine.getReverseTrack(seat.color, engine.route.homeStart - 1))
          .toEqual(coordinates.slice(0, engine.route.homeStart).reverse());
      }
    });
    it('uses the same late-track captures, legal moves and turns in engine and AI simulation', () => {
      const engine = start();
      const position = engine.route.homeStart - 3;
      const destination = engine.getCoordinate(engine.players[0].color, position + 1)!;
      const opponents = engine.players.slice(1, 3);
      engine.players[0].tokens[0] = position;
      for (const opponent of opponents) {
        opponent.tokens[0] = engine.route.coordinates[opponent.color].findIndex(cell =>
          cell[0] === destination[0] && cell[1] === destination[1]);
        expect(opponent.tokens[0]).toBeGreaterThanOrEqual(0);
      }
      expect(opponents.some(opponent => opponent.tokens[0] > 57)).toBe(true);
      engine.evaluateRoll(1);
      const state = createAIStateSnapshot(engine);
      expect(BoardAnalyzer.getLegalMoves(state, 1)).toEqual(engine.legalMoves(1));
      const actual = engine.move(0, 1, 'automatic');
      const simulated = SimulationEngine.applyMoveOnly(state, 0, 1);
      expect(simulated.captures).toBe(2);
      expect(actual.captures).toBe(simulated.captures);
      engine.resolveTurn(1, actual.captures, actual.finished);
      expect(SimulationEngine.resolveTurn(simulated.state, 1, simulated.captures, simulated.finished).players)
        .toEqual(createAIStateSnapshot(engine).players);
    });
    it('preserves final-place token counts and atomically archives higher ranks with versioned geometry', () => {
      const engine = start();
      const finish = engine.route.finish;
      engine.players.slice(1, -1).forEach(p => {
        p.tokens.fill(finish);
        p.finished = 4;
      });
      engine.ranking = engine.players.slice(1, -1).map(p => p.id);
      engine.players[0].tokens = [finish, finish, finish, finish - 1];
      engine.players[0].finished = 3;
      const active = snapshot(engine);
      expect(validatePersistedGameV2(active).valid).toBe(true);
      expect(validatePersistedGameV2(active)).toMatchObject({
        state: { configuration: { players: active.configuration.players } }
      });
      expect(validatePersistedGameV2({
        ...active, configuration: { ...active.configuration, careerHardAi: true }
      })).toMatchObject({ valid: false, reason: 'INVALID_CAREER_AI_ELIGIBILITY' });
      expect(validatePersistedGameV2({
        ...active, configuration: { ...active.configuration, boardVersion: 3 }
      }).valid).toBe(false);
      engine.evaluateRoll(1);
      const movement = engine.move(3, 1, 'automatic');
      engine.resolveTurn(1, movement.captures, movement.finished);
      expect(engine.phase).toBe('GAME_OVER');
      const final = snapshot(engine);
      expect(validatePersistedGameV2(final).valid).toBe(true);
      const record = buildRecord(final, 'personal');
      const ledger = emptyLedger('personal');
      createProfile(ledger, profileId, 'Local player', 1);
      expect(recordCompletion(ledger, record)).toBe(true);
      expect(recordCompletion(ledger, record)).toBe(false);
      const reopened = decodeLedger(JSON.stringify(ledger), 'personal');
      expect(reopened.history[0]).toMatchObject({ boardId, boardVersion: 2, playerCount: engine.players.length });
      expect(reopened.profiles[0].totals.ranks[engine.players.length - 2]).toBe(1);
      expect(reopened.history[0].seats.at(-1)).toMatchObject({ rank: engine.players.length, finishes: 0, xp: 0 });
    });
    it('preserves legacy checkpoints and AI routes through their original exact Home position', () => {
      const engine = start();
      const currentFinish = engine.route.finish;
      engine.boardVersion = 1;
      expect(engine.route.finish).toBe(currentFinish + 1);
      engine.players[0].tokens = [currentFinish, -1, -1, -1];
      expect(validatePersistedGameV2(snapshot(engine)).valid).toBe(true);
      engine.evaluateRoll(1);
      const state = createAIStateSnapshot(engine);
      expect(state.boardVersion).toBe(1);
      expect(hydrateDetachedEngineFromSnapshot(state).route).toBe(engine.route);
      expect(SimulationEngine.applyMoveOnly(state, 0, 1).finished).toBe(true);
    });
    it('forces fair dice for every radial seat even when the service holds a Personal preset', () => {
      const dice = new DiceProbabilityService();
      dice.setPreset('strong');
      for (const color of colorsForBoardType(boardId)) {
        for (let face = 1; face <= 6; face++) {
          dice.setRandomSource(() => (face - .5) / 6);
          expect(dice.roll(color, undefined, boardId)).toBe(face);
          dice.releaseLock();
        }
      }
    });
  });
}
