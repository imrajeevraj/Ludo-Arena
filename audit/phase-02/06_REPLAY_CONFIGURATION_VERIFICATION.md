# 06 — Replay Configuration Preservation Verification (`P02.5` / `REC-009`)

- **Defect Closed:** `REC-009` (*High — Restored matches lose configuration when replayed*)
- **Implemented Modules:**
  - `src/app/core/state/game-session.store.ts` (`cloneMatchConfiguration`, `configuration`, `completedSnapshot`)
  - `src/app/core/state/game-session.facade.ts` (`replaySession`, `createAndStartSession`)
  - `src/app/app.ts` (`replayMatch`, `syncComponentFieldsFromConfiguration`)
- **Verification Suites:**
  - `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-009`)
  - `src/tests/regression/persistence/session-lifecycle.regression.spec.ts`
  - `audit/scripts/run-phase02-browser-e2e.mjs` (`Workflow 2`)

---

## 1. Root Cause Eliminated

Previously, `App.ngOnInit()` hydrated `engine.players` from storage without updating Setup configuration state, and `App.replayMatch()` blindly called `this.startGame()`, which reconstructed 4 default human players (`Red`, `Green`, `Yellow`, `Blue`) from stale component defaults — destroying customized 2-player / 3-player counts, custom names, color seats, bot assignments, custom probabilities, and rule settings.

---

## 2. Phase 02 Replay Architecture

`GameSessionFacade.replaySession()` reconstructs the new session exclusively from a deep-cloned `MatchConfiguration` (`store.configuration() ?? store.completedSnapshot()?.configuration`):

1. **Preserved Configuration Attributes (`12 / 12`):**
   - Player count (`2`, `3`, or `4`)
   - Player IDs (`1..N`)
   - Trimmed player names (`1..40` chars)
   - Selected player colors and board quadrant orientation (`players[0].color` anchor)
   - Human vs. computer control (`PlayerType`)
   - Computer AI difficulty (`easy`, `medium`, `hard`)
   - Game mode (`classic` vs `advantage`)
   - Advantage preset (`mild`, `strong`, `custom`)
   - Custom six percentages (`blueGreenSixPercent`, `redYellowSixPercent`)
   - Consecutive-sixes limit (`3` vs `0` no-limit)
   - Extra turn on capture (`extraTurnOnCapture`)
2. **Reset Gameplay State (`12 / 12`):**
   - All player `tokens` reset to `[-1, -1, -1, -1]`
   - `currentPlayerIndex` reset to `0` (starting seat)
   - `finished` and `captured` counters reset to `0`
   - `ranking` cleared (`[]`)
   - `dice` cleared (`null`) and `consecutiveSixes` reset to `0`
   - `engine.resetHistory()` and `diceService.resetHistory()` executed (`[]`)
   - Aggregate `engine.stats` reset to zero
   - `diceDisplayByPlayer` and `DiceAnimationService` faces reset
   - `VisualEffectsService`, `AnimationCoordinatorService`, and `TurnManagerService` bot timers cancelled and incremented to a new `turnSequence` / `epoch`
   - Brand-new `sessionId` (`sess-...`) assigned at `revision = 1`
3. **Isolation from Global Preferences:** Changing global user defaults in `PreferencesService` after match completion never mutates the completed match's `MatchConfiguration`, so `Play Again` faithfully replays the match that just finished.
