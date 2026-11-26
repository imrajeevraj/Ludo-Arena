# 04 — Automated Test Baseline

- **Verification IDs:** `VER-TST-001` (Baseline A), `VER-TST-002` (Baseline B)
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Test Runner:** `@angular/build:unit-test` (`21.2.30`) executing `Vitest v4.1.12` (`jsdom@27.4.0`)
- **Evidence Files:**
  - `audit/evidence/tests/baseline-a-tests.txt`
  - `audit/evidence/tests/baseline-b-tests.txt`
  - `audit/evidence/tests/ng-test-help.txt`

---

## 1. Baseline Comparison Summary

Per P00.4, two strictly separated test baselines were recorded so newly added defect-reproduction tests do not obscure the original repository pass rate:

| Metric | Baseline A (Original Repository Tests) | Baseline B (Existing + Phase 00 Regression & Simulation Tests) |
|---|---:|---:|
| Total Test Suites | `4` | `12` (`4` original + `6` regression + `2` simulation) |
| Passed Suites | `4` | `6` (`4` original + `2` simulation) |
| Failed Suites | `0` | `6` *(intentional RED acceptance gates reproducing confirmed defects)* |
| **Total Tests Discovered** | **`29`** | **`58`** (`29` original + `29` Phase 00 added) |
| **Passed Tests** | **`29`** (`100.0%`) | **`33`** (`29` original + `4` Phase 00 passing verification/simulation tests) |
| **Failed Tests** | **`0`** (`0.0%`) | **`25`** *(all 25 reproduce confirmed Phase 00 defects — zero unexpected regressions)* |
| Skipped Tests | `0` | `0` |
| Vitest Execution Duration | `4.04 s` (`7.95 s` wall w/ build) | `5.67 s` |
| Exit Code | `0` | `1` *(expected while Phase 01 defects remain unpatched per Rule 7 & Section 8)* |

---

## 2. Baseline A — Original Repository Suites (`29 / 29` Passed)

| Suite File | Tests | Passed | Failed | Duration | Coverage Scope & Limitations |
|---|---:|---:|---:|---:|---|
| `src/app/app.spec.ts` | `2` | `2` | `0` | `201 ms` | Home screen render and player color selection in `setup(1) -> startGame()` |
| `src/app/core/engine/game-engine.spec.ts` | `14` | `14` | `0` | `784 ms` | 52-cell path, release on 6, exact finish, normal capture, safe square, turn rotation, 3-sixes, 1st-player ranking, 3 `BotPlayerService` smoke checks, 100k Strong & Fair seeded roll checks, custom normalization |
| `src/app/core/services/animation-engine.spec.ts` | `11` | `11` | `0` | `2,334 ms` | Dice face immutability, concurrent roll lock, 1–6 step transitions, corner pathing, turn switch after move, stack positions, capture preview, resize math, reset cancel, double-click guard, reduced motion |
| `src/app/core/services/game-persistence.service.spec.ts` | `2` | `2` | `0` | `8 ms` | Basic JSON save/load/clear and malformed `{invalid` JSON error throw |

### Flakiness & Timing Evaluation (Baseline A)
- **Flaky Tests:** `0` observed across 3 consecutive runs (`baseline-a-tests.txt`, `baseline-a-coverage.txt`, `baseline-b-tests.txt`).
- **Timing-Dependent Tests:** `animation-engine.spec.ts` sets `diceAnim.timeScale = 0.05` and `tokenAnim.timeScale = 0.05` (`lines 41-42`) rather than fake timers, relying on real `setTimeout` (`~4–30ms`) wall-clock scheduling (`2.33s` total suite runtime). Under extreme CI CPU starvation, wall-clock `setTimeout` tests are slower than deterministic virtual clocks, though they did not flake on reference hardware.
- **Unseeded Test Dependency:** `BotPlayerService` (`easy` mode) uses `Math.floor(Math.random() * moves.length)`, though `game-engine.spec.ts:107` asserts set membership (`toContain(move)`) rather than a specific index.
- **Shell Caveat (`REC-031`):** `README.md:18` documents `npm test -- --watch=false`, which fails to forward `--watch=false` in Windows PowerShell 5.1 unless invoked as `npx ng test --watch=false` or `npm test '--' --watch=false`.

---

## 3. Baseline B — Phase 00 Added Suites (`29` New Tests: `4` Green Verification + `25` Red Acceptance Gates)

| Added Suite File | Total | Passed | Failed (Expected Defect Gates) | Defects Covered |
|---|---:|---:|---:|---|
| `src/tests/simulation/dice-distribution/dice-distribution.simulation.spec.ts` | `2` | `2` | `0` | P00.6 Mild (`25%/10%`) & Custom (`40%/5%`) seeded distributions |
| `src/tests/simulation/full-match/full-match.simulation.spec.ts` | `1` | `1` | `0` | P00.6/P00.7 deterministic 2P, 3P, and 4P match completion |
| `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` | `5` | `1` (`REC-013`) | `4` | `REC-002a`, `REC-002b`, `REC-006`, `REC-012`, `REC-013` |
| `src/tests/regression/player-ranking/player-ranking.regression.spec.ts` | `3` | `0` | `3` | `REC-005a` (2P game-over), `REC-005b` (4P bonus turn), `REC-023` |
| `src/tests/regression/bot-authorization/bot-authorization.regression.spec.ts` | `3` | `0` | `3` | `REC-001a` (controller), `REC-001b` (board DOM), `REC-008` (Hard AI safe square) |
| `src/tests/regression/turn-management/turn-management.regression.spec.ts` | `3` | `0` | `3` | `REC-015` (rules disclosure), `REC-024a` (`>=` sixes), `REC-024b` (`>6` save) |
| `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts` | `3` | `0` | `3` | `REC-003a` (dice fault), `REC-003b` (hop fault), `REC-011` (capture cancel epoch) |
| `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` | `9` | `0` | `9` | `REC-004`, `REC-007a`, `REC-007b`, `REC-007c`, `REC-009`, `REC-010`, `REC-014`, `REC-016`, `REC-018` |
| **Total Added in Phase 00** | **`29`** | **`4`** | **`25`** | **All 10 original + 9 high/medium additional findings gated** |
