# 02 — Turn Resolution, Ranking & Consecutive-Sixes Remediation (`P01.2`)

- **Work Package:** `P01.2`
- **Addressed Defects:** `REC-005` (Critical — `RESOLVED`), `REC-015` (Medium — `RESOLVED`), `REC-024a` & `REC-024b` (`REC-024`, Medium — `RESOLVED`)
- **Modified Source Files:**
  - `src/app/core/engine/game-engine.ts`
  - `src/app/app.ts`
  - `src/app/app.html`
  - `src/tests/regression/player-ranking/player-ranking.regression.spec.ts`
  - `src/tests/regression/turn-management/turn-management.regression.spec.ts`

---

## 1. Root Cause Analysis

1. **Phantom Bonus Turns & Delayed 2P `GAME_OVER` (`REC-005`):**
   - In Phase 00, `GameEngine.resolveTurn()` evaluated `const extra = dice === 6 || (this.extraTurnOnCapture && captures > 0)` *before* checking whether the active player had just finished all four tokens (`finished === 4`) or whether `ranking.length >= players.length - 1`.
   - Across `70,000` simulated matches in Phase 00, this produced **`10,761` phantom turns** awarded to already-finished players and prevented 2-player matches from ending immediately when the winning move rolled a `6`.
2. **Split & Conflicting Rule Logic (`REC-015`):**
   - `App.resolveRoll()` enforced consecutive-six forfeiture *before* move selection while `GameEngine.resolveTurn()` enforced it *after* a move; `App.selectToken()` contained a misleading `'Token reached home! Roll again'` announcement branch even though `GameEngine` grants bonus turns solely on rolling `6` or capturing an opponent; and `app.html` omitted the consecutive-sixes rule from the *How to Play* dialog.
3. **Brittle Equality & Save Bounds on Consecutive Sixes (`REC-024a`, `REC-024b`):**
   - `App.resolveRoll()` checked `this.engine.consecutiveSixes === this.maxConsecutiveSixes - 1` instead of `>=`, allowing a player who rolled `>= 3` sixes under *No three-sixes rule* (`0`) and then enabled the three-sixes rule (`3`) mid-turn to bypass forfeiture forever.
   - `isValidSave()` rejected any saved match with `consecutiveSixes > 6` even when `maxConsecutiveSixes === 0`.

---

## 2. Implemented Remediation

1. **Deterministic Turn-Resolution Precedence (`game-engine.ts:322-369`):**
   ```text
   Validate dice & captures
   → Reconcile player.finished & deduplicated ranking
   → Check match completion (isMatchComplete) OR finished active player → immediate nextTurn() / GAME_OVER
   → Apply consecutive-sixes counter & >= maxConsecutiveSixes limit
   → Evaluate eligible bonus turn (dice === 6 || (extraTurnOnCapture && captures > 0))
   → Advance to next eligible player via bounded nextTurn()
   ```
2. **Unified Roll Evaluation (`game-engine.ts:216-246` & `app.ts:320-386`):**
   - Added `GameEngine.evaluateRoll(dice)` returning `'CONSECUTIVE_SIXES_FORFEIT' | 'NO_LEGAL_MOVES' | 'SELECTING_TOKEN'` using `wouldExceedConsecutiveSixes(dice)` (`>= this.maxConsecutiveSixes - 1`).
   - Refactored `App.resolveRoll()` to delegate directly to `this.engine.evaluateRoll(result)`, eliminating duplicated rule logic between controller and engine.
3. **UI Rules & Announcement Alignment (`app.html:117,165` & `app.ts:535-565`):**
   - Added explicit rule bullet to `.rules-list`: *"Rolling three consecutive 6s ends your turn immediately (configurable in Game Settings)."*
   - Disabled the in-game `⚙` Game Settings button while `rolling || animatingMove` so rules cannot be mutated mid-animation.
   - Reconciled post-move announcements so bonus rolls are announced accurately (`Rolled a 6! Token reached home — bonus roll...` vs `Token reached home — <Next Player>'s turn`), and cancelled pending bot schedules immediately upon `GAME_OVER`.
4. **No-Limit Six Streak Persistence (`game-save-validator.ts:255-263`):**
   - Permitted non-negative integer `consecutiveSixes` (`0..1000`) when validating saved sessions so legitimate streaks `> 6` under `maxConsecutiveSixes === 0` save and restore cleanly.

---

## 3. Quantitative & Regression Verification

- **Regression Suites:**
  - `player-ranking.regression.spec.ts` (`5/5` passing: `REC-005a` 2P final-token six finish, `REC-005b` 4P final-token six finish, `P01.1/P01.2` 3P final-token six finish).
  - `turn-management.regression.spec.ts` (`5/5` passing: `REC-015`, `REC-024a`, `REC-024b`, finished-player turn skipping & ranking deduplication, disabled six-limit streaks).
- **70,000-Match Simulation Verification (`audit/phase-01/evidence/simulations/match-simulations-70k.json`):**
  - **Before (`Phase 00`):** `10,761` phantom turns (`1,622` in 4P Classic, `1,779` in 4P Mild, `2,107` in 4P Strong, `2,149` in 4P Custom, `585` in 2P Classic, `1,159` in 3P Classic, `1,360` in 4P AI Matrix).
  - **After (`Phase 01`):** **`0` phantom turns** across all `70,000` simulated matches (`0` duplicate rankings).
