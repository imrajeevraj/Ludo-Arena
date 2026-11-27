# 13 — Regression, Differential Rule Parity & Full Simulation Re-Verification

- **Organization:** SMVM Software
- **Project:** Ludo Arena — Phase 03 (Computer AI 2.0)
- **Raw Evidence Artifacts:**
  - `audit/phase-03/ai-differential-verification.json`
  - `audit/phase-03/evidence/simulations/dice-probability-1.8M.json`
  - `audit/phase-03/evidence/simulations/match-simulations-70k.json`
  - `audit/phase-03/evidence/simulations/persistence-roundtrip-10k-matches.json`
  - `audit/phase-03/evidence/tests/browser-e2e-verification.json`

---

## 1. Differential Rule Parity (`GameEngine` vs `SimulationEngine` — `P03.2`)

Across `203` multi-player (`2P`, `3P`, `4P`) simulated matches seeded with `20260301`, every reachable decision state was stepped in parallel through both the authoritative `GameEngine` and the immutable AI `SimulationEngine`:

| Differential Parity Metric | Requirement | Verified Result | Status |
|---|---:|---:|---|
| Reachable multi-player states evaluated | `>= 50,000` | **`52,079`** | **PASS** |
| Hypothetical dice evaluations (`6` faces × state) | Full 1..6 coverage | **`312,474`** | **PASS** |
| Turn transitions compared | `>= 50,000` | **`52,079`** | **PASS** |
| Legal move mismatches | `0` | **`0`** | **PASS** |
| Token position mismatches | `0` | **`0`** | **PASS** |
| Capture count mismatches | `0` | **`0`** | **PASS** |
| Ranking order mismatches | `0` | **`0`** | **PASS** |
| Bonus turn behavior mismatches | `0` | **`0`** | **PASS** |
| Game-over state mismatches | `0` | **`0`** | **PASS** |
| Active player transition mismatches | `0` | **`0`** | **PASS** |
| **Total authoritative-vs-simulation mismatches** | **`0`** | **`0`** | **PASS** |
| Live `GameEngine` state mutations from AI search | `0` | **`0`** | **PASS** |
| Live `DiceProbabilityService` RNG calls from AI search | `0` | **`0`** | **PASS** |
| Execution duration | — | `2,693.0 ms` | — |

In addition, `src/app/core/ai/simulation/ai-differential.spec.ts` continuously verifies `5,000` reachable states (`30,000+` transitions, `0` mismatches) on every `ng test` run in `< 1 s`.

---

## 2. Dice Probability Re-Verification (`1,800,000` Rolls — Rule #16)

Re-executed with seed `20261126` (`100,000` rolls × `4` colors × `4` modes = `1,600,000` primary rolls + `200,000` strategic audit rolls = **`1,800,000` total rolls**, Bonferroni-adjusted $\alpha = 0.01 / 16 = 0.000625$, $\text{df} = 5$):

| Mode | Color | Sample Size | $\chi^2$ (`df=5`) | `p`-Value | Observed Mean | Face `6` Count | Bonferroni Pass |
|---|---|---:|---:|---:|---:|---:|---|
| Classic | Red | `100,000` | `9.6904` | `0.084497` | `3.49988` | `16,772` (`16.77%`) | **PASS** |
| Classic | Green | `100,000` | `5.8051` | `0.325650` | `3.50471` | `16,862` (`16.86%`) | **PASS** |
| Classic | Yellow | `100,000` | `6.8100` | `0.235162` | `3.49614` | `16,407` (`16.41%`) | **PASS** |
| Classic | Blue | `100,000` | `0.7868` | `0.977868` | `3.50016` | `16,600` (`16.60%`) | **PASS** |
| Mild | Red | `100,000` | `1.5835` | `0.903239` | `3.29637` | `9,971` (`9.97%`) | **PASS** |
| Mild | Green | `100,000` | `10.1680` | `0.070612` | `3.74369` | `25,133` (`25.13%`) | **PASS** |
| Mild | Yellow | `100,000` | `0.9168` | `0.968990` | `3.29772` | `9,943` (`9.94%`) | **PASS** |
| Mild | Blue | `100,000` | `2.7480` | `0.738764` | `3.75724` | `25,137` (`25.14%`) | **PASS** |
| Strong | Red | `100,000` | `6.8759` | `0.230035` | `3.24066` | `8,055` (`8.06%`) | **PASS** |
| Strong | Green | `100,000` | `3.1913` | `0.670524` | `4.05707` | `35,260` (`35.26%`) | **PASS** |
| Strong | Yellow | `100,000` | `4.6045` | `0.466024` | `3.24581` | `7,984` (`7.98%`) | **PASS** |
| Strong | Blue | `100,000` | `5.4537` | `0.363048` | `4.04331` | `34,725` (`34.73%`) | **PASS** |
| Custom `40%/5%` | Red | `100,000` | `1.1764` | `0.947125` | `3.15128` | `5,061` (`5.06%`) | **PASS** |
| Custom `40%/5%` | Green | `100,000` | `2.9373` | `0.709651` | `4.20567` | `40,027` (`40.03%`) | **PASS** |
| Custom `40%/5%` | Yellow | `100,000` | `1.5771` | `0.904003` | `3.15406` | `5,017` (`5.02%`) | **PASS** |
| Custom `40%/5%` | Blue | `100,000` | `1.1488` | `0.949691` | `4.20199` | `40,000` (`40.00%`) | **PASS** |

- **Result:** **`16 / 16` Bonferroni PASS**, `maxDiceHistoryLengthObserved = 250 / 250` (bounded ring buffer intact).

---

## 3. Original `70,000`-Match Regression Suite Re-Verification (Seeds `1001..1007`)

Re-executed all `7` Phase 00–02 regression configurations (`10,000` matches each = **`70,000` matches**), now driven by the upgraded AI 2.0 `BotPlayerService`:

| Config ID | Seed | Completed | Stalled | Illegal Moves | Phantom Turns | False Safe-Square Choices | Invariant Violations | Difficulty Win Shares |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `4p_classic_medium` | `1001` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `25.00%` |
| `4p_mild_medium` | `1002` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `25.00%` |
| `4p_strong_medium` | `1003` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `25.00%` |
| `4p_custom_40_05_medium` | `1004` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `25.00%` |
| `2p_classic_medium` | `1005` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `50.00%` |
| `3p_classic_medium` | `1006` | `10,000` | `0` | `0` | `0` | `0` | `0` | Medium `33.33%` |
| `4p_classic_ai_difficulty_matrix` | `1007` | `10,000` | `0` | `0` | `0` | `0` | `0` | **Hard `56.72%`, Medium `36.31%`, Easy `3.48%`** |
| **TOTAL** | — | **`70,000`** | **`0`** | **`0`** | **`0`** | **`0`** | **`0`** | `maxTurnHistoryObserved = 250 / 250` |

> **Notable Improvement on Seed `1007` (`4p_classic_ai_difficulty_matrix`):** In Phase 02, `4p_classic_ai_difficulty_matrix` had minimal separation between tiers because `Hard` and `Medium` shared almost identical heuristics. With AI 2.0 on the exact same seed `1007`, `Hard` rose to **`56.72%`**, `Medium` scored **`36.31%`**, and `Easy` scored **`3.48%`** — proving massive tactical improvement without a single invariant violation.

---

## 4. Persistence-Aware Match Simulation Re-Verification (`10,000` Matches)

- **Seed:** `20260202`
- **Matches Completed:** **`10,000 / 10,000`**
- **V2 Save/Validate/Hydrate Checkpoint Round Trips:** **`187,762 / 187,762` passed (`0` failed)** — exceeding Phase 02's `164,462` round trips because AI 2.0 strategic matches exhibit richer mid-game captures and tactical turns while maintaining `100%` V2 schema compliance.

---

## 5. Headless Chrome End-to-End Verification (`Chrome 158.0.8127.37`)

Executed against the production build (`dist/ludo-arena/browser`) served on `http://127.0.0.1:4313` (`audit/scripts/run-phase03-browser-e2e.mjs`):

| E2E Workflow | Result | Verified Evidence | Screenshot |
|---|---|---|---|
| **Workflow 1:** Human vs `Easy`, `Medium`, `Hard` under `prefers-reduced-motion: reduce` | **PASS** | `Easy` moved `[5,28,46,-1]` (suboptimal); `Medium` & `Hard` escaped threat into home lane `[5,22,52,-1]`; `0` page errors | `01-human-vs-hard-ai-gameplay.png` |
| **Workflow 2:** Save & Exit during Computer `SELECTING_TOKEN` -> Continue Game -> Play Again | **PASS** | Resumed bot moved deterministically (`resumedBotMoved: true`); Play Again preserved `hard` difficulty and 2-player setup | `02-home-resume-computer-turn.png` |
| **Workflow 3:** 4-Player All-Computer Offline Mode (`setOffline(true)`) + Restart during AI turn | **PASS** | Executed `3` full offline AI rolls/moves with zero network requests; clicking New Game cancelled pending AI turns cleanly | `03-all-computer-4p-offline-gameplay.png`, `04-restart-during-ai-turn-setup.png` |
