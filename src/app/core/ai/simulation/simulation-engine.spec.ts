import { describe, expect, it } from 'vitest';
import { createAIStateSnapshot } from '../engine/ai-state-snapshot';
import { SimulationEngine } from './simulation-engine';

describe('P03.2 — SimulationEngine Transition Rules & Error Guards', () => {
  it('handles consecutive-sixes forfeiture, disabled sixes limit, third-six resolution, and bonus turns', () => {
    const snapshot = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [10, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [5, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      consecutiveSixes: 2,
      ranking: [],
      maxConsecutiveSixes: 3,
      extraTurnOnCapture: true
    });

    expect(SimulationEngine.wouldExceedConsecutiveSixes(snapshot, 99)).toBe(false);
    expect(SimulationEngine.wouldExceedConsecutiveSixes(snapshot, 6)).toBe(true);
    const forfeit = SimulationEngine.evaluateRoll(snapshot, 6);
    expect(forfeit.outcome).toBe('CONSECUTIVE_SIXES_FORFEIT');
    expect(forfeit.state.currentPlayerIndex).toBe(1);
    expect(forfeit.state.consecutiveSixes).toBe(0);
    expect(forfeit.state.phase).toBe('WAITING_FOR_ROLL');

    // When maxConsecutiveSixes === 0 (disabled), a 3rd consecutive 6 is allowed!
    const noLimitSnapshot = createAIStateSnapshot({
      ...snapshot,
      maxConsecutiveSixes: 0
    });
    expect(SimulationEngine.wouldExceedConsecutiveSixes(noLimitSnapshot, 6)).toBe(false);
    const allowedSix = SimulationEngine.evaluateRoll(noLimitSnapshot, 6);
    expect(allowedSix.outcome).toBe('SELECTING_TOKEN');
    const afterMove = SimulationEngine.applyMoveAndResolveTurn(allowedSix.state, 0, 6);
    expect(afterMove.state.currentPlayerIndex).toBe(0);
    expect(afterMove.state.consecutiveSixes).toBe(3);

    // When maxConsecutiveSixes === 3 and consecutiveSixes === 1, rolling 6 and moving triggers post-move 2nd six bonus turn,
    // whereas if consecutiveSixes was already 2 in resolveTurn, it advances to nextTurn
    const postMoveThirdSix = SimulationEngine.resolveTurn(
      createAIStateSnapshot({ ...snapshot, phase: 'RESOLVING_TURN', dice: 6, consecutiveSixes: 2 }),
      6,
      0
    );
    expect(postMoveThirdSix.currentPlayerIndex).toBe(1);
    expect(postMoveThirdSix.consecutiveSixes).toBe(0);
  });

  it('excludes finished players in 3P/4P turn order and finalizes GAME_OVER when N-1 players finish', () => {
    const snapshot3P = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [54, 57, 57, 57], finished: 3, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [10, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      ranking: [2]
    });

    const terminal = SimulationEngine.applyMoveAndResolveTurn(snapshot3P, 0, 3);
    expect(terminal.finished).toBe(true);
    expect(terminal.state.phase).toBe('GAME_OVER');
    expect(terminal.state.ranking).toEqual([2, 1, 3]);
    expect(terminal.state.dice).toBeNull();

    // Calling resolveTurn on an already GAME_OVER state returns GAME_OVER with null dice
    expect(SimulationEngine.resolveTurn(terminal.state, 3, 0).phase).toBe('GAME_OVER');

    // Calling evaluateRoll when current player is already finished advances turn safely
    const finishedActive = createAIStateSnapshot({
      ...snapshot3P,
      currentPlayerIndex: 1,
      phase: 'WAITING_FOR_ROLL',
      dice: null
    });
    const skipped = SimulationEngine.evaluateRoll(finishedActive, 4);
    expect(skipped.outcome).toBe('NO_LEGAL_MOVES');
    expect(skipped.state.currentPlayerIndex).toBe(2);
  });

  it('rejects invalid phases, dice mismatches, and illegal token indices without mutating input snapshot', () => {
    const base = createAIStateSnapshot({
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'computer', tokens: [10, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [5, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 4,
      consecutiveSixes: 0,
      ranking: []
    });

    expect(() => SimulationEngine.evaluateRoll(base, 4)).toThrow(/Cannot evaluate roll in phase/);
    expect(() =>
      SimulationEngine.evaluateRoll(
        createAIStateSnapshot({ ...base, phase: 'WAITING_FOR_ROLL', dice: null }),
        9
      )
    ).toThrow(/Dice roll must be/);
    expect(() =>
      SimulationEngine.applyMoveOnly(
        createAIStateSnapshot({ ...base, phase: 'WAITING_FOR_ROLL', dice: null }),
        0,
        4
      )
    ).toThrow(/A token cannot be moved now/);
    expect(() =>
      SimulationEngine.applyMoveOnly(
        createAIStateSnapshot({ ...base, dice: null }),
        0,
        4
      )
    ).toThrow(/No valid authoritative dice roll/);
    expect(() => SimulationEngine.applyMoveOnly(base, 0, 5)).toThrow(/does not match/);
    expect(() => SimulationEngine.applyMoveOnly(base, 1, 4)).toThrow(/Illegal move/);
    expect(() => SimulationEngine.applyMoveOnly(base, 9, 4)).toThrow(/Token index must be/);
    expect(() =>
      SimulationEngine.applyMoveOnly(
        createAIStateSnapshot({ ...base, ranking: [1] }),
        0,
        4
      )
    ).toThrow(/not eligible to move/);
    expect(() => SimulationEngine.resolveTurn(base, 9, 0)).toThrow(/invalid dice value/);
    expect(() => SimulationEngine.resolveTurn(base, 4, -1)).toThrow(/non-negative integer/);
    expect(base.players[0].tokens).toEqual([10, -1, -1, -1]);
  });
});
