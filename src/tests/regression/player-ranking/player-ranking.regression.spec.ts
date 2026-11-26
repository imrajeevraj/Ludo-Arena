import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../../app/core/engine/game-engine';
import { Player } from '../../../app/core/models/game.models';

function createPlayers(count: number): Player[] {
  const colors = ['red', 'green', 'yellow', 'blue'] as const;
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    name: `Player ${idx + 1}`,
    color: colors[idx % 4],
    type: 'human',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
}

describe('Phase 00 Regression — Player Ranking & Engine Initialization (REC-005, REC-023)', () => {
  it('REC-005a: 2-player match immediately enters GAME_OVER when final token finishes by rolling 6', () => {
    const engine = new GameEngine();
    engine.start(createPlayers(2));
    engine.players[0].tokens = [57, 57, 57, 51];
    engine.players[0].finished = 3;
    engine.dice = 6;
    engine.phase = 'SELECTING_TOKEN';

    const outcome = engine.move(3, 6);
    expect(outcome.finished).toBe(true);
    engine.resolveTurn(6, outcome.captures, outcome.finished);

    expect(engine.phase).toBe('GAME_OVER');
    expect(engine.ranking).toEqual([1, 2]);
  });

  it('REC-005b: 4-player match does not grant a bonus turn to a player who just finished their 4th token on a 6', () => {
    const engine = new GameEngine();
    engine.start(createPlayers(4));
    engine.players[0].tokens = [57, 57, 57, 51];
    engine.players[0].finished = 3;
    engine.dice = 6;
    engine.phase = 'SELECTING_TOKEN';

    const outcome = engine.move(3, 6);
    engine.resolveTurn(6, outcome.captures, outcome.finished);

    expect(engine.ranking).toEqual([1]);
    expect(engine.currentPlayer.id).toBe(2);
    expect(engine.currentPlayer.finished).toBeLessThan(4);
  });

  it('REC-023: GameEngine.start rejects <2 players, >4 players, duplicate IDs, and duplicate colors', () => {
    const engine = new GameEngine();

    expect(() => engine.start([])).toThrow();
    expect(() => engine.start(createPlayers(1))).toThrow();
    expect(() => engine.start(createPlayers(5))).toThrow();

    const dupIds = createPlayers(2);
    dupIds[1].id = dupIds[0].id;
    expect(() => engine.start(dupIds)).toThrow();

    const dupColors = createPlayers(2);
    dupColors[1].color = dupColors[0].color;
    expect(() => engine.start(dupColors)).toThrow();
  });

  it('P01.1/P01.2: 3-player final-token six finish skips finished players and bounded nextTurn never loops infinitely', () => {
    const engine = new GameEngine();
    engine.start(createPlayers(3));
    // Player 1 already finished; Player 2 finishes 4th token on a 6 -> match must immediately end with [1, 2, 3]
    engine.players[0].tokens = [57, 57, 57, 57];
    engine.players[0].finished = 4;
    engine.ranking = [1];
    engine.currentPlayerIndex = 1;
    engine.players[1].tokens = [57, 57, 57, 51];
    engine.players[1].finished = 3;
    engine.dice = 6;
    engine.phase = 'SELECTING_TOKEN';

    const outcome = engine.move(3, 6);
    engine.resolveTurn(6, outcome.captures, outcome.finished);
    expect(engine.phase).toBe('GAME_OVER');
    expect(engine.ranking).toEqual([1, 2, 3]);

    // Bounded traversal safety when all players are marked finished
    const corrupted = new GameEngine();
    corrupted.start(createPlayers(3));
    for (const p of corrupted.players) {
      p.tokens = [57, 57, 57, 57];
      p.finished = 4;
    }
    corrupted.nextTurn();
    expect(corrupted.phase).toBe('GAME_OVER');
    expect(corrupted.ranking).toEqual([1, 2, 3]);
  });

  it('P01.1: Rejected move and rejected start() leave engine snapshot completely unchanged', () => {
    const engine = new GameEngine();
    engine.start(createPlayers(2));
    engine.players[0].tokens = [10, -1, -1, -1];
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    const snapshotBefore = JSON.stringify({
      players: engine.players,
      currentPlayerIndex: engine.currentPlayerIndex,
      dice: engine.dice,
      phase: engine.phase,
      history: engine.history,
      ranking: engine.ranking,
      consecutiveSixes: engine.consecutiveSixes
    });

    expect(() => engine.move(0, 2.5)).toThrow();
    expect(() => engine.move(0, 6)).toThrow();
    expect(() => engine.move(9, 4)).toThrow();
    expect(() => engine.move(1, 4)).toThrow();
    expect(() => engine.start([])).toThrow();

    const snapshotAfter = JSON.stringify({
      players: engine.players,
      currentPlayerIndex: engine.currentPlayerIndex,
      dice: engine.dice,
      phase: engine.phase,
      history: engine.history,
      ranking: engine.ranking,
      consecutiveSixes: engine.consecutiveSixes
    });
    expect(snapshotAfter).toBe(snapshotBefore);
  });
});
