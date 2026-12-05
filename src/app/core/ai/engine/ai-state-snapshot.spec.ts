import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { Player } from '../../models/game.models';
import {
  cloneAIStateSnapshot,
  createAIStateSnapshot,
  createIsolatedSeededRng,
  deriveDeterministicTurnSeed,
  hydrateDetachedEngineFromSnapshot
} from './ai-state-snapshot';

function samplePlayers(): Player[] {
  return [
    { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [0, 12, 52, 57], finished: 1, captured: 2 },
    { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, 8, 25, -1], finished: 0, captured: 0 }
  ];
}

describe('P03.2 — AIStateSnapshot Immutability & Deterministic Seed Isolation', () => {
  it('creates deeply frozen snapshots that cannot mutate live GameEngine state', () => {
    const engine = new GameEngine(3, true);
    engine.start(samplePlayers());
    engine.players[0].tokens = [0, 12, 52, 57];
    engine.players[0].finished = 1;
    engine.players[0].captured = 2;
    engine.players[1].tokens = [-1, 8, 25, -1];
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';

    const snapshot = createAIStateSnapshot(engine);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.players)).toBe(true);
    expect(Object.isFrozen(snapshot.players[0])).toBe(true);
    expect(Object.isFrozen(snapshot.players[0].tokens)).toBe(true);
    expect(Object.isFrozen(snapshot.ranking)).toBe(true);

    // Mutating original engine after snapshot creation does not alter snapshot
    engine.players[0].tokens[0] = 40;
    expect(snapshot.players[0].tokens[0]).toBe(0);

    // Direct mutation attempts on frozen snapshot throw in strict mode
    expect(() => {
      (snapshot.players[0].tokens as unknown as number[])[0] = 99;
    }).toThrow();
  });

  it('validates input boundaries and rejects malformed player counts, indices, phases, or token coordinates', () => {
    expect(() => createAIStateSnapshot(null as unknown as GameEngine)).toThrow();
    expect(() =>
      createAIStateSnapshot({
        players: [samplePlayers()[0]],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        dice: null,
        consecutiveSixes: 0,
        ranking: []
      })
    ).toThrow(/between 2 and 4 players/);

    expect(() =>
      createAIStateSnapshot({
        players: samplePlayers(),
        currentPlayerIndex: 5,
        phase: 'WAITING_FOR_ROLL',
        dice: null,
        consecutiveSixes: 0,
        ranking: []
      })
    ).toThrow(/currentPlayerIndex is out of bounds/);

    expect(() =>
      createAIStateSnapshot({
        players: samplePlayers(),
        currentPlayerIndex: 0,
        phase: 'INVALID_PHASE' as 'WAITING_FOR_ROLL',
        dice: null,
        consecutiveSixes: 0,
        ranking: []
      })
    ).toThrow(/Invalid engine phase/);

    expect(() =>
      createAIStateSnapshot({
        players: samplePlayers(),
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 9,
        consecutiveSixes: 0,
        ranking: []
      })
    ).toThrow(/Invalid dice value/);

    const badTokenPlayers = samplePlayers();
    badTokenPlayers[0] = { ...badTokenPlayers[0], tokens: [0, 99, -1, -1] };
    expect(() =>
      createAIStateSnapshot({
        players: badTokenPlayers,
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        dice: null,
        consecutiveSixes: 0,
        ranking: []
      })
    ).toThrow(/Invalid token positions/);
  });

  it('clones snapshots cleanly, hydrates detached engines, and produces deterministic isolated PRNG sequences', () => {
    const base = createAIStateSnapshot({
      players: samplePlayers(),
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 5,
      consecutiveSixes: 1,
      ranking: []
    });

    const cloned = cloneAIStateSnapshot(base, {
      currentPlayerIndex: 1,
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      consecutiveSixes: 0
    });
    expect(cloned.currentPlayerIndex).toBe(1);
    expect(cloned.dice).toBeNull();
    expect(base.currentPlayerIndex).toBe(0);
    expect(base.dice).toBe(5);

    const detached = hydrateDetachedEngineFromSnapshot(base);
    expect(detached.players[0].tokens).toEqual([0, 12, 52, 57]);
    expect(detached.dice).toBe(5);
    detached.players[0].tokens[0] = 33;
    expect(base.players[0].tokens[0]).toBe(0);

    const seedA = deriveDeterministicTurnSeed(base, 7, 'sess-123');
    const seedB = deriveDeterministicTurnSeed(base, 7, 'sess-123');
    const seedC = deriveDeterministicTurnSeed(base, 8, 'sess-123');
    expect(seedA).toBe(seedB);
    expect(seedA).not.toBe(seedC);

    const rng1 = createIsolatedSeededRng(seedA);
    const rng2 = createIsolatedSeededRng(seedB);
    const seq1 = Array.from({ length: 10 }, () => rng1());
    const seq2 = Array.from({ length: 10 }, () => rng2());
    expect(seq1).toEqual(seq2);
    expect(seq1.every(v => v >= 0 && v < 1)).toBe(true);
  });
});
