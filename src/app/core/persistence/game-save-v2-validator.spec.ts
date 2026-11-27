import { describe, expect, it } from 'vitest';
import { PersistedGameV2 } from '../models/persistence.models';
import { hasDangerousPrototypeKeys, validatePersistedGameV2 } from './game-save-validator';

function makeValidV2(): PersistedGameV2 {
  return {
    version: 2,
    sessionId: 'sess-test-001',
    revision: 3,
    lastWriterTabId: 'tab-alpha-1',
    metadata: {
      createdAt: 1700000000000,
      updatedAt: 1700000005000
    },
    configuration: {
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human' },
        { id: 2, name: 'Bot', color: 'yellow', type: 'computer' }
      ],
      gameMode: 'advantage',
      advantagePreset: 'custom',
      difficulty: 'hard',
      maxConsecutiveSixes: 0,
      extraTurnOnCapture: true,
      customProbabilities: {
        blueGreenSixPercent: 40,
        redYellowSixPercent: 15
      }
    },
    engine: {
      players: [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 1 },
        { id: 2, name: 'Bot', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      phase: 'SELECTING_TOKEN',
      dice: 5,
      consecutiveSixes: 1500, // Legitimate >1000 streak under No-Limit mode (P02.7 §5)
      ranking: [],
      history: [{ playerId: 1, dice: 6, captures: 0, timestamp: 1700000001000 }],
      stats: {
        totalRolls: 1501,
        totalMoves: 1500,
        totalCaptures: 1,
        totalSixes: 1500
      }
    },
    presentation: {
      diceDisplayByPlayer: [[1, 5]]
    }
  };
}

describe('P02.7 §5 & Section 8 — PersistedGameV2 Validator & Security Guards', () => {
  it('accepts valid V2 snapshots including consecutiveSixes > 1000 under safe-integer policy and valid pendingRoll', () => {
    const valid = makeValidV2();
    const res = validatePersistedGameV2(valid);
    expect(res.valid).toBe(true);

    const withPendingRoll: PersistedGameV2 = {
      ...makeValidV2(),
      engine: {
        ...makeValidV2().engine,
        phase: 'WAITING_FOR_ROLL',
        dice: null,
        pendingRoll: { playerId: 1, dice: 6 }
      }
    };
    const prCheck = validatePersistedGameV2(withPendingRoll);
    expect(prCheck.valid).toBe(true);
    if (prCheck.valid) {
      expect(prCheck.state.engine.pendingRoll).toEqual({ playerId: 1, dice: 6 });
    }
  });

  it('rejects prototype-pollution keys (__proto__, constructor, prototype) and deep object bombs', () => {
    const pollutedJson = JSON.parse(
      '{"version":2,"__proto__":{"polluted":true},"sessionId":"sess-1","revision":1}'
    );
    expect(hasDangerousPrototypeKeys(pollutedJson)).toBe(true);
    expect(validatePersistedGameV2(pollutedJson)).toEqual({
      valid: false,
      reason: 'DANGEROUS_OBJECT_KEYS'
    });

    const nestedConstructor = {
      ...makeValidV2(),
      metadata: JSON.parse('{"createdAt":1,"updatedAt":2,"constructor":{"bad":1}}')
    };
    expect(validatePersistedGameV2(nestedConstructor)).toEqual({
      valid: false,
      reason: 'DANGEROUS_OBJECT_KEYS'
    });

    // Excessive depth (>12) rejected
    let deep: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 15; i++) {
      deep = { child: deep };
    }
    expect(hasDangerousPrototypeKeys(deep)).toBe(true);
  });

  it('enforces bounded V2 history capacity (<= 250), pendingRoll phase/player invariants, and configuration parity', () => {
    const oversizedHistory = makeValidV2();
    oversizedHistory.engine.history = Array.from({ length: 251 }, (_, idx) => ({
      playerId: 1,
      dice: 6,
      captures: 0,
      timestamp: 1700000000000 + idx
    }));
    expect(validatePersistedGameV2(oversizedHistory)).toEqual({
      valid: false,
      reason: 'HISTORY_EXCEEDS_CAPACITY'
    });

    const illegalPendingInSelect = makeValidV2();
    illegalPendingInSelect.engine.pendingRoll = { playerId: 1, dice: 4 };
    expect(validatePersistedGameV2(illegalPendingInSelect)).toEqual({
      valid: false,
      reason: 'INVALID_PENDING_ROLL_CHECKPOINT'
    });

    const mismatchedPendingPlayer = makeValidV2();
    mismatchedPendingPlayer.engine.phase = 'WAITING_FOR_ROLL';
    mismatchedPendingPlayer.engine.dice = null;
    mismatchedPendingPlayer.engine.pendingRoll = { playerId: 2, dice: 4 };
    expect(validatePersistedGameV2(mismatchedPendingPlayer)).toEqual({
      valid: false,
      reason: 'INVALID_PENDING_ROLL_CHECKPOINT'
    });

    const configMismatch = makeValidV2();
    configMismatch.configuration = {
      ...configMismatch.configuration,
      players: [
        { id: 1, name: 'DifferentName', color: 'red', type: 'human' },
        { id: 2, name: 'Bot', color: 'yellow', type: 'computer' }
      ]
    };
    expect(validatePersistedGameV2(configMismatch)).toEqual({
      valid: false,
      reason: 'CONFIGURATION_PLAYERS_MISMATCH'
    });

    const unsafeSixes = makeValidV2();
    unsafeSixes.engine.consecutiveSixes = Number.MAX_SAFE_INTEGER + 1;
    expect(validatePersistedGameV2(unsafeSixes)).toEqual({
      valid: false,
      reason: 'INVALID_CONSECUTIVE_SIXES'
    });

    const missingCustom = makeValidV2();
    delete (missingCustom.configuration as { customProbabilities?: unknown }).customProbabilities;
    expect(validatePersistedGameV2(missingCustom)).toEqual({
      valid: false,
      reason: 'MISSING_CUSTOM_PROBABILITIES'
    });
  });

  it('rejects invalid metadata, sessionId, revision, aggregate stats, and transient phases', () => {
    expect(validatePersistedGameV2(null)).toEqual({ valid: false, reason: 'SNAPSHOT_NOT_OBJECT' });
    expect(validatePersistedGameV2({ ...makeValidV2(), version: 1 })).toEqual({
      valid: false,
      reason: 'UNSUPPORTED_SCHEMA_VERSION'
    });
    expect(validatePersistedGameV2({ ...makeValidV2(), sessionId: 'bad space!' })).toEqual({
      valid: false,
      reason: 'INVALID_SESSION_ID'
    });
    expect(validatePersistedGameV2({ ...makeValidV2(), revision: 0 })).toEqual({
      valid: false,
      reason: 'INVALID_REVISION'
    });
    expect(
      validatePersistedGameV2({
        ...makeValidV2(),
        metadata: { createdAt: 500, updatedAt: 100 }
      })
    ).toEqual({
      valid: false,
      reason: 'INVALID_METADATA_TIMESTAMPS'
    });
    expect(
      validatePersistedGameV2({
        ...makeValidV2(),
        engine: { ...makeValidV2().engine, phase: 'ROLLING' as 'WAITING_FOR_ROLL' }
      })
    ).toEqual({
      valid: false,
      reason: 'INVALID_PHASE'
    });
    expect(
      validatePersistedGameV2({
        ...makeValidV2(),
        engine: {
          ...makeValidV2().engine,
          stats: { totalRolls: -1, totalMoves: 0, totalCaptures: 0, totalSixes: 0 }
        }
      })
    ).toEqual({
      valid: false,
      reason: 'INVALID_AGGREGATE_STATS'
    });
  });

  it('systematically rejects all V1 and V2 field-level and cross-field corruption vectors', () => {
    const base = makeValidV2();
    const cases: { mutate: (s: PersistedGameV2) => unknown; reason: string }[] = [
      { mutate: s => ({ ...s, lastWriterTabId: 'bad space!' }), reason: 'INVALID_WRITER_TAB_ID' },
      { mutate: s => ({ ...s, metadata: null }), reason: 'INVALID_METADATA' },
      {
        mutate: s => ({ ...s, metadata: { createdAt: 100, updatedAt: 200, completedAt: 50 } }),
        reason: 'INVALID_COMPLETED_TIMESTAMP'
      },
      { mutate: s => ({ ...s, engine: null }), reason: 'INVALID_ENGINE_CONTAINER' },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, players: [s.engine.players[0]] } }),
        reason: 'INVALID_PLAYER_COUNT'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, players: [null, s.engine.players[1]] } }),
        reason: 'INVALID_PLAYER_OBJECT'
      },
      {
        mutate: s => ({
          ...s,
          engine: { ...s.engine, players: [{ ...s.engine.players[0], id: 0 }, s.engine.players[1]] }
        }),
        reason: 'INVALID_PLAYER_ID'
      },
      {
        mutate: s => ({
          ...s,
          engine: { ...s.engine, players: [{ ...s.engine.players[0], name: '   ' }, s.engine.players[1]] }
        }),
        reason: 'INVALID_PLAYER_NAME'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            players: [{ ...s.engine.players[0], type: 'cyborg' as 'human' }, s.engine.players[1]]
          }
        }),
        reason: 'INVALID_PLAYER_TYPE'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            players: [{ ...s.engine.players[0], color: 'orange' as 'red' }, s.engine.players[1]]
          }
        }),
        reason: 'INVALID_PLAYER_COLOR'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            players: [s.engine.players[0], { ...s.engine.players[1], color: 'red' }]
          }
        }),
        reason: 'DUPLICATE_PLAYER_COLOR'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            players: [{ ...s.engine.players[0], finished: 9 }, s.engine.players[1]]
          }
        }),
        reason: 'INVALID_FINISHED_COUNTER'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            players: [{ ...s.engine.players[0], captured: -2 }, s.engine.players[1]]
          }
        }),
        reason: 'INVALID_CAPTURED_COUNTER'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, currentPlayerIndex: 5 } }),
        reason: 'CURRENT_PLAYER_INDEX_OUT_OF_BOUNDS'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, ranking: 'not-array' as unknown as number[] } }),
        reason: 'INVALID_RANKING_TYPE'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, ranking: [99] } }),
        reason: 'UNKNOWN_RANKING_ID'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            phase: 'GAME_OVER',
            players: [
              { ...s.engine.players[0], tokens: [57, 57, 57, 57], finished: 4 },
              s.engine.players[1]
            ],
            ranking: []
          }
        }),
        reason: 'GAME_OVER_INCOMPLETE_RANKING'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            phase: 'GAME_OVER',
            players: [
              { ...s.engine.players[0], tokens: [57, 57, 57, 57], finished: 4 },
              { ...s.engine.players[1], tokens: [57, 57, 57, 57], finished: 4 },
              {
                id: 3,
                name: 'Green',
                color: 'green',
                type: 'human',
                tokens: [-1, -1, -1, -1],
                finished: 0,
                captured: 0
              }
            ],
            ranking: [1, 3]
          }
        }),
        reason: 'GAME_OVER_MISSING_FINISHED_PLAYER_IN_RANKING'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            phase: 'WAITING_FOR_ROLL',
            players: [
              s.engine.players[0],
              s.engine.players[1],
              {
                id: 3,
                name: 'Green',
                color: 'green',
                type: 'human',
                tokens: [-1, -1, -1, -1],
                finished: 0,
                captured: 0
              }
            ],
            ranking: [2]
          }
        }),
        reason: 'RANKED_UNFINISHED_PLAYER_IN_ACTIVE_MATCH'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            phase: 'WAITING_FOR_ROLL',
            currentPlayerIndex: 0,
            players: [
              { ...s.engine.players[0], tokens: [57, 57, 57, 57], finished: 4 },
              s.engine.players[1],
              {
                id: 3,
                name: 'Green',
                color: 'green',
                type: 'human',
                tokens: [-1, -1, -1, -1],
                finished: 0,
                captured: 0
              }
            ],
            ranking: [1]
          }
        }),
        reason: 'INELIGIBLE_ACTIVE_PLAYER'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, dice: 9 } }),
        reason: 'INVALID_DICE_VALUE'
      },
      {
        mutate: s => ({ ...s, engine: { ...s.engine, phase: 'SELECTING_TOKEN', dice: null } }),
        reason: 'SELECTING_TOKEN_MISSING_DICE'
      },
      {
        mutate: s => ({
          ...s,
          engine: { ...s.engine, history: 'bad' as unknown as PersistedGameV2['engine']['history'] }
        }),
        reason: 'INVALID_HISTORY_ENTRIES'
      },
      {
        mutate: s => ({
          ...s,
          engine: {
            ...s.engine,
            history: [{ playerId: 99, dice: 6, captures: 0, timestamp: 100 }]
          }
        }),
        reason: 'INVALID_HISTORY_ENTRIES'
      },
      {
        mutate: s => ({ ...s, configuration: null }),
        reason: 'INVALID_CONFIGURATION'
      },
      {
        mutate: s => ({
          ...s,
          configuration: { ...s.configuration, players: [s.configuration.players[0]] }
        }),
        reason: 'CONFIGURATION_PLAYERS_MISMATCH'
      },
      {
        mutate: s => ({
          ...s,
          configuration: { ...s.configuration, gameMode: 'turbo' as 'classic' }
        }),
        reason: 'INVALID_GAME_MODE'
      },
      {
        mutate: s => ({
          ...s,
          configuration: { ...s.configuration, advantagePreset: 'extreme' as 'strong' }
        }),
        reason: 'INVALID_ADVANTAGE_PRESET'
      },
      {
        mutate: s => ({
          ...s,
          configuration: { ...s.configuration, difficulty: 'expert' as 'hard' }
        }),
        reason: 'INVALID_DIFFICULTY'
      },
      {
        mutate: s => ({
          ...s,
          configuration: { ...s.configuration, maxConsecutiveSixes: 12 }
        }),
        reason: 'INVALID_MAX_CONSECUTIVE_SIXES'
      },
      {
        mutate: s => ({
          ...s,
          configuration: {
            ...s.configuration,
            extraTurnOnCapture: 'yes' as unknown as boolean
          }
        }),
        reason: 'INVALID_EXTRA_TURN_ON_CAPTURE'
      },
      {
        mutate: s => ({
          ...s,
          configuration: {
            ...s.configuration,
            customProbabilities: { blueGreenSixPercent: 120, redYellowSixPercent: 10 }
          }
        }),
        reason: 'INVALID_CUSTOM_PROBABILITIES'
      },
      {
        mutate: s => ({ ...s, presentation: null }),
        reason: 'INVALID_PRESENTATION'
      },
      {
        mutate: s => ({
          ...s,
          presentation: { diceDisplayByPlayer: [[99, 6]] }
        }),
        reason: 'INVALID_DICE_DISPLAY_MAP'
      }
    ];

    for (const c of cases) {
      expect(validatePersistedGameV2(c.mutate(base))).toEqual({
        valid: false,
        reason: c.reason
      });
    }
  });
});
