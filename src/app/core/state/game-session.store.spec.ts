import { describe, expect, it } from 'vitest';
import { MatchConfiguration } from '../models/session.models';
import { GameSessionStore, cloneMatchConfiguration } from './game-session.store';

function sampleConfig(): MatchConfiguration {
  return {
    players: [
      { id: 1, name: 'Alice', color: 'yellow', type: 'human' },
      { id: 2, name: 'Sentinel Bot', color: 'blue', type: 'computer' }
    ],
    gameMode: 'advantage',
    advantagePreset: 'custom',
    difficulty: 'hard',
    maxConsecutiveSixes: 0,
    extraTurnOnCapture: true,
    customProbabilities: {
      blueGreenSixPercent: 45,
      redYellowSixPercent: 12
    }
  };
}

describe('P02.4 — GameSessionStore Lifecycle & Immutable Configuration Signals', () => {
  it('enforces valid lifecycle transitions and deep-clones MatchConfiguration against external mutation', () => {
    const store = new GameSessionStore();
    expect(store.lifecycle()).toBe('NONE');
    expect(store.hasResumableMatch()).toBe(false);
    expect(store.hasCompletedMatch()).toBe(false);
    expect(store.buildSessionState({
      players: [],
      currentPlayerIndex: 0,
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      consecutiveSixes: 0,
      ranking: [],
      history: []
    })).toBeNull();

    store.enterConfiguring();
    expect(store.lifecycle()).toBe('CONFIGURING');

    const mutableInput = sampleConfig();
    store.activateSession({
      sessionId: 'sess-alpha-1',
      revision: 1,
      configuration: mutableInput,
      createdAt: 1000,
      updatedAt: 1000,
      lifecycle: 'ACTIVE',
      durable: true
    });

    // Mutating the caller's input object NEVER mutates store state, and returned config is deeply frozen!
    (mutableInput.players as unknown as { name: string }[])[0].name = 'Tampered';
    const readCfg = store.configuration()!;
    expect(() => {
      (readCfg.players as unknown as { name: string }[])[0].name = 'Tampered2';
    }).toThrow(TypeError);
    expect(store.configuration()!.players[0].name).toBe('Alice');

    // enterConfiguring does NOT overwrite an ACTIVE session unless explicitly paused/discarded/completed
    store.enterConfiguring();
    expect(store.lifecycle()).toBe('ACTIVE');

    store.markPaused();
    expect(store.lifecycle()).toBe('PAUSED');
    store.enterConfiguring();
    expect(store.lifecycle()).toBe('CONFIGURING');

    store.activateSession({
      sessionId: 'sess-alpha-1',
      revision: 2,
      configuration: cloneMatchConfiguration(sampleConfig()),
      createdAt: 1000,
      updatedAt: 2000,
      lifecycle: 'ACTIVE',
      durable: true,
      pendingRoll: { playerId: 1, dice: 6 }
    });
    expect(store.pendingRoll()).toEqual({ playerId: 1, dice: 6 });

    store.updateActiveConfiguration({ difficulty: 'easy', maxConsecutiveSixes: 3 });
    expect(store.configuration()!.difficulty).toBe('easy');
    expect(store.configuration()!.maxConsecutiveSixes).toBe(3);

    store.markCompleted(3000);
    expect(store.lifecycle()).toBe('COMPLETED');
    expect(store.completedAt()).toBe(3000);
    expect(store.pendingRoll()).toBeNull();

    const fullState = store.buildSessionState({
      players: [],
      currentPlayerIndex: 0,
      phase: 'GAME_OVER',
      dice: null,
      consecutiveSixes: 0,
      ranking: [1, 2],
      history: []
    });
    expect(fullState?.completedAt).toBe(3000);

    store.markDiscarded();
    expect(store.lifecycle()).toBe('DISCARDED');
    expect(store.sessionId()).toBeNull();
  });
});
