# 09 — Animation Lifecycle and Concurrency Audit

- **Verification ID:** `VER-ANM-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:**
  - `src/app/core/services/animation-coordinator.service.ts` (`lines 1–110`)
  - `src/app/core/services/dice-animation.service.ts` (`lines 1–311`)
  - `src/app/core/services/token-animation.service.ts` (`lines 1–617`)
  - `src/app/core/services/visual-effects.service.ts` (`lines 1–81`)
  - `src/app/core/services/game-audio.service.ts` (`lines 1–121`)
  - `src/app/app.ts` (`lines 242–447, 565–578`)
  - `src/app/features/game/{dice-3d,token,capture-effects,movement-effects,ludo-board}.component.ts`
- **Evidence Files:** `audit/evidence/tests/baseline-a-tests.txt`, `audit/evidence/tests/baseline-b-tests.txt`
- **Overall Verdict:** `PARTIAL` — Normal happy-path animation sequencing, 3D die face accuracy, double-click prevention, step-by-step cell pathing, and reduced-motion mode work well, **but fault-injection recovery (`REC-003`), post-capture session-epoch validation (`REC-011`), and `setTimeout` background throttling (`REC-020`) are confirmed defects.**

---

## 1. Lifecycle State Machine Verification

Intended lifecycle in `AnimationCoordinatorService` (`animation-coordinator.service.ts:21-109`):

```text
IDLE -> ROLL_REQUESTED -> DICE_ROLLING -> DICE_SETTLED -> MOVES_AVAILABLE
     -> TOKEN_SELECTED -> TOKEN_MOVING -> MOVE_RESOLVED -> TURN_COMPLETED -> IDLE
```

| Verification Check | Result | Evidence & Code Reference |
|---|---|---|
| Single authoritative result per roll | PASS | `app.ts:263` calls `diceService.roll()` exactly once and passes `result` to `diceAnimation.animateRoll(id, result)` |
| Final 3D visual face equals logical result | PASS | `dice-animation.service.ts:15-22, 173-175, 291-306` ends on exact multiples of `360° + DICE_FACE_ROTATIONS[finalResult]`; verified for all 6 faces in `animation-engine.spec.ts:45-54` |
| Concurrent roll & double-click rejection | PASS | Triple-guarded by `App.rolling` (`app.ts:244`), `AnimationCoordinatorService.beginRollRequest()` (`line 45`), and `DiceAnimationService.rollingLock` (`line 141`); verified in `animation-engine.spec.ts:56-65, 216-243` |
| Repeated / rapid token selection guard | PASS | Guarded by `App.animatingMove`, `validTokens = []` (`app.ts:359-360`), and `coordinator.beginTokenSelection()` (`line 70`) |
| Step-by-step movement & corner fidelity | PASS | `engine.getStepCoordinates` visits every intermediate `COMMON_PATH` cell without diagonal corner cutting (`animation-engine.spec.ts:67-119`) |
| Home release, safe-star, & home-entry effects | PASS | `token-animation.service.ts:203-261` applies distinct `265ms` release arc (`0.52` cell lift), `'safe-star'` sparkle pulse + tone, `'home-entry'` pulse, and `'finish'` pop |
| Multi-token stacking & multi-capture visuals | PASS | `token.component.ts:224-254` applies deterministic 2/3/4-token offsets; `animateCaptures` (`token-animation.service.ts:345-399`) animates all captured victims simultaneously |
| Audio fault isolation | PASS | `game-audio.service.ts:30-82` wraps Web Audio synthesis in `try / catch`, preventing `AudioContext` restrictions from rejecting gameplay promises |
| Resize & orientation recalculation | PASS | `ludo-board.component.ts:323-339` uses `ResizeObserver` (disconnected cleanly in `ngOnDestroy`), and board overlays use percentage coordinates (`(col + 0.5) / 15 * 100%`) |
| `prefers-reduced-motion: reduce` | PASS | Checked dynamically in `app.ts:574-578` (`matchMedia`), bypassing multi-frame loops in `animateRoll` (`line 157`) and `animateTokenHops` (`line 184`), plus CSS `@media (prefers-reduced-motion: reduce)` (`app.css:84`) |

---

## 2. Fault Injection & Concurrency Defects Confirmed

### 2.1 `REC-003` — Animation Failure Permanently Freezes Gameplay (`CRITICAL` — `CONFIRMED`)

Three distinct unrecovered failure modes were reproduced (`src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts`):

1. **Dice Animation Rejection (`app.ts:259, 268-281`):**
   - `rollDice()` sets `this.engine.phase = 'ROLLING'` on line 259 before `await this.diceAnimation.animateRoll(...)`.
   - In the `catch` block (`lines 275-281`), `this.rolling = false` and `this.coordinator.cancelAll()` run, **but `this.engine.phase` is left as `'ROLLING'`!**
   - Because `rollDice()` requires `this.engine.phase === 'WAITING_FOR_ROLL'` (`line 246`) and `selectToken()` requires `'SELECTING_TOKEN'` (`line 336`), **the match is permanently deadlocked.**
2. **Token Hop Animation Rejection (`app.ts:358-386`):**
   - `selectToken()` sets `this.engine.phase = 'MOVING'` and `this.animatingMove = true`, then calls `await this.tokenAnimation.animateTokenHops(...)` **with no `try / catch / finally`**.
   - Any thrown error or rejected promise leaves `animatingMove = true` and `engine.phase = 'MOVING'` permanently — **and disables the topbar Exit (`←`) and Restart (`↻`) buttons** (`[disabled]="rolling || animatingMove"`, `app.html:107,115`), trapping the player on screen!
3. **Capture Animation Rejection (`app.ts:395-412`):**
   - Occurs *after* `this.engine.move(token, dice)` has already mutated token positions and set `engine.phase = 'RESOLVING_TURN'`, **before** `this.engine.resolveTurn(...)` (`line 418`). Without `try / finally`, a rejection leaves `animatingMove = true` and `engine.phase = 'RESOLVING_TURN'` without advancing or saving the turn.

### 2.2 `REC-011` — Missing Session-Epoch Check After Capture Animation (`HIGH` — `CONFIRMED`)

- In `app.ts:387`, `if (!this.coordinator.markMoveResolved(epoch))` validates the epoch after `animateTokenHops`.
- However, lines `398-412` then `await this.tokenAnimation.animateCaptures(...)` (`~450ms`).
- When `cancelAllAnimations()` is called during `animateCaptures` (via `restart()`, `backHome()`, `setup()`, or `ngOnDestroy()`), `TokenAnimationService.cancel()` (`token-animation.service.ts:138-142`) **resolves** `pendingResolve()`!
- Execution resumes at `app.ts:414-446` **with zero epoch check** (`this.coordinator.completeTurn(epoch)` at line 439 returns `false`, **and its return value is ignored**!).
- **Result:** The stale `selectToken` continuation executes `engine.resolveTurn()`, `this.save()` (**re-writing the aborted game back into `localStorage` after `restart()` just cleared it!**), and `this.scheduleComputerTurn()` on the new/reset session!

### 2.3 `REC-020` — `setTimeout` Frame Pacing & Background Tab Throttling (`MEDIUM` — `CONFIRMED`)

- Both `DiceAnimationService` (`line 276`) and `TokenAnimationService` (`lines 360, 401, 525, 587`) schedule frames via `setTimeout(step, frameIntervalMs)` (`4ms–16ms`) rather than `requestAnimationFrame`, plus an untracked `setTimeout(..., 650)` in `TokenAnimationService.triggerFinishPop` (`lines 605-611`, which is not cleared in `cancel()`).
- When a browser tab or Android WebView is backgrounded, Chromium throttles `setTimeout` to `>= 1,000ms` per tick. Because `animateTokenHops` chains `N` sequential `await runSingleHop()` calls plus `runFinalSettle()`, a 6-step move stretches to `~7+ seconds` in background tabs, and multi-bot turns stretch to `10–15 seconds` per turn without a `document.visibilitychange` fast-forward handler.
