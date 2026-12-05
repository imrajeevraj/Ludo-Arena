import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import { PersistedGame, validatePersistedGame } from './game-save-validator';

function validActiveSave(): PersistedGame {
  return {
    version: 1,
    players: [
      { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ],
    currentPlayerIndex: 0,
    phase: 'SELECTING_TOKEN',
    dice: 4,
    consecutiveSixes: 0,
    maxConsecutiveSixes: 3,
    gameMode: 'classic',
    advantagePreset: 'strong',
    difficulty: 'medium',
    customBlueSix: 35,
    customRedSix: 8,
    diceDisplayByPlayer: [[1, 4]]
  };
}

describe('P01.6 — Saved-Game Cross-Field Invariant Validator (REC-007, REC-016, REC-024b)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('accepts a valid active SELECTING_TOKEN snapshot and a valid terminal GAME_OVER snapshot with an unfinished final-ranked player', () => {
    const active = validActiveSave();
    expect(validatePersistedGame(active).valid).toBe(true);

    const terminal: PersistedGame = {
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 1 },
        { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [12, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 1,
      ranking: [1, 2, 3],
      phase: 'GAME_OVER',
      dice: null
    };
    expect(validatePersistedGame(terminal).valid).toBe(true);
  });

  it('rejects GAME_OVER snapshots when insufficient players finished or an unfinished player is ranked ahead of a finished player', () => {
    const premature = {
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [10, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      ranking: [1, 2],
      phase: 'GAME_OVER'
    };
    expect(validatePersistedGame(premature)).toEqual({
      valid: false,
      reason: 'GAME_OVER_INSUFFICIENT_FINISHED_PLAYERS'
    });

    const misordered = {
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [5, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      ranking: [1, 3, 2],
      phase: 'GAME_OVER'
    };
    expect(validatePersistedGame(misordered)).toEqual({
      valid: false,
      reason: 'GAME_OVER_UNFINISHED_PLAYER_RANKED_AHEAD_OF_FINISHED'
    });
  });

  it('rejects non-terminal snapshots where match completion is already reached or ranking disagrees with finished tokens', () => {
    const alreadyOver = {
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 1,
      ranking: [1],
      phase: 'WAITING_FOR_ROLL'
    };
    expect(validatePersistedGame(alreadyOver)).toEqual({
      valid: false,
      reason: 'ACTIVE_PHASE_MATCH_ALREADY_COMPLETE'
    });

    const unrankedFinished = {
      version: 1,
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 1,
      ranking: [],
      phase: 'WAITING_FOR_ROLL'
    };
    expect(validatePersistedGame(unrankedFinished)).toEqual({
      valid: false,
      reason: 'UNRANKED_FINISHED_PLAYER'
    });
  });

  it('discards corrupt snapshots on boot without mutating engine state or allowing invalid snapshots to re-enter gameplay', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 2 // Impossible: no legal moves from yard on 2
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;

    expect(app.screen).toBe('home');
    expect(app.engine.players).toEqual([]);
    expect(localStorage.getItem('ludo-arena-save')).toBeNull();
  });
});
