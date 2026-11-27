# 04 — Continue Game & Deterministic Session Restoration (`P02.3` / `REC-004`)

- **Defect Closed:** `REC-004` (*High — Saved matches cannot be resumed from Home without reloading*)
- **Implemented Modules:**
  - `src/app/core/services/game-persistence.service.ts` (`inspectStoredSnapshot`, `buildResumableSummary`, `loadValidatedSession`)
  - `src/app/core/state/game-session.store.ts` (`hasResumableMatch`, `resumableSummary`, `hasCompletedMatch`)
  - `src/app/core/state/game-session.facade.ts` (`pauseSession`, `restoreSessionFromStorage`, `hydrateValidatedSnapshot`)
  - `src/app/app.ts` & `src/app/app.html`
- **Verification Suites:**
  - `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-004`)
  - `src/tests/regression/persistence/session-lifecycle.regression.spec.ts`
  - `audit/scripts/run-phase02-browser-e2e.mjs` (`Workflow 1`, `Workflow 3`, `Workflow 4`)

---

## 1. Home Screen Session Controls & Real Match Summary (`P02.3 §1-2`)

- `hasResumableMatch()` is a computed signal backed by `GamePersistenceService.inspectStoredSnapshot()`, which requires:
  1. Successful storage read (`persistent` or `memory-only`),
  2. Valid JSON syntax,
  3. Supported schema version (`version: 1` or `version: 2`),
  4. Successful deterministic migration (for V1 saves) and full `validatePersistedGameV2` cross-field invariant validation, and
  5. An active, non-terminal gameplay phase (`WAITING_FOR_ROLL` or `SELECTING_TOKEN`).
- Terminal `GAME_OVER` snapshots are **not** classified as active resumable matches (`hasResumableMatch() === false`); instead, they populate `hasCompletedMatch() === true` and surface a dedicated **Replay Last Match** action on Home.
- When `resumableSummary()` is non-null, Home renders a prominent **Continue Game** primary CTA alongside actual match metadata (`{{ playerCount }} Players · {{ modeLabel }} · Current turn: {{ currentPlayerName }}`), plus an explicit `(Session memory only)` tag if `!summary.durable`, followed by **New Game**, **Play With Friends**, **Play vs Computer**, **How to Play**, and **Game Settings**.

---

## 2. Save & Exit Workflow (`App.backHome()` — `P02.3 §3`)

When exiting an active match (`screen === 'game'`):
1. `cancelAllAnimations()` increments `turnSequence`, cancels pending bot timers (`turnManager.cancelBotSchedule()`), invalidates active animation epochs (`coordinator.cancelAll()`), and releases the dice lock.
2. `sessionFacade.pauseSession(...)` normalizes any transient phase to a stable logical checkpoint, validates the V2 snapshot, writes via `GamePersistenceService.saveValidatedSession()`, transitions store lifecycle to `'PAUSED'`, and refreshes `resumableSummary`.
3. `App` sets an honest status announcement (`'Game saved.'` only when `durable === true`, otherwise `STORAGE_UNAVAILABLE_WARNING` or multi-tab conflict notice) and navigates to `screen = 'home'`.

---

## 3. Atomic Resume Workflow (`App.resumeSavedMatch()` — `P02.3 §4-5`)

When **Continue Game** is clicked (or on cold startup restoration):
1. Cancels any transient animations and invalidates stale callbacks.
2. Loads, migrates (if V1), and validates all V2 cross-field invariants before touching `GameEngineService`.
3. Atomically hydrates `engine.players`, `currentPlayerIndex`, `phase`, `dice`, `consecutiveSixes`, `ranking`, bounded `history`, `stats`, and `diceService` configuration.
4. Restores `diceDisplayByPlayer` and visual 3D dice faces (`diceAnimation.setInitialFaces(...)`).
5. If an interrupted `pendingRoll` checkpoint is present, settles the visual die to `pendingRoll.dice` and resolves that **exact** roll deterministically (zero reroll exploitation).
6. Otherwise, synchronizes `coordinator` (`restoreWaitingForTokenSelection()` for `SELECTING_TOKEN`, `cancelAll()` for `WAITING_FOR_ROLL`), updates `turnManager.syncActivePlayer(...)`, schedules a bot action **once** if and only if the active player is a computer, and enters `screen = 'game'`.

---

## 4. Saved-Match Replacement Confirmation (`P02.3 §6`)

- Navigating from Home to Setup (`setup(...)`) or pressing `←` Back from Setup (`backHome()`) **never** clears or overwrites `ludo-arena-save`.
- Clicking `Start Game` on Setup invokes `requestStartGame()`: when `hasResumableMatch()` or `unsupportedSaveVersion() !== null`, a modal dialog (`Replace saved match?`) prompts **Replace & Start** (`confirmReplaceAndStartGame()`) vs **Keep Saved Match** (`cancelReplaceSaveConfirm()`).
