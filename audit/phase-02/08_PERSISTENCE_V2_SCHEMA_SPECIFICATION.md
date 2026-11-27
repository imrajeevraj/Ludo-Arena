# 08 — Persistence Version 2 Schema Specification (`P02.7`)

- **Work Package:** `P02.7 — Version 2 Save Schema and Migration Engine`
- **Storage Key:** `ludo-arena-save`
- **Implemented Modules:**
  - `src/app/core/models/persistence.models.ts` (`PersistedGameV1`, `PersistedGameV2`, `MigrationResult`, `LoadSessionResult`, `SaveSessionResult`)
  - `src/app/core/models/session.models.ts` (`MatchConfiguration`, `PlayerDescriptor`, `PendingRollCheckpoint`, `AggregateMatchStats`)
  - `src/app/core/persistence/game-save-validator.ts` (`validatePersistedGameV1`, `validatePersistedGameV2`)

---

## 1. Canonical `PersistedGameV2` Schema

```typescript
export interface PersistedGameV2 {
  version: 2;
  sessionId: string;            // /^[A-Za-z0-9._:-]{1,128}$/
  revision: number;             // Safe integer >= 1 (monotonic per checkpoint)
  lastWriterTabId?: string;     // Owning browser tab identifier for cross-tab OCC

  metadata: {
    createdAt: number;          // Safe integer >= 0 (epoch ms)
    updatedAt: number;          // Safe integer >= createdAt
    completedAt?: number;       // Safe integer >= createdAt (present when GAME_OVER)
  };

  configuration: {
    players: readonly {
      id: number;               // Safe positive integer, unique across match
      name: string;             // Trimmed 1..40 chars, matches engine.players[i].name
      color: 'red' | 'green' | 'yellow' | 'blue'; // Unique across match
      type: 'human' | 'computer';
    }[];
    gameMode: 'classic' | 'advantage';
    advantagePreset: 'mild' | 'strong' | 'custom';
    difficulty: 'easy' | 'medium' | 'hard';
    maxConsecutiveSixes: number; // Integer 0..6 (0 = No three-sixes limit)
    extraTurnOnCapture: boolean;
    customProbabilities?: {
      blueGreenSixPercent: number; // Finite 1..99 (required when preset === 'custom')
      redYellowSixPercent: number; // Finite 1..99
    };
  };

  engine: {
    players: Player[];          // 2..4 players; 4 tokens each in [-1..57]; finished === count(pos === 57)
    currentPlayerIndex: number; // 0 .. players.length - 1
    phase: 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN' | 'GAME_OVER';
    dice: number | null;        // 1..6 iff phase === 'SELECTING_TOKEN', else null
    consecutiveSixes: number;   // Safe integer >= 0 (reconciled for No-Limit mode)
    ranking: number[];          // Deduplicated subset of player IDs consistent with finished tokens
    history: TurnHistoryEntry[];// Chronological bounded ring snapshot (0..250 entries)
    pendingRoll?: {             // Permitted ONLY when phase === 'WAITING_FOR_ROLL' for active player
      playerId: number;
      dice: 1 | 2 | 3 | 4 | 5 | 6;
    } | null;
    stats?: {
      totalRolls: number;
      totalMoves: number;
      totalCaptures: number;
      totalSixes: number;
    };
  };

  presentation: {
    diceDisplayByPlayer: [number, number][]; // Deduplicated [playerId, 1..6] pairs
  };
}
```

---

## 2. Enforced V2 Structural & Cross-Field Invariants (`P02.7 §5`)

1. **Zero Runtime Artifacts:** Never persists Angular Signals, DOM nodes, timers, `Promise` instances, or transient phases (`ROLLING`, `MOVING`, `RESOLVING_TURN`).
2. **Prototype-Pollution Defense:** `hasDangerousPrototypeKeys()` recursively scans untrusted JSON up to depth `12` and rejects own enumerable `__proto__`, `constructor`, or `prototype` keys before property access.
3. **Explicit Validated Object Construction:** `validatePersistedGameV2()` constructs clean output objects field-by-field rather than `Object.assign` or spreading untrusted records.
4. **Configuration ↔ Engine Parity:** Every entry in `configuration.players[i]` must match `engine.players[i]` on `id`, trimmed `name`, `color`, and `type`.
5. **Phase 01 Core Invariants Preserved:**
   - `player.finished === player.tokens.filter(t => t === 57).length`
   - `GAME_OVER` requires `>= playerCount - 1` finished players and valid ranking order (unfinished player allowed only in final rank).
   - Non-terminal phases reject already-completed matches, unranked finished players, ranked unfinished players, and finished active players.
   - `SELECTING_TOKEN` requires integer `dice` in `1..6` and `probeEngine.legalMoves(dice).length >= 1`.
6. **Reconciled Consecutive-Sixes Safe-Integer Policy (`P02.0` & `P02.7 §5`):** Replaces Phase 01's arbitrary `<= 1000` ceiling with `Number.isSafeInteger(v) && v >= 0` + saturating engine increment (`Math.min(Number.MAX_SAFE_INTEGER, consecutiveSixes + 1)`), ensuring valid long streaks under `"No three-sixes rule"` (`maxConsecutiveSixes === 0`) never fail validation.
7. **`pendingRoll` Checkpoint Invariant:** Permitted strictly when `engine.phase === 'WAITING_FOR_ROLL'`, `pendingRoll.playerId === activePlayer.id`, and `isValidDiceValue(pendingRoll.dice)`.
