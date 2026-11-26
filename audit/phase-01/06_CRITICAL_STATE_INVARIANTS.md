# 06 — Critical Saved-State Invariants & Atomic Hydration (`P01.6`)

- **Work Package:** `P01.6`
- **Addressed Defects:** `REC-007` saved-state invariants (Critical — `RESOLVED`), `REC-016` (Medium — `RESOLVED`), `REC-024b` (Medium — `RESOLVED`)
- **Deferred Phase 02 Persistence Scope:** `REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018`
- **Created / Modified Source Files:**
  - `src/app/core/engine/game-save-validator.ts` (new staged invariant validator)
  - `src/app/core/engine/game-save-validator.spec.ts` (new invariant unit tests)
  - `src/app/app.ts` (`ngOnInit`, `isValidSave`)

---

## 1. Root Cause Analysis

In Phase 00, `App.isValidSave()` validated individual JSON property bounds in isolation without verifying cross-field relationships across `players`, `tokens`, `finished`, `ranking`, `currentPlayerIndex`, `phase`, `dice`, and `legalMoves()`:
- **`REC-007a`:** Accepted `tokens: [57, 57, 57, 57]` paired with `finished: 0` (or `finished: 4` on all players, which triggered an infinite loop in `nextTurn()`).
- **`REC-007b`:** Accepted `phase: 'SELECTING_TOKEN'` with `dice: 3` when all active player tokens were in the yard (`-1`), leaving the restored game permanently deadlocked with `validTokens = []` and rolling disabled.
- **`REC-007c`:** Accepted duplicate ranking IDs (`ranking: [1, 1]`) and completed players (`finished: 4`) assigned as the active turn in non-terminal phases.
- **`REC-016`:** Used JS relational operators (`customBlueSix > 0 && customBlueSix < 100`) without `typeof === 'number'`, coercing booleans (`true -> 1`) and strings (`'25' -> 25`).

---

## 2. Staged Pre-Hydration Validation Pipeline

`validatePersistedGame(value: unknown): SaveValidationResult` (`src/app/core/engine/game-save-validator.ts`) executes side-effect-free validation across three stages before `App.ngOnInit()` mutates any field on `GameEngine`:

1. **Stage 1 — Schema & Structural Validation:**
   - Plain object check, `version === 1`, `2 <= players.length <= 4`.
   - Unique positive integer `id`s, unique valid `PlayerColor`s, valid `PlayerType`s, trimmed `1..40`-char names, 4 integer tokens in `-1..57`, non-negative integer `captured`.
   - Valid `currentPlayerIndex` within `[0, players.length - 1]` and `phase` in `WAITING_FOR_ROLL | SELECTING_TOKEN | GAME_OVER`.
2. **Stage 2 — Cross-Field Engine State Invariants (`REC-007`):**
   - **Finished Counter Exactness (`REC-007a`):** `player.finished === player.tokens.filter(pos => pos === 57).length` for every player.
   - **Ranking Uniqueness & Membership (`REC-007c`):** `new Set(ranking).size === ranking.length` and every ID exists in `players`.
   - **Terminal `GAME_OVER` Consistency:** At least `players.length - 1` players have `finished === 4`, all finished players appear in `ranking`, `ranking.length` is `players.length - 1` or `players.length`, and the legitimate single unfinished last-place player (`finished < 4`) may appear **only** at the final index of `ranking`.
   - **Non-Terminal Active Match Consistency:** Fewer than `players.length - 1` players have `finished === 4`, `ranking` contains all and only `finished === 4` players, and `players[currentPlayerIndex]` is unfinished and unranked.
   - **`SELECTING_TOKEN` Playability (`REC-007b`):** `isValidDiceValue(state.dice)` is true AND probing `legalMoves(state.dice)` on a temporary `GameEngine` yields `>= 1` legal move.
3. **Stage 3 — Configuration & Streak Validation (`REC-016`, `REC-024b`):**
   - `customBlueSix` and `customRedSix` (when defined) must pass `isValidCustomSixPercent` (`typeof === 'number' && Number.isFinite && 1..99`).
   - `maxConsecutiveSixes` in `0..6`; `consecutiveSixes` integer in `0..1000`.

---

## 3. Corrupt-Snapshot Recovery Policy

When `validatePersistedGame(saved)` returns `{ valid: false, reason }`:
1. Logs a concise diagnostic reason code (`console.warn('Saved Ludo game rejected (<REASON>); discarding corrupt snapshot.')`) without logging private player names or raw storage payloads.
2. Discards the corrupt snapshot via `this.persistence.clear()` so it cannot re-enter the game loop on subsequent loads.
3. Leaves `this.engine` completely untouched, keeps `this.screen = 'home'`, and sets `this.announcement = 'Previous saved game was invalid and could not be restored.'`.

---

## 4. Verification & Deferred Phase 02 Boundary

- **Verified GREEN (`Phase 01`):** `REC-007a`, `REC-007b`, `REC-007c`, `REC-016` in `persistence-integrity.regression.spec.ts` (`4/4` passing) + `4/4` unit tests in `game-save-validator.spec.ts` + `REC-024b` in `turn-management.regression.spec.ts`.
- **Explicitly Deferred to Phase 02 (`5` RED tests retained un-weakened in `persistence-integrity.regression.spec.ts`):**
  - `REC-004` (Home *Continue Game* CTA without page reload)
  - `REC-009` (Restored customized player configuration preserved on *Play Again*)
  - `REC-010` (`DiceProbabilityService.history` reset & bounded `GameEngine.history`)
  - `REC-014` (Separating user preferences from `ludo-arena-save` on Home/Setup)
  - `REC-018` (`Storage` `SecurityError` abstraction and in-memory fallback)
