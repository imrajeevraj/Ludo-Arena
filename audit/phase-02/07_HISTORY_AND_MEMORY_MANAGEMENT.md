# 07 — Bounded History and Memory Management (`P02.6` / `REC-010`)

- **Defect Closed:** `REC-010` (*Medium — Unbounded `DiceProbabilityService.history` and `GameEngine.history` growth*)
- **Implemented Modules:**
  - `src/app/core/engine/ring-buffer.ts` (`BoundedRingBuffer<T>`, `MAX_DICE_HISTORY = 250`, `MAX_TURN_HISTORY = 250`)
  - `src/app/core/engine/game-engine.ts` (`historyBuffer`, `resetHistory()`, `stats: AggregateMatchStats`)
  - `src/app/core/services/dice.service.ts` (`historyBuffer`, `totalRolls`, `resetHistory()`)
  - `src/app/core/state/game-session.facade.ts` (`createAndStartSession`, `replaySession`, `discardSession`, `hydrateValidatedSnapshot`)
- **Verification Suites:**
  - `src/app/core/persistence/storage-adapter.spec.ts` (`BoundedRingBuffer` unit tests)
  - `src/app/core/state/game-session.facade.spec.ts` (`400`-turn cap & aggregate counter accuracy)
  - `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-010`)
  - `audit/phase-02/persistence-benchmark.json` (`0`, `250`, `1,000`, `10,000` turn payload growth)

---

## 1. Fixed-Capacity O(1) Ring Buffer Architecture

Both `GameEngine.history` and `DiceProbabilityService.history` now store diagnostic entries inside `BoundedRingBuffer<T>(250)`:
- **`push(item)`:** $O(1)$ circular insertion (`buffer[(head + count) % capacity]` until full, then overwrites `buffer[head]` and advances `head = (head + 1) % capacity`). Never exceeds `250` elements.
- **`toArray()`:** Materializes chronological (`oldest -> newest`) array snapshots on demand and caches the snapshot until the next mutation.
- **`replaceAll(items)`:** Replaces contents with at most the newest `250` items in chronological order.
- **`clear()`:** Zeroes references (`buffer.fill(undefined)`) to allow immediate garbage collection.

---

## 2. Session Reset vs. Pause/Resume Semantics (`P02.6 §2`)

| Lifecycle Operation | `diceService.history` | `engine.history` | `engine.stats` |
|---|---|---|---|
| **New Match (`createAndStartSession`)** | Cleared (`[]`) | Cleared (`[]`) | Reset (`0, 0, 0, 0`) |
| **Replay (`replaySession`)** | Cleared (`[]`) | Cleared (`[]`) | Reset (`0, 0, 0, 0`) |
| **Discard (`discardSession` / `restart`)** | Cleared (`[]`) | Cleared (`[]`) | Reset on next start |
| **Pause & Resume (`pauseSession` -> `restoreSessionFromStorage`)** | Restored from bounded turn history | Preserved (`<= 250` entries) | Preserved intact |

---

## 3. Independent Full-Match Aggregate Counters (`P02.6 §3`)

To prevent complete-match totals from being truncated at `250` events during extended or no-limit matches, `GameEngine.stats` (`AggregateMatchStats`) and `DiceProbabilityService.totalRolls` maintain saturating safe-integer counters (`Math.min(Number.MAX_SAFE_INTEGER, counter + delta)`):
- `totalRolls`: incremented on every resolved roll (`resolveTurn`).
- `totalMoves`: incremented on every committed legal token move (`move`).
- `totalCaptures`: incremented by `captures` on every capture (`move`).
- `totalSixes`: incremented whenever `dice === 6` (`resolveTurn`).

---

## 4. Simulation & Payload Growth Verification (`P02.6 §4–5`)

1. **Simulation Streaming Independence:** Both the `1,800,000`-roll dice verification harness and the `70,000`-match engine simulation harness accumulate distributions via streaming counters independent of `dice.history` / `engine.history`, while continuously asserting `dice.history.length <= 250` and `engine.history.length <= 250`.
2. **Serialized Payload Plateau:** Across `0 -> 250 -> 1,000 -> 10,000` sequential turns, serialized `PersistedGameV2` byte size grows up to `250` turns and then **plateaus flat through `10,000` turns** (~17 KiB vs. `~637 KiB` at `10,000` turns and `1.54 MiB` at `25,000` turns in Phase 00), eliminating LocalStorage quota exhaustion from long-running matches.
