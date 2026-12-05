# 08 — Phase 01 Regression & Test Verification Report

- **Section:** Phase 01 Section 7 (`Testing Strategy`)
- **Test Runner:** Vitest `4.1.12` (`@angular/build:unit-test`, `jsdom 27.4.0`, `@vitest/coverage-v8 4.1.12`)
- **Evidence Files:**
  - `audit/phase-01/evidence/before/test-baseline.txt`
  - `audit/phase-01/evidence/coverage/v8-coverage-gate.txt`
  - `audit/phase-01/evidence/after/full-test-suite.txt`

---

## 1. Six-Category Test Classification Breakdown

Per Section 7, Phase 01 maintains strict, transparent reporting across all six test classifications without deleting, skipping, or weakening any Phase 00 test:

| # | Test Classification | Suite Count | Before (`Phase 00`) | After (`Phase 01`) | Status |
|---:|---|---:|---:|---:|---|
| 1 | **Original baseline tests** (`app.spec.ts`, `game-engine.spec.ts`, `animation-engine.spec.ts`, `game-persistence.service.spec.ts`) | `4` | `29 / 29` PASS | **`29 / 29` PASS** | **100% Preserved** |
| 2 | **Phase 01 targeted regression tests** (from Phase 00 RED gates + `REC-013` + `board-geometry` spec) | `6` | `1 / 21` PASS (`20` RED) | **`21 / 21` PASS (`0` RED)** | **100% Remediated (`20` RED → GREEN)** |
| 3 | **Deferred-phase known failures** (`REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018` in `persistence-integrity.regression.spec.ts`) | *(in persistence suite)* | `0 / 5` PASS (`5` RED) | **`0 / 5` PASS (`5` RED)** | **Explicitly Deferred to Phase 02** |
| 4 | **Newly introduced Phase 01 tests** (`game-save-validator.spec.ts`, `phase01-compatibility.regression.spec.ts`, and `P01.1`–`P01.5` additions) | `2` new + `5` expanded | `0` | **`21 / 21` PASS** | **100% Passing** |
| 5 | **Simulation unit tests** (`dice-distribution.simulation.spec.ts`, `full-match.simulation.spec.ts`) | `2` | `3 / 3` PASS | **`3 / 3` PASS** | **100% Preserved** |
| 6 | **Unexpected failures** | — | `0` | **`0`** | **Zero Regressions** |
| — | **Complete Unfiltered Project Total** | **`14` suites** | **`33 / 58` PASS (`56.90%`)** | **`74 / 79` PASS (`93.67%`)** | **5 Deferred Phase 02 RED Remain** |
| — | **Phase 01 Acceptance Gate Total** *(excluding 5 deferred Phase 02 specs)* | **`13` suites** | **`33 / 53` PASS (`62.26%`)** | **`70 / 70` PASS (`100.00%`)** | **GATE PASS (`exit 0`)** |

---

## 2. Suite-by-Suite Execution Matrix

| Suite Path | Tests | Passed | Failed | Notes |
|---|---:|---:|---:|---|
| `src/app/app.spec.ts` | `2` | `2` | `0` | Original baseline |
| `src/app/core/engine/game-engine.spec.ts` | `14` | `14` | `0` | Original baseline (3-line `engine.dice = 1` contract alignment) |
| `src/app/core/services/animation-engine.spec.ts` | `11` | `11` | `0` | Original Section 22 QA suite |
| `src/app/core/services/game-persistence.service.spec.ts` | `2` | `2` | `0` | Original baseline |
| `src/tests/simulation/dice-distribution/dice-distribution.simulation.spec.ts` | `2` | `2` | `0` | Seeded Mild & Custom distributions |
| `src/tests/simulation/full-match/full-match.simulation.spec.ts` | `1` | `1` | `0` | Deterministic 2P/3P/4P matches |
| `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` | `7` | `7` | `0` | `REC-002a/b`, `REC-006`, `REC-012`, `REC-013`, `P01.1`, `P01.5` |
| `src/tests/regression/player-ranking/player-ranking.regression.spec.ts` | `5` | `5` | `0` | `REC-005a/b`, `REC-023`, `P01.1/P01.2` 3P & snapshot immutability |
| `src/tests/regression/turn-management/turn-management.regression.spec.ts` | `5` | `5` | `0` | `REC-015`, `REC-024a`, `REC-024b`, `P01.2` skip & streak tests |
| `src/tests/regression/bot-authorization/bot-authorization.regression.spec.ts` | `4` | `4` | `0` | `REC-001a/b`, `REC-008`, `P01.3 / REC-022` stale timer & origin isolation |
| `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts` | `7` | `7` | `0` | `REC-003a/b`, `REC-011`, `P01.4` fault injection & session isolation |
| `src/app/core/engine/game-save-validator.spec.ts` | `4` | `4` | `0` | `P01.6` cross-field saved-state invariants & corrupt discard |
| `src/tests/regression/ui-compatibility/phase01-compatibility.regression.spec.ts` | `6` | `6` | `0` | Section 9 & 10 UI compatibility, DOM clicks, audio & defensive branches |
| `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` | `9` | `4` | `5` | `REC-007a/b/c` & `REC-016` **PASS**; `REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018` **DEFERRED (Phase 02)** |
| **TOTAL** | **`79`** | **`74`** | **`5`** | **Zero unexpected failures** |
