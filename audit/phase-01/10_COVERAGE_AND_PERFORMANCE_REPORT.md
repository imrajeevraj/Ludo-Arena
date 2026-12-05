# 10 — Coverage, Bundle & Performance Verification Report

- **Section:** Phase 01 Sections 9 & 10 (`Coverage, Performance & UI Compatibility Verification`)
- **Evidence Artifacts:**
  - `audit/phase-01/evidence/coverage/v8-coverage-gate.txt`
  - `audit/phase-01/evidence/coverage/coverage-final.json`
  - `audit/phase-01/evidence/build/npm-run-build-after.txt`
  - `audit/phase-01/evidence/performance/engine-and-persistence-benchmarks.json`

---

## 1. V8 Coverage Comparison Against Phase 01 Quality Targets

All **8 out of 8** proposed Phase 01 coverage targets were met and exceeded through genuine functional, fault-injection, invariant, and DOM compatibility tests:

| Metric | Phase 00 Baseline | Phase 01 Target | Phase 01 Verified | Delta vs Baseline | Target Verdict |
|---|---:|---:|---:|---:|---|
| Overall statements | `67.14%` | `≥ 80.00%` | **`88.41%`** | `+21.27 pp` | **PASS** |
| Overall branches | `64.55%` | `≥ 75.00%` | **`82.27%`** | `+17.72 pp` | **PASS** |
| Overall functions | `64.96%` | `≥ 80.00%` | **`83.12%`** | `+18.16 pp` | **PASS** |
| Overall lines | `74.10%` | `≥ 85.00%` | **`90.63%`** | `+16.53 pp` | **PASS** |
| `game-engine.ts` lines | `93.45%` | `≥ 95.00%` | **`95.74%`** | `+2.29 pp` | **PASS** |
| `game-engine.ts` branches | `77.27%` | `≥ 90.00%` | **`91.20%`** | `+13.93 pp` | **PASS** |
| `dice.service.ts` lines | `82.50%` | `≥ 95.00%` | **`95.71%`** | `+13.21 pp` | **PASS** |
| `app.ts` branches | `28.07%` | `≥ 55.00%` | **`77.66%`** | `+49.59 pp` | **PASS** |

### Remaining Untested Non-Critical Paths

1. `src/app/core/engine/game-save-validator.ts` (`66.96%` lines / `71.82%` branches): Individual structural guard branches for rare malformed field combinations (e.g., invalid `diceDisplayByPlayer` tuple arity or invalid `history` timestamp `NaN`) that follow the identical `{ valid: false, reason }` pattern as the tested invariants; comprehensive schema-fuzzing tests are scheduled alongside Phase 02 schema migration.
2. `src/app/core/services/token-animation.service.ts` (`80.35%` lines / `62.14%` branches): Multi-frame `timeScale = 1` intermediate easing branches (`runFinalSettle` cancellation mid-tick and `navigator.vibrate` haptics on mobile browsers).

---

## 2. Production Bundle Size Comparison

| Artifact | Phase 00 Baseline (`efbc038`) | Phase 01 Verified | Delta | Budget Limit |
|---|---:|---:|---:|---:|
| `main-*.js` (raw / transfer) | `375.15 kB / 94.46 kB` | `389.27 kB / 97.15 kB` | `+14.12 kB / +2.69 kB` | — |
| `styles-*.css` (raw / transfer) | `21.68 kB / 4.74 kB` | `21.68 kB / 4.74 kB` | `0.00 kB / 0.00 kB` | — |
| **Initial Total (raw / transfer)** | **`396.82 kB / 99.20 kB`** | **`410.95 kB / 101.89 kB`** | **`+14.13 kB / +2.69 kB`** | `500.00 kB` warn / `1.00 MB` error |

The `+2.69 kB` estimated gzipped transfer growth is 100% attributable to the new `game-save-validator.ts` cross-field invariant module, centralized input validators, bot context isolation, and animation fault-recovery logic, with **zero** new runtime dependencies added.

---

## 3. Micro-Benchmark & Memory Lifecycle Comparison

| Benchmark | Phase 00 Baseline | Phase 01 Verified | Target | Verdict |
|---|---:|---:|---:|---|
| `10,000` `DiceProbabilityService.roll()` p50 / p95 | `0.0001 ms / 0.0002 ms` | `0.0001 ms / 0.0006 ms` | `< 1.0000 ms` p95 | **PASS** |
| `10,000` `legalMoves() + previewCaptures()` p50 / p95 | `0.0009 ms / 0.0029 ms` | `0.0010 ms / 0.0100 ms` | `< 10.0000 ms` p95 | **PASS** |
| `500` × 50-turn match lifecycle cycles p50 / p95 | `0.0185 ms / 0.0341 ms` | `0.0289 ms / 0.0948 ms` | Bounded, leak-free | **PASS** |
| Pending stale bot timers after reset/destroy | Vulnerable (`REC-022`) | **`0`** (`scheduleToken` + context guard) | `0` | **PASS** |
| Permanent animation locks under fault injection | Froze (`REC-003`) | **`0`** (`7/7` fault specs recover) | `0` | **PASS** |

---

## 4. UI Compatibility Matrix (Section 10)

Verified via `src/tests/regression/ui-compatibility/phase01-compatibility.regression.spec.ts` (`6/6` passing) and `animation-engine.spec.ts` (`11/11` passing):
- Home screen, Setup screen, 2P / 3P / 4P modes, All-Human / Human-vs-Bot / All-Bot matches, all 4 board anchor orientations (`red`, `green`, `yellow`, `blue`), 3D dice animations, step-by-step token hops, capture animations, Web Audio synthesis across all 13 sound cues, dark/light themes, *How to Play* & *Game Settings* dialogs, *Winner Celebration* modal, Replay flow, and `prefers-reduced-motion` support all remain 100% functional.
- Known Phase 05 responsive layout defect `REC-021` (`844×390` landscape pod overlap and `768px`-height vertical overflow) remains explicitly documented and open for Phase 05.
