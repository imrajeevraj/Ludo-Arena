# 10 — Application Lifecycle, Checkpointing & Concurrency Audit (`P02.8`)

- **Work Package:** `P02.8 — Lifecycle, Concurrency and Multi-Tab Safety`
- **Implemented Modules:**
  - `src/app/core/state/game-session.facade.ts`
  - `src/app/core/services/game-persistence.service.ts`
  - `src/app/app.ts` (`rollDice`, `resolveRoll`, `selectToken`, `registerLifecycleListeners`)
- **Verification Suites:**
  - `src/tests/regression/persistence/checkpoint-recovery.regression.spec.ts`
  - `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts`

---

## 1. Dual-Layer Concurrency Protection (`Runtime Epoch` + `Persisted Session Revision`)

Phase 02 integrates persisted session identity alongside Phase 01's in-memory animation concurrency guards:

| Guard Layer | Identifiers | Purpose |
|---|---|---|
| **Runtime Turn & Animation Layer (Phase 01)** | `sessionEpoch` (`AnimationCoordinatorService`), `turnId` (`App.turnSequence`), `expectedPlayerId`, `expectedPhase` (`BotScheduleContext`) | Prevents cancelled/failed `animateRoll`, `animateTokenHops`, `animateCaptures`, or bot `setTimeout` callbacks from mutating engine state or invoking `save()` |
| **Session Persistence Layer (Phase 02)** | `sessionId`, monotonic `revision`, `lastWriterTabId`, `SessionLifecycle` | Prevents uninitialized saves (`NONE`/`CONFIGURING`), discarded-session resurrection (`DISCARDED`), and cross-tab stale overwrites |

---

## 2. Deterministic Checkpoint Strategy & Anti-Reroll Exploitation (`P02.8 §3`)

Checkpoints are written strictly at deterministic logical boundaries:
1. **Match Initialization (`createAndStartSession` / `replaySession`):** Persists `revision = 1` in `WAITING_FOR_ROLL`.
2. **Authoritative Dice Generation (`rollDice` -> `recordPendingRoll`):**
   - **Vulnerability Investigated:** If a player clicked Roll, saw an unfavorable die face during the 3D tumble animation, and reloaded the page before `animateRoll()` settled, naive persistence would re-enter `WAITING_FOR_ROLL` and allow unlimited reroll exploitation.
   - **Remediation:** Immediately after `result = diceService.roll(activePlayer.color)`, `recordPendingRoll({ playerId, dice: result })` persists a V2 checkpoint with `phase: 'WAITING_FOR_ROLL'` and `pendingRoll: { playerId, dice: result }`. On any reload or resume, `enterHydratedSession()` settles the visual die to `pendingRoll.dice` and executes `resolveRoll(pendingRoll.dice)` **without** calling `diceService.roll()`.
3. **Stable Token Selection (`resolveRoll` -> `SELECTING_TOKEN`):** Clears `pendingRoll` and persists `phase: 'SELECTING_TOKEN'` with authoritative `dice`. If closed mid-hop (`MOVING`), reloading restores this exact `SELECTING_TOKEN` state with the same `dice` value.
4. **Completed Move & Turn Resolution (`selectToken` / `evaluateRoll`):** Persists post-move `WAITING_FOR_ROLL` or `GAME_OVER` state with updated tokens, captures, rankings, bounded history, and `stats`.
5. **Explicit Save & Exit (`backHome` -> `pauseSession`):** Flushes checkpoint and transitions lifecycle to `PAUSED`.

---

## 3. Browser Page Lifecycle Integration (`P02.8 §4`)

`App.registerLifecycleListeners()` registers bounded listeners cleaned up in `ngOnDestroy()`:
- **`visibilitychange` (`hidden`) & `pagehide`:**
  - Cancels pending `TurnManagerService` bot timers so computer turns do not fire unobserved in hidden tabs.
  - Flushes an incremental safe checkpoint when in a stable non-animating state (while never relying solely on `beforeunload`/`pagehide` because incremental checkpoints are already written on every roll and move).
- **`visibilitychange` (`visible`) & `pageshow`:**
  - Invokes `sessionFacade.handleExternalStorageCheck()` to detect external multi-tab updates or discards.
  - Restores visual dice faces (`diceAnimation.setInitialFaces`), re-synchronizes `turnManager.syncActivePlayer`, and schedules computer action **once** (`TurnManagerService.scheduleBotAction` cancels any prior timer before arming, guaranteeing zero duplicate bot rolls or moves).
