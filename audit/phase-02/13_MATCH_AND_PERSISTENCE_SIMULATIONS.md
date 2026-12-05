# 13 — Dice, Full-Match & Persistence-Aware Checkpoint Simulations (`P02.9 §5–7`)

- **Work Package:** `P02.9 §5–7 — Complete Simulation Verification`
- **Simulation Harness:** `audit/scripts/run-phase02-simulations.ts` (executed via `audit/scripts/execute-phase02-simulations.mjs`)
- **Generated Evidence Files:**
  - `audit/phase-02/evidence/simulations/dice-probability-1.8M.json`
  - `audit/phase-02/evidence/simulations/match-simulations-70k.json`
  - `audit/phase-02/evidence/simulations/persistence-roundtrip-10k-matches.json`

---

## 1. Seeded Dice Probability & Fairness Audit (`1,800,000` Rolls — `P02.9 §7`)

Executed with Mulberry32 seed `20261126` (`100,000` rolls per cell across `4` modes × `4` colors = `1,600,000` primary rolls + `200,000` strategic-bonus & Classic fairness isolation rolls) using streaming counters independent of `dice.history`:

- **Bonferroni Family-Wise Significance ($\alpha_{\text{Bonf}} = 0.01 / 16 = 0.000625$):** **`16 / 16` distributions PASS** ($\chi^2_{\text{df}=5}$ range `0.7868` to `10.1680`, $p$-values `0.070612` to `0.977868`).
- **Bounded Diagnostic Ring Verification (`REC-010`):** `maxDiceHistoryLengthObserved = 250` (`configuredMaxDiceHistory = 250`) across all `1,800,000` rolls.
- **Classic Mode Fairness Isolation (`REC-012`):** Under `advantage: false` with `smartBoost = 0.12` and `strategicBonus = [6]`, observed six-rates remained strictly uniform (`Red: 0.16332`, `Green: 0.16740`, `Yellow: 0.16324`, `Blue: 0.16532`).

---

## 2. Full-Match Simulation Verification (`70,000` Matches — `P02.9 §5`)

Re-executed all `7` Phase 01 configurations (`10,000` matches each, Mulberry32 seeds `1001..1007`) with continuous turn-by-turn invariant checking + bounded history verification:

| Configuration ID | Seed | Players | Mode | Attempted | Completed | Stalled | Illegal Moves | Phantom Turns (`REC-005`) | False Safe-Square AI (`REC-008`) | Invariant Violations | Max `engine.history` |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `4p_classic_medium` | `1001` | `4` | Classic | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `4p_mild_medium` | `1002` | `4` | Mild (`25%/10%`) | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `4p_strong_medium` | `1003` | `4` | Strong (`35%/8%`) | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `4p_custom_40_05_medium` | `1004` | `4` | Custom (`40%/5%`) | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `2p_classic_medium` | `1005` | `2` | Classic | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `3p_classic_medium` | `1006` | `3` | Classic | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| `4p_classic_ai_difficulty_matrix` | `1007` | `4` | Classic (`E/M/H/E`) | `10,000` | `10,000` | `0` | `0` | `0` | `0` | `0` | `250` |
| **TOTAL** | — | — | — | **`70,000`** | **`70,000`** | **`0`** | **`0`** | **`0`** | **`0`** | **`0`** | **`250`** |

---

## 3. Persistence-Aware Checkpoint Round-Trip Simulation (`10,000` Matches / `164,462` Round Trips — `P02.9 §6`)

Executed `10,000` deterministic simulated matches (Mulberry32 seed `20260202`) cycling across `2P`, `3P`, and `4P`, all `4` dice modes (`classic`, `mild`, `strong`, `custom`), and both consecutive-sixes policies (`3` and `0`). At randomized intervals during each match (and at `GAME_OVER`), the live match was serialized to `PersistedGameV2` JSON, parsed via `JSON.parse`, validated via `validatePersistedGameV2`, and hydrated into a **fresh `GameEngine` instance** that then played out the remainder of the match:

| Metric | Target | Verified Actual | Verdict |
|---|---:|---:|---|
| Simulated matches attempted | `>= 10,000` | **`10,000`** | **PASS** |
| Simulated matches completed | `10,000` | **`10,000` (`100%`)** | **PASS** |
| Total V2 snapshot round trips attempted | `>= 100,000` | **`164,462`** | **PASS (`+64.5%` above target)** |
| Total V2 snapshot round trips passed | `100%` | **`164,462` (`100.00%`)** | **PASS** |
| Total V2 snapshot round trips failed | `0` | **`0`** | **PASS** |
| `WAITING_FOR_ROLL` checkpoints verified | — | **`56,370`** | **PASS** |
| `WAITING_FOR_ROLL` + `pendingRoll` checkpoints verified | — | **`56,686`** | **PASS** |
| `SELECTING_TOKEN` checkpoints verified | — | **`41,406`** | **PASS** |
| `GAME_OVER` terminal checkpoints verified | — | **`10,000`** | **PASS** |
| Checkpoints by player count (`2P` / `3P` / `4P`) | All supported | **`31,133` / `53,777` / `79,552`** | **PASS** |
| Checkpoints by mode (`Classic` / `Mild` / `Strong` / `Custom`) | All supported | **`44,032` / `41,451` / `42,269` / `36,710`** | **PASS** |

Every single one of the **`164,462`** round trips passed explicit field-by-field equivalence checks across token positions, active player index & ID, authoritative dice & `pendingRoll`, `MatchConfiguration`, rankings, `finished`/`captured`/`consecutiveSixes`/`stats` counters, legal move arrays, and bounded `<= 250` chronological turn history.
