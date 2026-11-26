# 05 — Code Coverage Report

- **Verification ID:** `VER-COV-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Coverage Provider:** `@vitest/coverage-v8@^4.1.12` via `npx ng test --watch=false --coverage`
- **Evidence Files:**
  - `audit/evidence/coverage/baseline-a-coverage-attempt.txt` (initial unconfigured failure)
  - `audit/evidence/coverage/baseline-a-coverage.txt` (verified V8 coverage of original 29 tests)
  - `audit/evidence/coverage/baseline-a/clover.xml` & `coverage-final.json`
  - `audit/evidence/coverage/baseline-b/clover.xml` & `coverage-final.json`

---

## 1. Initial Coverage Tooling Finding

At commit `efbc038009f891fa463a60f184ae7afaa676abb5`, running `npx ng test --watch=false --coverage` exited with code `1` because `@vitest/coverage-v8` was not declared in `package.json` (`audit/evidence/coverage/baseline-a-coverage-attempt.txt`). Per P00.4, `@vitest/coverage-v8@^4.1.12` was installed as a test-only `devDependency` **before** adding any Phase 00 regression tests so Baseline A coverage reflects the exact original test suite.

---

## 2. Baseline A Coverage Summary (Original 4 Suites / 29 Tests)

| Scope | % Statements | % Branches | % Functions | % Lines |
|---|---:|---:|---:|---:|
| **All Files (Baseline A)** | **`67.14%`** | **`64.55%`** | **`64.96%`** | **`74.10%`** |
| `src/app/` (`app.ts` + `app.html`) | `39.46%` | `28.70%` | `31.57%` | `50.67%` |
| `src/app/core/engine/` (`game-engine.ts`) | `86.56%` | `77.27%` | `89.47%` | `93.45%` |
| `src/app/core/services/` | `76.13%` | `65.36%` | `84.37%` | `77.32%` |
| `src/app/features/game/` | `83.98%` | `87.20%` | `75.00%` | `87.24%` |

---

## 3. Per-File Baseline A Coverage & Critical Uncovered Code Paths

| File | % Stmts | % Branch | % Funcs | % Lines | Critical Uncovered Lines & Risk |
|---|---:|---:|---:|---:|---|
| `src/app/app.html` | `24.86%` | `32.60%` | `0.00%` | `37.90%` | `lines 145–187` — Winner modal, Rules modal, Settings modal, custom probability inputs completely unexercised |
| `src/app/app.ts` | `55.13%` | **`28.07%`** | `54.54%` | `55.66%` | `lines 88–138` (`ngOnInit` restore), `186–195` (custom dice), `276–280` (dice error catch), `450–467` (`scheduleComputerTurn`), `504–530` (`replayMatch`, `backHome`, `toggleFullscreen`), `614–678` (`isValidSave`) **0% tested** |
| `src/app/core/engine/game-engine.ts` | `86.56%` | `77.27%` | `89.47%` | `93.45%` | `lines 164–167` (`GAME_OVER` transition in `nextTurn()`!) and `177–178` (`rollNoMove`) **never executed in Baseline A** |
| `src/app/core/services/animation-coordinator.service.ts` | `79.31%` | `54.54%` | `84.61%` | `89.36%` | `lines 26–35` (`isBusy`), `epoch !== sessionEpoch` rejection branches |
| `src/app/core/services/bot-player.service.ts` | `84.84%` | `63.88%` | `100.0%` | `88.00%` | `lines 26–28` — **Hard AI capture-scoring inner loop never executed** (`game-engine.spec.ts` tested Hard AI only with all tokens in yard at `-1`!) |
| `src/app/core/services/dice.service.ts` | `81.48%` | `68.18%` | `83.33%` | `82.50%` | `lines 40–49` (`strategicBonus` / `smartBoost`), `56` (range guard), `71` (`isLocked`) |
| `src/app/core/services/dice-animation.service.ts` | `85.89%` | `81.35%` | `92.85%` | `85.71%` | `lines 85–95` (`setInitialFaces`), `188–190` (mid-frame runId cancel), `209–216` (`LIFTING` stage) |
| `src/app/core/services/token-animation.service.ts` | `79.55%` | `62.87%` | `84.00%` | `82.52%` | `lines 242–252` (home finish & safe-star pulses), `323–326` (reduced-motion capture), `600–611` (`triggerFinishPop`) |
| `src/app/core/services/turn-manager.service.ts` | `66.66%` | `75.00%` | `50.00%` | `61.11%` | `lines 27–33` (`scheduleBotAction` timer execution) **never tested** |
| `src/app/core/services/visual-effects.service.ts` | `93.47%` | `100.0%` | `84.21%` | `97.05%` | `line 59` (capture burst cleanup callback) |
| `src/app/core/services/game-audio.service.ts` | `19.44%` | `34.88%` | `66.66%` | `14.28%` | `lines 30–108` (`AudioContext` unavailable in `jsdom` without mock) |
| `src/app/core/services/game-engine.service.ts` | `100.0%` | `100.0%` | `100.0%` | `100.0%` | Fully covered |
| `src/app/core/services/game-persistence.service.ts` | `100.0%` | `100.0%` | `100.0%` | `100.0%` | Covered (note: lacks internal `try/catch` for `SecurityError`/`QuotaExceededError`) |
| `src/app/features/game/winner-celebration.component.ts` | **`8.33%`** | `37.50%` | `12.50%` | **`4.00%`** | **End-game celebration UI never rendered in any Baseline A test** |
| `src/app/features/game/ludo-board.component.ts` | `82.78%` | `82.83%` | `77.55%` | `84.71%` | Non-Red orientations (`green`, `yellow`, `blue` anchors at `lines 360–365`) and cell click handlers (`520–526`) uncovered |
| Other 8 `features/game/*.component.ts` files | `89%–100%` | `88%–100%` | `50%–100%` | `87%–100%` | High structural coverage from component mount tests |

---

## 4. Root-Cause Link Between Coverage Gaps and Confirmed Defects

Baseline A's aggregate line coverage (`74.10%`) masked severe **branch-coverage blindness (`28.07%` in `app.ts`)** in orchestration-critical paths:

1. `app.ts:isValidSave` (`0%` branch coverage) -> hid `REC-007`, `REC-016`, and `REC-024b`.
2. `app.ts:ngOnInit` restore + `replayMatch` + `backHome` (`0%` coverage) -> hid `REC-004`, `REC-009`, `REC-014`, and `REC-018`.
3. `app.ts:rollDice` error catch & `selectToken` (`0%` fault-branch coverage) -> hid `REC-001`, `REC-003`, and `REC-011`.
4. `game-engine.ts:nextTurn` `GAME_OVER` & 4th-token six finish -> hid `REC-005`.
5. `bot-player.service.ts:19-30` Hard AI board evaluation (`0%` coverage on board tokens) -> hid `REC-008`.

With the 29 Phase 00 regression and simulation tests added in Baseline B, all five previously blind subsystem paths are now directly exercised by automated assertions.
