# 18 — Audit Reconciliation Register

- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Audit Branch:** `audit/phase-00-baseline`
- **Machine-Readable Counterpart:** `audit/defect-register.json`

## Summary Statistics

| Metric | Count |
|---|---:|
| Mandatory Previous Findings Reconciled (`REC-001`..`REC-010`) | `10` (`10 CONFIRMED`) |
| Suspected Edge Cases Investigated (`REC-011`..`REC-025`) | `15` (`12 CONFIRMED`, `3 PARTIALLY_CONFIRMED`) |
| Newly Identified Phase 00 Findings (`REC-026`..`REC-032`) | `7` (`6 CONFIRMED`, `1 DESIGN_DECISION_REQUIRED`) |
| **Total Register Entries** | **`32`** |
| **By Severity:** Critical / High / Medium / Low | **`4` Critical / `9` High / `14` Medium / `5` Low** |

---

## Complete Reconciled Defect & Investigation Register (`REC-001` – `REC-032`)

### `REC-001` — Human intervention during computer turns
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.ts:335-344`, `src/app/features/game/ludo-board.component.ts:104,136,490-500`
- **Expected:** Human clicks cannot select or move a computer player's token.
- **Actual:** `App.selectToken(token)` has no `fromComputer` flag or `currentPlayer.type === 'human'` check, and `LudoBoardComponent.selectableTokens` / `isCurrentToken` leave board cells and yard buttons enabled (`can-select`) during the 420ms bot delay, cancelling the bot timer and moving whichever token the human clicked.
- **Reproduction & Test:** `src/tests/regression/bot-authorization/bot-authorization.regression.spec.ts` (`REC-001a`, `REC-001b` — reproduced in `audit/evidence/tests/baseline-b-tests.txt`).
- **Recommended Correction:** Add `fromComputer = false` parameter to `App.selectToken(token, fromComputer)` rejecting `!fromComputer && currentPlayer.type !== 'human'`, and guard `selectableTokens` / `isCurrentToken` with `currentPlayer.type === 'human'`.

### `REC-002` — Invalid authoritative dice handling
- **Severity:** Critical | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/engine/game-engine.ts:105-143, 176-179`
- **Expected:** `legalMoves`, `move`, and `rollNoMove` reject non-integer or out-of-range dice (`<1` or `>6`) and reject moves whose `dice` differs from `engine.dice`.
- **Actual:** `legalMoves(0)`, `legalMoves(-1)`, `legalMoves(57)`, and `legalMoves(2.5)` return movable tokens (`2.5` mutates `player.tokens` before throwing `TypeError` on `COMMON_PATH[12.5]`), and `move(0, 6)` succeeds even when `engine.dice === 2`.
- **Reproduction & Test:** `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` (`REC-002a`, `REC-002b`).
- **Recommended Correction:** Validate `Number.isInteger(dice) && dice >= 1 && dice <= 6` in `legalMoves`, `getStepPositions`, `rollNoMove`, and `move`, and enforce `this.dice !== null && dice === this.dice` inside `move()`.

### `REC-003` — Animation failure freezes gameplay
- **Severity:** Critical | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.ts:259, 268-281, 358-416`
- **Expected:** Dice, token-hop, or capture animation failures either safely apply the authoritative move or restore a playable `WAITING_FOR_ROLL`/`SELECTING_TOKEN` state.
- **Actual:** (1) `rollDice()` catch block leaves `engine.phase = 'ROLLING'` forever; (2) `selectToken()` awaits `animateTokenHops` and `animateCaptures` with no `try/catch/finally`, leaving `animatingMove = true` and `engine.phase = 'MOVING'`/`'RESOLVING_TURN'` while disabling Exit/Restart buttons.
- **Reproduction & Test:** `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts` (`REC-003a`, `REC-003b`).
- **Recommended Correction:** In `rollDice()` catch, either resolve the already-generated `result` immediately or reset `engine.phase = 'WAITING_FOR_ROLL'` and `engine.dice = null`; wrap `animateTokenHops` and `animateCaptures` in `try/catch` that still commits the authoritative move + `resolveTurn` (with `animatingMove = false` in `finally`) whenever `epoch` remains valid.

### `REC-004` — Missing Continue Game flow on Home screen
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/app.html:18-22`, `src/app/app.ts:510-515`
- **Expected:** After `Save and exit` (`backHome()`), the Home screen displays a `Continue Game` action to resume without reloading the browser.
- **Actual:** `backHome()` saves to `localStorage` and switches to `screen = 'home'`, which only renders `Play Offline`, `Play With Friends`, and `Play vs Computer` (all of which enter `setup` and overwrite the save on `Start Game`). Confirmed in live browser audit (`17-home-after-save-exit-1366x768.png`).
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-004`).
- **Recommended Correction:** Track `hasSavedGame` signal and add a primary `Continue Saved Match` button on `app.html` Home screen invoking `resumeSavedGame()`.

### `REC-005` — Finished player receives bonus turn and delays `GAME_OVER`
- **Severity:** Critical | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/engine/game-engine.ts:141, 145-160`
- **Expected:** When a player's 4th token reaches `57` (even on a `6`), that player is ranked, receives no further turns, and `GAME_OVER` triggers immediately if `ranking.length >= players.length - 1`.
- **Actual:** `resolveTurn()` checks `if (extra)` (`dice === 6`) before checking `player.finished === 4` or `ranking.length >= players.length - 1`. Occurred **`10,761` times** across `70,000` simulated matches (`audit/evidence/simulations/match-simulations-70k.json`).
- **Reproduction & Test:** `src/tests/regression/player-ranking/player-ranking.regression.spec.ts` (`REC-005a`, `REC-005b`).
- **Recommended Correction:** At the top of `resolveTurn()`, if `this.currentPlayer.finished === 4` or `this.ranking.length >= this.players.length - 1`, reset `this.consecutiveSixes = 0` and delegate directly to `this.nextTurn()`.

### `REC-006` — Invalid custom dice configuration diverges from active config
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.ts:186-194`, `src/app/app.html:71-76`
- **Expected:** Out-of-range, empty, or `NaN` custom six-chance inputs are rejected/clamped with UI feedback, never diverging from `diceService.config`.
- **Actual:** `applyDicePreset()` silently returns on `<= 0` or `>= 1` while `app.html:76` displays the invalid number (`120%`, `0%`, `null%`) and `diceService.config` retains the stale prior preset; `NaN` bypasses the guard and throws `RangeError`.
- **Reproduction & Test:** `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` (`REC-006`).
- **Recommended Correction:** Validate `Number.isFinite`, clamp or block `Start Game` with inline validation errors when outside `[1, 99]`, and display active normalized probabilities directly from `diceService.config`.

### `REC-007` — Invalid saved-state cross-field invariants cause infinite loop or deadlock
- **Severity:** Critical | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02 (engine loop guard in Phase 01)
- **Affected Files:** `src/app/app.ts:613-681`, `src/app/core/engine/game-engine.ts:169-171`
- **Expected:** Corrupted saved snapshots violating game invariants are rejected safely without deadlocks or infinite loops.
- **Actual:** While `isValidSave` checks player count/IDs/colors/bounds, it accepts: (a) `player.finished` mismatching `tokens.filter(t => t === 57).length` (all players `finished: 4` causes an **infinite synchronous `while` loop** in `engine.nextTurn()`); (b) `SELECTING_TOKEN` with `legalMoves(dice).length === 0` (**permanent deadlock**); (c) duplicate IDs in `ranking`; (d) active player already `finished === 4`; (e) `GAME_OVER` with empty `ranking`.
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-007a`, `REC-007b`, `REC-007c`).
- **Recommended Correction:** Enforce all cross-field invariants in a dedicated `GameSaveSchemaValidator` and bound the `do ... while` loop in `GameEngine.nextTurn()` to at most `this.players.length` iterations.

### `REC-008` — Hard AI rewards impossible captures on protected safe squares
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 03 (quick guard in Phase 01)
- **Affected Files:** `src/app/core/services/bot-player.service.ts:19-30`
- **Expected:** Hard AI awards capture bonuses only for actual legal captures on unprotected squares.
- **Actual:** Omits `!SAFE_SQUARES.has(`${destination[0]},${destination[1]}`)`, awarding `+60` for landing harmlessly on opponents on safe squares (`5,154` false choices in `10,000` simulated matches).
- **Reproduction & Test:** `src/tests/regression/bot-authorization/bot-authorization.regression.spec.ts` (`REC-008`).
- **Recommended Correction:** Use `const captures = engine.previewCaptures(tokenIndex, dice).length; score += captures * 60;`.

### `REC-009` — Replay loses restored match configuration
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/app.ts:98-115, 214-225, 504-508`
- **Expected:** Clicking `Play Again` after restoring a saved match preserves player count, names, colors, and human/computer types.
- **Actual:** `ngOnInit` restores `engine.players` without updating `playerCount`, `selectedColors`, `playerNames`, or `types`; `replayMatch() -> startGame()` resets the match to 4-player all-human defaults.
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-009`).
- **Recommended Correction:** Sync `playerCount`, `selectedColors`, `playerNames`, and `types` from `state.players` during `ngOnInit` restore (or replay directly from `engine.players` template).

### `REC-010` — Unbounded history growth in memory and `localStorage`
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/core/services/dice.service.ts:15,64`, `src/app/core/engine/game-engine.ts:18,139`, `src/app/app.ts:474,653`
- **Expected:** Diagnostic roll/turn histories are bounded and reset across matches.
- **Actual:** `DiceProbabilityService.history` is never cleared across matches (`25,000` entries after 500 cycles), and `GameEngine.history` is uncapped and re-serialized to `localStorage` twice per turn (`1.54 MiB` / `62.1 ms` max round-trip at `25k` entries).
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-010`).
- **Recommended Correction:** Add `diceService.resetHistory()` on `startGame()`, cap `DiceProbabilityService.history` and `GameEngine.history` (ring buffer of last `200–500` entries), and reject oversized histories in `isValidSave`.

### `REC-011` — Capture animation cancellation allows stale turn completion and save resurrection
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.ts:398-446`, `src/app/core/services/token-animation.service.ts:130-143`
- **Expected:** Cancelling animations during `animateCaptures` aborts the stale `selectToken` continuation.
- **Actual:** `tokenAnimation.cancel()` resolves `animateCaptures`, and `app.ts:414-446` ignores `completeTurn(epoch) === false`, calling `resolveTurn()`, `save()` (resurrecting deleted save data!), and `scheduleComputerTurn()`.
- **Reproduction & Test:** `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts` (`REC-011`).
- **Recommended Correction:** Guard post-`animateCaptures` logic with `if (!this.coordinator.completeTurn(epoch)) return;` before mutating turn state, saving, or scheduling bots.

### `REC-012` — Classic (`advantage: false`) affected by `strategicBonus` if `smartBoost > 0`
- **Severity:** Low | **Status:** `PARTIALLY_CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/services/dice.service.ts:38-50`
- **Expected:** Whenever `config.advantage === false`, `roll()` ignores `strategicBonus` and `smartBoost`.
- **Actual:** Fair in UI (`setPreset('fair')` sets `smartBoost = 0` and `App` never passes `strategicBonus`), but `roll()` does not check `if (this.config.advantage && strategicBonus?.length)`, skewing Blue/Green sixes to `25.5%` if `advantage: false` is combined with `smartBoost = 0.12`.
- **Reproduction & Test:** `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` (`REC-012`).
- **Recommended Correction:** Gate strategic adjustments with `if (this.config.advantage && this.config.smartBoost > 0 && strategicBonus?.length)`.

### `REC-013` — Dormant `smartBoost` configuration
- **Severity:** Low | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/services/dice.service.ts:10-12,39-50`, `src/app/app.ts:263`
- **Expected:** Configured dice fields are either actively wired and disclosed or removed.
- **Actual:** `mild` (`0.08`) and `strong` (`0.12`) set `smartBoost`, but `strategicBonus` is never passed anywhere in the codebase.
- **Reproduction & Test:** `src/tests/regression/dice-validation/dice-validation.regression.spec.ts` (`REC-013`).
- **Recommended Correction:** Remove or deprecate `smartBoost` so disclosed face probabilities remain the sole asymmetric mechanism (per Rule 14).

### `REC-014` — Home-screen settings & Setup Back button overwrite/corrupt saved match
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/app.html:32,176,182`, `src/app/app.ts:469-495, 510-515`
- **Expected:** User preferences (`difficulty`, `maxConsecutiveSixes`) persist independently, and `save()` only writes `ludo-arena-save` during an active match.
- **Actual:** Changing settings on Home or clicking `←` on Setup invokes `save()`, either writing an invalid `players: []` save (losing settings on reload) or resurrecting an aborted match still in `engine.players`.
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-014`).
- **Recommended Correction:** Store user preferences under dedicated `ludo-arena-prefs` key; guard `save()` to active sessions; make Setup `←` navigate to `'home'` without calling `save()`.

### `REC-015` — Disagreement between UI rules, announcements, and engine bonus-turn / three-sixes behavior
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.html:160-166`, `src/app/app.ts:298-307, 424-430`, `src/app/core/engine/game-engine.ts:145-153`
- **Expected:** Engine logic, status announcements, and How-to-Play rules agree on bonus turns and three consecutive sixes.
- **Actual:** `GameEngine.resolveTurn` ignores `_reachedHome` while `App` includes a `"Token reached home! Roll again"` branch; `App.resolveRoll` forfeits the 3rd six pre-move while `GameEngine` forfeits post-move; `app.html` Rules list omits the three-sixes rule.
- **Reproduction & Test:** `src/tests/regression/turn-management/turn-management.regression.spec.ts` (`REC-015`).
- **Recommended Correction:** Align engine and controller pre-move three-sixes handling, explicitly decide & document whether home-finish grants a bonus roll, and add the consecutive-sixes rule to `app.html`.

### `REC-016` — Custom probability restoration accepts non-numeric types
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/app.ts:673-674`
- **Expected:** `customBlueSix` and `customRedSix` in saved games must be finite numbers in `(0, 100)`.
- **Actual:** Missing `typeof === 'number' && Number.isFinite(...)` allows booleans (`true`) and numeric strings (`"25"`) via JS relational coercion.
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-016`).
- **Recommended Correction:** Add `typeof state.customBlueSix === 'number' && Number.isFinite(state.customBlueSix)` checks in `isValidSave`.

### `REC-017` — Safe-square protection undisclosed on colored start squares
- **Severity:** Low | **Status:** `PARTIALLY_CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `src/app/core/engine/game-engine.ts:12`, `src/app/features/game/ludo-board.component.ts:415-422,508-517`, `src/app/app.html:163`
- **Expected:** Logical and visual safe-square representations match and are disclosed to players.
- **Actual:** Coordinate rotations match across all 4 orientations (`board-geometry-verification.json`), **but** `SAFE_SQUARES` protects 8 squares (4 stars + 4 colored start squares) while UI stars, ARIA labels, pulses, and Rules text only indicate the 4 star squares.
- **Recommended Correction:** Add subtle shield/star markers + ARIA safe labels on the 4 start squares and update Rules text to `"Colored start squares and star squares are safe."`

### `REC-018` — Unhandled `localStorage` `SecurityError` prevents initialization
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 02
- **Affected Files:** `src/app/app.ts:83-84, 499, 506, 554, 561`, `src/app/core/services/game-persistence.service.ts:7-23`
- **Expected:** Restricted/unavailable `localStorage` degrades gracefully to in-memory play without crashing `App.ngOnInit`.
- **Actual:** `localStorage.getItem('ludo-arena-theme')` on line 83 executes outside `try/catch`, throwing uncaught `SecurityError` and aborting root bootstrap.
- **Reproduction & Test:** `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-018`).
- **Recommended Correction:** Encapsulate all storage access inside `GamePersistenceService` with safe `try/catch` and an in-memory `Map` fallback.

### `REC-019` — Modal dialogs lack keyboard focus entry, focus trapping, `Escape` close, and focus restoration
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `src/app/app.html:154-189`, `src/app/features/game/winner-celebration.component.ts:8-35`
- **Expected:** Dialogs move focus inside on open, trap `Tab` navigation, close on `Escape` (Rules/Settings), and restore focus on close.
- **Actual:** Verified in Chrome `158.0` (`browser-accessibility-and-responsive.json`): `initialFocusMovedInsideModal = false`, `rulesModalClosesOnEscape = false`, `focusTrappedInsideModal = false`.
- **Recommended Correction:** Adopt native `<dialog>` (`showModal()`) or a dedicated Angular CDK/custom focus-trap + `Escape` directive.

### `REC-020` — `setTimeout` animation loops cause frame jitter, background-tab multi-hop delays, and minor `finishingTokens` timer leak
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 04
- **Affected Files:** `src/app/core/services/dice-animation.service.ts:276`, `src/app/core/services/token-animation.service.ts:360,401,525,587,605-611`
- **Expected:** Animations align to `requestAnimationFrame` vsync in foreground and fast-forward or pause cleanly when backgrounded.
- **Actual:** `setTimeout` loops yielded `42.6 FPS` effective pacing in browser audit, stretch 6-hop moves to `7+ s` when background-throttled (`1 Hz`), and leave `triggerFinishPop`'s `650ms` timer untracked on `cancel()`.
- **Recommended Correction:** Use `requestAnimationFrame` in foreground with a `document.visibilityState === 'hidden'` immediate-completion fallback and track all timers in `cancel()`.

### `REC-021` — Landscape (`844×390`, `1024×768`, `1366×768`) board shrinkage, dice-pod collision, and vertical overflow
- **Severity:** High | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `src/app/features/game/ludo-board.component.css:19,35,276-288`, `src/app/features/game/player-panel.component.css:86-87`
- **Expected:** All 10 viewports display the board and controls without overlap or off-screen clipping.
- **Actual:** Verified in Chrome `158.0` (`11-vp-844x390-game-landscape.png`, `13-vp-1024x768-game.png`, `14-vp-1366x768-game.png`): at `844×390`, board shrinks to `240×240px` (`16px` cells), top dice pods collide (`276px > 240px`), quadrant names overlap tokens, and page overflows vertically by `88px`; at `1024×768` and `1366×768`, page overflows vertically by `44px`, clipping `.game-footer`.
- **Recommended Correction:** Use a 3-column horizontal grid in landscape (`left pods | square board | right pods`) and change portrait vertical budget from `calc(100svh - 235px)` to `calc(100svh - 285px)` with responsive pod scaling.

### `REC-022` — Bot timer lacks session-epoch binding and can be re-armed via `REC-011`
- **Severity:** Medium | **Status:** `PARTIALLY_CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/services/turn-manager.service.ts:26-40`, `src/app/app.ts:446, 449-467`
- **Expected:** Scheduled bot callbacks execute only for the exact match/session epoch that scheduled them.
- **Actual:** `cancelAllAnimations()` cancels active timers on normal restart, but `scheduleBotAction` has no epoch check and is re-triggered by stale `selectToken` continuations (`REC-011`).
- **Recommended Correction:** Bind `scheduleBotAction(epoch, ...)` to `AnimationCoordinatorService.sessionEpoch`.

### `REC-023` — `GameEngine.start()` and `App.startGame()` allow invalid player configurations
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/engine/game-engine.ts:25-33`, `src/app/app.ts:214-226`, `src/app/app.html:85`
- **Expected:** Engine enforces `2..4` players, unique IDs, unique colors, and trimmed non-empty bounded player names.
- **Actual:** `engine.start([])`, `engine.start([p1])`, and duplicate IDs/colors are accepted without error; UI allows empty or arbitrarily long player names.
- **Reproduction & Test:** `src/tests/regression/player-ranking/player-ranking.regression.spec.ts` (`REC-023`).
- **Recommended Correction:** Validate player invariants in `GameEngine.start()` and sanitize/fallback empty names (`maxlength="20"`) in `App.startGame()`.

### `REC-024` — Mid-match consecutive-sixes rule changes break turn forfeiture and invalidate saves
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/app.ts:298, 671-672`, `src/app/app.html:117, 176`
- **Expected:** Toggling the three-sixes rule works consistently and never invalidates saved games.
- **Actual:** `app.ts:298` uses `=== maxConsecutiveSixes - 1` instead of `>=`, failing when toggled `0 -> 3` after 3 sixes; `isValidSave` rejects `consecutiveSixes > 6` even when `maxConsecutiveSixes === 0`, wiping valid saves; Settings button stays enabled mid-roll.
- **Reproduction & Test:** `src/tests/regression/turn-management/turn-management.regression.spec.ts` (`REC-024a`, `REC-024b`).
- **Recommended Correction:** Change `===` to `>=` at `app.ts:298`, relax `isValidSave` upper bound when `maxConsecutiveSixes === 0`, and lock rule-mutating settings during active rolls/moves.

### `REC-025` — PWA manifest uses SVG-only icon without raster PNGs or maskable icon
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `public/manifest.webmanifest:9-11`, `src/index.html:11`
- **Expected:** Manifest provides `192×192`, `512×512`, and `maskable` PNG icons plus `180×180` PNG `apple-touch-icon`.
- **Actual:** Only `icons/ludo-arena.svg` (`purpose: "any"`) is provided.
- **Recommended Correction:** Generate `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, and `apple-touch-icon-180.png` from `ludo-arena.svg`.

### `REC-026` *(New)* — Unmemoized `O(225 × 3 × 16)` template evaluations in `LudoBoardComponent` per animation tick
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 04
- **Affected Files:** `src/app/features/game/ludo-board.component.ts:98-117, 180, 446-468, 490-517`
- **Expected:** Static board cells do not recompute O(N) token scans 3× per cell on every animation frame.
- **Actual:** `tokensAt`, `selectableTokens`, and `cellLabel` perform `7,344` coordinate/rotation evaluations per dirty check triggered by `activeHopMotion()`.
- **Recommended Correction:** Precompute a `computed()` cell-token dictionary keyed on `revision()` and isolate `<app-hopping-token>` into its own child component.

### `REC-027` *(New)* — WCAG 2.2 AA light-mode text contrast (`4.27:1`) and small mobile/landscape target sizes (`<24px`)
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `src/app/app.css:2,11,20`, `src/app/features/game/ludo-board.component.css:35,281`
- **Expected:** Normal text achieves `>= 4.5:1` contrast and interactive targets achieve `>= 24×24 CSS px` (`44px` recommended).
- **Actual:** `.subtitle` measures `4.27:1` (`#64748b` on `#edf3fc`); board cells are `21.33px` on `320×568` and `16.00px` (`yard-slot-btn` `23.4px`) on `844×390`.
- **Recommended Correction:** Update light `--muted` to `#475569` (`6.8:1`) and apply the `REC-021` responsive board sizing fix + `.move-choices` fallback for small screens.

### `REC-028` *(New)* — Production `index.html` inline `onload` breaks strict CSP & 16 moderate CLI devDependency advisories
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 08
- **Affected Files:** `angular.json:33-48`, `dist/ludo-arena/browser/index.html:13`, `package-lock.json`
- **Expected:** Production bundle deploys cleanly under strict CSP without `'unsafe-inline'` script attributes.
- **Actual:** Angular critical CSS inliner emits `onload="this.media='all'"` and inline `<style>`; `npm audit` reports 16 moderate advisories in `@angular/cli` transitive `glob`/`minimatch`.
- **Recommended Correction:** Configure `security.autoCsp` or `optimization.styles.inlineCritical: false` in `angular.json` and track `@angular/cli` patch updates.

### `REC-029` *(New)* — Missing captured/finished counters in player pods (`README` mismatch) and dead legacy code
- **Severity:** Low | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 05
- **Affected Files:** `README.md:37`, `src/app/features/game/player-panel.component.ts:12-67`, `src/app/app.ts:76,532-542`, `package.json:31,33,35`
- **Expected:** UI displays `player.captured` and `player.finished` as documented, with dead code removed.
- **Actual:** Neither counter is rendered in `PlayerPanelComponent`; `App.diceDots`, `App.movingToken`, `@angular/router`, and Tailwind utility layer are unused.
- **Recommended Correction:** Add compact captured (`⚔`) and home (`★`) badges to `PlayerPanelComponent` and prune dead code/unused dependencies.

### `REC-030` *(New)* — Token steps one cell past home-entry arrow (`pos 50 -> 51 -> 52`) before entering home lane
- **Severity:** Low | **Status:** `DESIGN_DECISION_REQUIRED` | **Assigned Phase:** Phase 01
- **Affected Files:** `src/app/core/engine/game-engine.ts:3-9, 37-51`, `src/app/features/game/ludo-board.component.ts:424-430`
- **Expected:** Confirm whether common-path traversal before home entry should be 51 squares (entering `[7,1]` directly from arrow square `[7,0]`) or 52 squares (`[7,0] -> [6,0] -> [7,1]`).
- **Actual:** Traversal uses all 52 `COMMON_PATH` cells (`0..51`), stepping from arrow cell `[7,0]` to `[6,0]` before diagonally entering `[7,1]` (`board-geometry-verification.json`).
- **Recommended Correction:** Product/Engine sign-off in Phase 01: if standard Ludo visual pathing is desired, enter home lane after index `50` (`[7,0] -> [7,1]`, 56-step total finish) and update tests/saves accordingly; otherwise relocate visual entry arrows.

### `REC-031` *(New)* — Missing CI workflow, governance files (`LICENSE`, `CHANGELOG`, `SECURITY`), and PowerShell `npm test` script gap
- **Severity:** Medium | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 09
- **Affected Files:** `package.json:4-10`, `README.md:18`, `.github/workflows/ci.yml`
- **Expected:** Automated CI verification, standard release governance files, and cross-shell npm scripts.
- **Actual:** Absent at `efbc038` (baseline `.github/workflows/ci.yml` authored in Phase 00; `package.json` still `0.0.0` without `test:ci`, `LICENSE`, `CHANGELOG.md`, `SECURITY.md`).
- **Recommended Correction:** Finalize CI gates once Phase 01 fixes land, add `test:ci` / `typecheck` scripts, and publish governance documents.

### `REC-032` *(New)* — Absent native Android / Capacitor project and mobile OS lifecycle integrations
- **Severity:** High *(Android gate only)* | **Status:** `CONFIRMED` | **Assigned Phase:** Phase 06
- **Affected Files:** Repository root (`capacitor.config.ts`, `android/` absent), `src/app/app.config.ts`, `src/app/core/services/game-audio.service.ts`
- **Expected:** Capacitor Android project (`com.smvmsoftware.ludoarena`), hardware back button, safe-area insets, lifecycle audio/timer pause, native preferences, and signing config.
- **Actual:** 0% native Android scaffolding exists in repository.
- **Recommended Correction:** Execute Phase 06 Capacitor integration after Phases 01–05 stabilize the web core.
