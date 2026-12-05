# 02 — Immutable Simulation State & Authoritative Rule Parity (`P03.2`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.2`
- **Evidence Files:**
  - `src/app/core/ai/engine/ai-state-snapshot.ts`
  - `src/app/core/ai/simulation/simulation-engine.ts`
  - `src/app/core/ai/engine/ai-state-snapshot.spec.ts`
  - `src/app/core/ai/simulation/simulation-engine.spec.ts`
  - `src/app/core/ai/simulation/ai-differential.spec.ts`
  - `audit/phase-03/ai-differential-verification.json`

---

## 1. Immutable Simulation Snapshot (`AIStateSnapshot`)

To guarantee that hypothetical AI search never mutates live gameplay state (`Constraint #10`) and never consumes live gameplay random numbers (`Constraint #11`):

1. **Deep Object Freezing (`createAIStateSnapshot`):**
   - `createAIStateSnapshot()` validates player counts (`2..4`), player indices, engine phases, dice bounds (`1..6`), and token positions (`-1..57`), and applies `Object.freeze()` recursively to the snapshot root, the `players` array, each `AIPlayerSnapshot`, each 4-element `tokens` tuple, and the `ranking` array.
   - Any attempt to mutate `snapshot.players[i].tokens[t]` in-place throws a `TypeError` in strict mode (verified in `ai-state-snapshot.spec.ts`).
2. **Copy-On-Write Functional State Transitions (`SimulationEngine`):**
   - `SimulationEngine.evaluateRoll()`, `applyMoveOnly()`, `resolveTurn()`, `applyMoveAndResolveTurn()`, `nextTurn()`, and `finalizeGameOver()` return brand-new `AIStateSnapshot` instances via `cloneAIStateSnapshot()`.
   - Live `GameEngine` histories (`BoundedRingBuffer`), `AggregateMatchStats`, `GameSessionStore` revisions, `PreferencesService`, and `GamePersistenceService` are never referenced or touched by `SimulationEngine`.
3. **Isolated Deterministic PRNG (`createIsolatedSeededRng`):**
   - Hypothetical chance sampling in `MonteCarloEngine`, `RolloutPolicy`, and `EasyStrategy` uses a dedicated Mulberry32 closure seeded from `context.simulationSeed` (`deriveDeterministicTurnSeed`).
   - `DiceProbabilityService.roll()` and `window.crypto.getRandomValues()` are called **`0` times** during AI search (verified in `ai-session-isolation.regression.spec.ts`).

---

## 2. Differential Rule Parity Verification (`52,079` Reachable States)

`SimulationEngine` was verified against the authoritative `GameEngine` across **`52,079` representative reachable game states** (`203` complete 2P, 3P, and 4P matches covering both standard `maxConsecutiveSixes = 3` and No-Limit `maxConsecutiveSixes = 0`).

At every reachable state, all `6` dice outcomes (`1..6`) were enumerated (`312,474` hypothetical dice evaluations) and full turn transitions were stepped in lockstep (`audit/phase-03/ai-differential-verification.json`):

| Differential Verification Metric | Verified Result | Required Target | Status |
|---|---:|---:|---|
| Reachable states evaluated | **`52,079`** | `>= 50,000` | **PASS** |
| Hypothetical dice outcomes compared (`6` per state) | **`312,474`** | `>= 300,000` | **PASS** |
| Full turn transitions stepped in lockstep | **`52,079`** | `>= 50,000` | **PASS** |
| Legal move enumeration mismatches | **`0`** | `0` | **PASS** |
| Resulting token position mismatches | **`0`** | `0` | **PASS** |
| Capture preview & execution mismatches | **`0`** | `0` | **PASS** |
| Ranking order & completion mismatches | **`0`** | `0` | **PASS** |
| Bonus-turn retention (`6` / capture / finished player) mismatches | **`0`** | `0` | **PASS** |
| Terminal `GAME_OVER` detection mismatches | **`0`** | `0` | **PASS** |
| Active-player turn transition mismatches | **`0`** | `0` | **PASS** |
| **Total Authoritative / Simulation Rule Mismatches** | **`0`** | **`0`** | **PASS** |
| Live-state mutations from AI search | **`0`** | `0` | **PASS** |
| Authoritative RNG consumptions by AI search | **`0`** | `0` | **PASS** |
