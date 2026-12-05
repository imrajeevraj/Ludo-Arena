# 17 — Historical Engine Integrity & Simulation Re-Verification (`Section 6`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Runner:** `node audit/scripts/execute-phase03-simulations.mjs --phase04-integrity`
- **Raw Evidence Artifacts:**
  - `audit/phase-04/evidence/simulations/ai-differential-50k-states.json`
  - `audit/phase-04/evidence/simulations/dice-probability-1.8M.json`
  - `audit/phase-04/evidence/simulations/match-simulations-70k.json`
  - `audit/phase-04/evidence/simulations/persistence-roundtrip-10k-matches.json`
  - `audit/phase-04/evidence/simulations/phase04-integrity-stdout.txt`

---

## 1. Re-Verified Historical Integrity Matrix

| Integrity Suite | Requirement | Phase 04 Measured Result | Verdict |
|---|---:|---:|---|
| **Dice Probability Audit** | `1,800,000` rolls, `16/16` Bonferroni PASS | **`1,800,000` rolls, `16/16` PASS** (`maxDiceHistory = 250 / 250`) | **PASS** |
| **Authoritative Regression Matches** | `70,000` matches (`seeds 1001..1007`), `0` violations | **`70,000 / 70,000` completed**, `0` illegal moves, `0` phantom turns, `0` stalled, `0` false safe-square AI choices, `0` invariant violations | **PASS** |
| **Persistence-Aware Matches** | `10,000` matches, `>= 100,000` checkpoints, `0` fails | **`10,000 / 10,000` completed**, **`187,762 / 187,762` checkpoint round trips PASS (`0` failed)** | **PASS** |
| **AI Differential Rule Parity** | `>= 50,000` reachable states, `0` mismatches | **`52,079` reachable states (`312,474` hypothetical dice checks)**, **`0` mismatches**, `0` live mutations, `0` live RNG calls | **PASS** |
| **Phase 04 Bulk Animation Paths** | `>= 50,000` path cases, `0` errors | **`50,000` cases**, `0` skipped cells, `0` bad logical paths, `0` wrong final positions | **PASS** |

## 2. AI Tournament Source-Equivalence Statement (`Section 6`)

Zero files inside `src/app/core/ai/**`, `src/app/core/engine/game-engine.ts`, or `src/app/core/services/dice.service.ts` were modified during Phase 04 (`git diff babd132..HEAD -- src/app/core/ai src/app/core/engine/game-engine.ts src/app/core/services/dice.service.ts` is empty). Therefore, Phase 03's held-out `70,000`-match AI tournament results (`audit/phase-03/ai-tournament-results.json`: `Medium vs Easy = 85.84%`, `Hard vs Medium = 62.23%`, `Hard vs Original Hard = 82.99%`) remain bit-identical, corroborated by re-verifying all `70,000` authoritative regression matches (including `seed 1007` AI difficulty matrix) and `52,079` differential parity states above.
