# 01 — Engine Input & Loop Hardening (`P01.1`)

- **Work Package:** `P01.1`
- **Addressed Defects:** `REC-002` (Critical — `RESOLVED`), `REC-023` (Medium — `RESOLVED`), `REC-007` engine loop component (Critical — `RESOLVED`), `REC-030` (Low — `DESIGN_DECISION_REQUIRED`, retained backward-compatible `57` scale)
- **Modified Source Files:**
  - `src/app/core/models/game.models.ts`
  - `src/app/core/engine/game-engine.ts`
  - `src/app/core/engine/game-engine.spec.ts` (3-line authoritative `engine.dice = 1` contract alignment)
  - `src/tests/regression/dice-validation/dice-validation.regression.spec.ts`
  - `src/tests/regression/player-ranking/player-ranking.regression.spec.ts`

---

## 1. Root Cause Analysis

1. **Unvalidated & Mismatched Dice Values (`REC-002`):**
   - `GameEngine.legalMoves(dice)`, `getStepPositions(from, dice)`, `previewCaptures(tokenIndex, dice)`, `move(tokenIndex, dice)`, `rollNoMove(dice)`, and `resolveTurn(dice, ...)` lacked integer range guards (`1..6`).
   - Passing fractional values such as `2.5` mutated `player.tokens[tokenIndex]` to `12.5` *before* throwing a `TypeError` during coordinate indexing (non-atomic partial state corruption).
   - `GameEngine.move(tokenIndex, dice)` accepted any caller-supplied `dice` value without verifying equality against `this.dice`.
2. **Unvalidated Player Configuration (`REC-023`):**
   - `GameEngine.start(players)` mutated `this.players` unconditionally without checking player count (`2..4`), positive integer ID uniqueness, valid `PlayerColor` uniqueness, valid `PlayerType`, or non-empty bounded names (`1..40` trimmed characters).
3. **Unbounded Turn Traversal (`REC-007` engine component):**
   - `GameEngine.nextTurn()` executed an unbounded `do { ... } while (this.currentPlayer.finished === 4)` loop that froze the browser main thread whenever all players had `finished === 4` (e.g., via tampered LocalStorage state).

---

## 2. Implemented Remediation

1. **Centralized Input Validators (`src/app/core/engine/game-engine.ts:26-36`):**
   - `isValidDiceValue(value: unknown): value is ValidDiceValue` enforces `typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6` (rejecting negative numbers, `0`, `>6`, fractions, `NaN`, `±Infinity`, `undefined`, `null`, strings, objects, and arrays).
   - `isValidTokenPosition(pos)` enforces integer `-1..57`; `isValidTokenIndex(idx)` enforces integer `0..3`.
   - Applied consistently across `legalMoves()`, `move()`, `rollNoMove()`, `resolveTurn()`, `evaluateRoll()`, `getStepPositions()`, `previewCaptures()`, and `wouldExceedConsecutiveSixes()`.
2. **Atomic Move Preconditions (`game-engine.ts:251-310`):**
   - `move(tokenIndex, dice)` verifies `this.phase === 'SELECTING_TOKEN'`, `isValidDiceValue(this.dice)`, `dice === this.dice`, `isValidTokenIndex(tokenIndex)`, active player eligibility (`finished < 4` and unranked), `legalMoves(dice, player).includes(tokenIndex)`, and valid destination coordinates **before** mutating any token, finished count, capture counter, ranking, phase, or history entry.
3. **Atomic Session Initialization (`game-engine.ts:52-103`):**
   - `start(players)` validates all `2..4` player entries into a staging array `validatedPlayers` before touching `this.players`, preserving any existing active match when an invalid configuration is rejected.
4. **Bounded `nextTurn()` Traversal (`game-engine.ts:374-425`):**
   - Replaced the unbounded `do ... while` loop with a bounded `for (let offset = 1; offset <= count; offset++)` scan (`<= 4` candidate inspections max), reconciling deduplicated rankings and transitioning deterministically to `GAME_OVER` via `finalizeGameOver()` whenever zero or one eligible player remains.
5. **`REC-030` Reconciliation:**
   - Per `audit/22_PHASE_01_HANDOFF.md` §1.1 and Constraint 1 (*Preserve all 29 original passing tests*), retained the `0..51` common-path / `52..56` home-lane / `57` finished coordinate scale so all existing coordinate assertions and `version: 1` saves remain 100% compatible. Visual entry-arrow alignment remains tracked as `DESIGN_DECISION_REQUIRED` for Phase 05 UI polish.

---

## 3. Verification Evidence

- **Unit & Regression Tests:**
  - `REC-002a`, `REC-002b`, and `P01.1` centralized helper validation in `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` -> **PASS**
  - `REC-023`, bounded `nextTurn()`, and full JSON snapshot immutability on rejected `move()`/`start()` in `src/tests/regression/player-ranking/player-ranking.regression.spec.ts` -> **PASS**
  - All 14 tests in `src/app/core/engine/game-engine.spec.ts` -> **PASS**
- **Evidence Artifacts:** `audit/phase-01/evidence/tests/p01-1-and-p01-2.txt`, `audit/phase-01/evidence/coverage/v8-coverage-gate.txt` (`game-engine.ts`: `95.74%` lines, `91.20%` branches, `100%` functions).
