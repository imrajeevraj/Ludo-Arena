import { describe, expect, it } from 'vitest';
import { MAX_TURN_HISTORY } from '../engine/ring-buffer';
import { PersistedGameV1, SAVE_STORAGE_KEY } from '../models/persistence.models';
import { GamePersistenceService } from '../services/game-persistence.service';
import { LEGACY_V1_DEFAULT_TIMESTAMP, detectSchemaVersion, migratePersistedGame } from './game-save-migrator';
import { BrowserStorageAdapter } from './browser-storage.adapter';
import { MemoryStorageAdapter } from './memory-storage.adapter';
import { ResilientStorageAdapter } from './resilient-storage.adapter';

function baseV1(): PersistedGameV1 {
  return {
    version: 1,
    players: [
      { id: 1, name: 'You', color: 'yellow', type: 'human', tokens: [12, 0, -1, -1], finished: 0, captured: 2 },
      { id: 2, name: 'Bot', color: 'red', type: 'computer', tokens: [5, -1, -1, -1], finished: 0, captured: 1 }
    ],
    currentPlayerIndex: 0,
    phase: 'SELECTING_TOKEN',
    dice: 4,
    consecutiveSixes: 1,
    maxConsecutiveSixes: 3,
    gameMode: 'classic',
    advantagePreset: 'strong',
    difficulty: 'hard',
    customBlueSix: 35,
    customRedSix: 8,
    ranking: [],
    history: [
      { playerId: 1, dice: 6, captures: 0, timestamp: 1710000001000 },
      { playerId: 2, dice: 6, captures: 1, timestamp: 1710000005000 }
    ],
    diceDisplayByPlayer: [
      [1, 4],
      [2, 6]
    ]
  };
}

describe('P02.7 §8 — Deterministic V1->V2 Schema Migration Matrix (All 20 Scenarios)', () => {
  it('migrates valid V1 Classic, Strong Advantage, and Custom Advantage matches across 2P, 3P, and 4P', () => {
    // 1. Valid V1 Classic 2P in SELECTING_TOKEN
    const classicRes = migratePersistedGame(baseV1());
    expect(classicRes.status).toBe('SUCCESS');
    if (classicRes.status === 'SUCCESS') {
      expect(classicRes.migratedFromV1).toBe(true);
      expect(classicRes.snapshot.version).toBe(2);
      expect(classicRes.snapshot.configuration.gameMode).toBe('classic');
      expect(classicRes.snapshot.configuration.difficulty).toBe('hard');
      expect(classicRes.snapshot.engine.dice).toBe(4);
      expect(classicRes.snapshot.engine.phase).toBe('SELECTING_TOKEN');
      expect(classicRes.snapshot.metadata.createdAt).toBe(1710000001000);
      expect(classicRes.snapshot.metadata.updatedAt).toBe(1710000005000);
      expect(classicRes.snapshot.presentation.diceDisplayByPlayer).toEqual([
        [1, 4],
        [2, 6]
      ]);
    }

    // 2. Valid V1 Strong 3P
    const strong3P: PersistedGameV1 = {
      ...baseV1(),
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      gameMode: 'advantage',
      advantagePreset: 'strong',
      players: [
        ...baseV1().players,
        { id: 3, name: 'Green Bot', color: 'green', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ]
    };
    const strongRes = migratePersistedGame(strong3P);
    expect(strongRes.status).toBe('SUCCESS');
    if (strongRes.status === 'SUCCESS') {
      expect(strongRes.snapshot.configuration.players).toHaveLength(3);
      expect(strongRes.snapshot.configuration.gameMode).toBe('advantage');
      expect(strongRes.snapshot.configuration.advantagePreset).toBe('strong');
    }

    // 3. Valid V1 Custom 4P
    const custom4P: PersistedGameV1 = {
      ...strong3P,
      advantagePreset: 'custom',
      customBlueSix: 48,
      customRedSix: 12,
      players: [
        ...strong3P.players,
        { id: 4, name: 'Blue Human', color: 'blue', type: 'human', tokens: [57, -1, -1, -1], finished: 1, captured: 0 }
      ]
    };
    const customRes = migratePersistedGame(custom4P);
    expect(customRes.status).toBe('SUCCESS');
    if (customRes.status === 'SUCCESS') {
      expect(customRes.snapshot.configuration.players).toHaveLength(4);
      expect(customRes.snapshot.configuration.customProbabilities).toEqual({
        blueGreenSixPercent: 48,
        redYellowSixPercent: 12
      });
    }
  });

  it('migrates completed V1 GAME_OVER matches, missing optional fields, and oversized legacy histories (>250)', () => {
    const completedMinimal: PersistedGameV1 = {
      version: 1,
      players: [
        { id: 1, name: 'Winner', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 3 },
        { id: 2, name: 'RunnerUp', color: 'blue', type: 'computer', tokens: [20, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 0,
      ranking: [1, 2],
      phase: 'GAME_OVER'
      // Optional history, dice, gameMode, advantagePreset, difficulty, maxConsecutiveSixes omitted
    };

    const res = migratePersistedGame(completedMinimal);
    expect(res.status).toBe('SUCCESS');
    if (res.status === 'SUCCESS') {
      expect(res.snapshot.engine.phase).toBe('GAME_OVER');
      expect(res.snapshot.metadata.createdAt).toBe(LEGACY_V1_DEFAULT_TIMESTAMP);
      expect(res.snapshot.metadata.completedAt).toBe(LEGACY_V1_DEFAULT_TIMESTAMP);
      expect(res.snapshot.configuration.gameMode).toBe('classic');
      expect(res.snapshot.configuration.difficulty).toBe('medium');
      expect(res.snapshot.configuration.maxConsecutiveSixes).toBe(3);
    }

    // Oversized legacy history (600 entries) truncates to newest 250 in chronological order while preserving stats
    const oversized: PersistedGameV1 = {
      ...baseV1(),
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      history: Array.from({ length: 600 }, (_, i) => ({
        playerId: (i % 2) + 1,
        dice: ((i % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6,
        captures: 0,
        timestamp: 1700000000000 + i * 1000
      }))
    };
    const truncRes = migratePersistedGame(oversized);
    expect(truncRes.status).toBe('SUCCESS');
    if (truncRes.status === 'SUCCESS') {
      expect(truncRes.historyTruncatedCount).toBe(350);
      expect(truncRes.snapshot.engine.history).toHaveLength(MAX_TURN_HISTORY);
      // Oldest retained entry is index 350, newest is index 599
      expect(truncRes.snapshot.engine.history[0].timestamp).toBe(1700000000000 + 350 * 1000);
      expect(truncRes.snapshot.engine.history[249].timestamp).toBe(1700000000000 + 599 * 1000);
      // Full-match roll estimate preserved from pre-truncation length (600)
      expect(truncRes.snapshot.engine.stats?.totalRolls).toBe(600);
    }
  });

  it('is strictly deterministic and idempotent across repeated reprocessing and V2 round-trips', () => {
    const first = migratePersistedGame(baseV1());
    const second = migratePersistedGame(baseV1());
    expect(first).toEqual(second);

    if (first.status === 'SUCCESS') {
      const roundTripRaw = JSON.parse(JSON.stringify(first.snapshot));
      const v2PassThrough = migratePersistedGame(roundTripRaw);
      expect(v2PassThrough.status).toBe('SUCCESS');
      if (v2PassThrough.status === 'SUCCESS') {
        expect(v2PassThrough.migratedFromV1).toBe(false);
        expect(v2PassThrough.snapshot).toEqual(first.snapshot);
      }
    }
  });

  it('rejects duplicate player IDs, duplicate rankings, invalid token positions, invalid custom probabilities, and preserves unsupported future versions', () => {
    expect(detectSchemaVersion(null)).toEqual({ kind: 'INVALID', reason: 'SNAPSHOT_NOT_OBJECT' });
    expect(detectSchemaVersion([])).toEqual({ kind: 'INVALID', reason: 'SNAPSHOT_NOT_OBJECT' });
    expect(detectSchemaVersion(JSON.parse('{"version":1,"__proto__":{"bad":1}}'))).toEqual({
      kind: 'INVALID',
      reason: 'DANGEROUS_OBJECT_KEYS'
    });
    expect(detectSchemaVersion({ version: 0 })).toEqual({
      kind: 'INVALID',
      reason: 'INVALID_OR_MISSING_VERSION'
    });
    expect(migratePersistedGame(null)).toEqual({
      status: 'INVALID_DATA',
      reason: 'SNAPSHOT_NOT_OBJECT'
    });
    expect(migratePersistedGame({ version: 0 })).toEqual({
      status: 'INVALID_DATA',
      reason: 'INVALID_OR_MISSING_VERSION'
    });
    expect(migratePersistedGame({ version: 2, sessionId: 'invalid space!' })).toEqual({
      status: 'INVALID_DATA',
      reason: 'INVALID_SESSION_ID'
    });
    expect(detectSchemaVersion({ version: 3 })).toEqual({ kind: 'UNSUPPORTED', version: 3 });
    expect(migratePersistedGame({ version: 3, sessionId: 'future-v3' })).toEqual({
      status: 'UNSUPPORTED_VERSION',
      version: 3
    });

    const dupPlayerId = {
      ...baseV1(),
      players: [baseV1().players[0], { ...baseV1().players[1], id: 1 }]
    };
    expect(migratePersistedGame(dupPlayerId)).toEqual({
      status: 'INVALID_DATA',
      reason: 'DUPLICATE_PLAYER_ID'
    });

    const dupRanking = {
      ...baseV1(),
      players: [
        { id: 1, name: 'P1', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
        { id: 2, name: 'P2', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'P3', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 1,
      phase: 'WAITING_FOR_ROLL',
      ranking: [1, 1]
    };
    expect(migratePersistedGame(dupRanking)).toEqual({
      status: 'INVALID_DATA',
      reason: 'DUPLICATE_RANKING_IDS'
    });

    const badTokenPos = {
      ...baseV1(),
      players: [
        { ...baseV1().players[0], tokens: [99, -1, -1, -1] },
        baseV1().players[1]
      ]
    };
    expect(migratePersistedGame(badTokenPos)).toEqual({
      status: 'INVALID_DATA',
      reason: 'INVALID_PLAYER_TOKENS'
    });

    const badCustomType = {
      ...baseV1(),
      gameMode: 'advantage',
      advantagePreset: 'custom',
      customBlueSix: '35' as unknown as number
    };
    expect(migratePersistedGame(badCustomType)).toEqual({
      status: 'INVALID_DATA',
      reason: 'INVALID_CUSTOM_BLUE_SIX'
    });
  });

  it('preserves original V1 in durable storage and keeps V2 in memory when durable migration write fails, and never deletes unsupported future saves', () => {
    const rawDurableMap = new Map<string, string>();
    const rawV1Json = JSON.stringify(baseV1());
    rawDurableMap.set(SAVE_STORAGE_KEY, rawV1Json);
    let failWrites = true;

    const customStorage = {
      getItem: (k: string) => (rawDurableMap.has(k) ? rawDurableMap.get(k)! : null),
      setItem: (k: string, v: string) => {
        if (failWrites) {
          throw new DOMException('Disk full', 'QuotaExceededError');
        }
        rawDurableMap.set(k, v);
      },
      removeItem: (k: string) => {
        rawDurableMap.delete(k);
      }
    } as unknown as Storage;

    const adapter = new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => customStorage),
      new MemoryStorageAdapter()
    );
    const persistence = new GamePersistenceService(adapter);

    // 1. Direct migrateAndPersist reports STORAGE_FAILED while keeping migrated V2 snapshot
    const directRes = persistence.migrateAndPersist(baseV1());
    expect(directRes.status).toBe('STORAGE_FAILED');

    // 2. loadValidatedSession keeps original V1 untouched in rawDurableMap while hydrating V2 in memory (durable=false)!
    rawDurableMap.set(SAVE_STORAGE_KEY, rawV1Json);
    const freshPersistence = new GamePersistenceService(
      new ResilientStorageAdapter(
        new BrowserStorageAdapter(() => customStorage),
        new MemoryStorageAdapter()
      )
    );
    const loadRes = freshPersistence.loadValidatedSession();
    expect(loadRes.status).toBe('SUCCESS');
    if (loadRes.status === 'SUCCESS') {
      expect(loadRes.migratedFromV1).toBe(true);
      expect(loadRes.migrationPersistedDurably).toBe(false);
      expect(loadRes.durable).toBe(false);
      expect(loadRes.snapshot.version).toBe(2);
    }
    // Original V1 JSON was NOT destroyed in durable storage!
    expect(JSON.parse(rawDurableMap.get(SAVE_STORAGE_KEY)!).version).toBe(1);

    // 3. Unsupported v99 future save is preserved untouched in durable storage
    failWrites = false;
    const futurePayload = JSON.stringify({ version: 99, futureFeature: 'quantum-ludo' });
    rawDurableMap.set(SAVE_STORAGE_KEY, futurePayload);
    const futurePersistence = new GamePersistenceService(
      new ResilientStorageAdapter(
        new BrowserStorageAdapter(() => customStorage),
        new MemoryStorageAdapter()
      )
    );
    const futureLoad = futurePersistence.loadValidatedSession();
    expect(futureLoad).toEqual({
      status: 'UNSUPPORTED_VERSION',
      version: 99,
      durable: true,
      mode: 'persistent'
    });
    expect(rawDurableMap.get(SAVE_STORAGE_KEY)).toBe(futurePayload);
  });
});
