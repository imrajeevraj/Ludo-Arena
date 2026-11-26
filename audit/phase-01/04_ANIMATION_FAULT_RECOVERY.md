# 04 — Animation Fault Recovery & Session Isolation (`P01.4`)

- **Work Package:** `P01.4`
- **Addressed Defects:** `REC-003` (Critical — `RESOLVED`), `REC-011` (High — `RESOLVED`)
- **Modified Source Files:**
  - `src/app/core/services/animation-coordinator.service.ts` (`currentEpoch`, `isEpochValid`)
  - `src/app/core/services/dice-animation.service.ts` (`settleFaceImmediately`, audio error isolation)
  - `src/app/core/services/token-animation.service.ts` (`try/catch` motion cleanup in `animateTokenHops` and `animateCaptures`)
  - `src/app/app.ts` (`rollDice`, `selectToken`, `safePlaySound`, `sessionInitiated` lifecycle guard)
  - `src/tests/regression/animation-recovery/animation-recovery.regression.spec.ts`

---

## 1. Root Cause Analysis

1. **Permanent Gameplay Freeze on Animation Failure (`REC-003`):**
   - In `App.rollDice()`, when `diceAnimation.animateRoll()` rejected, the `catch` block reset `this.rolling = false` and called `coordinator.cancelAll()`, but left `this.engine.phase === 'ROLLING'` permanently. Because `rollDice()` requires `engine.phase === 'WAITING_FOR_ROLL'`, the match was deadlocked forever.
   - In `App.selectToken()`, `await tokenAnimation.animateTokenHops(...)` and `await tokenAnimation.animateCaptures(...)` had no `try/catch` handling at all. Any visual/timer/effects/audio exception rejected unhandled, leaving `this.animatingMove === true`, `engine.phase === 'MOVING'`, and the UI's *Save & Exit* / *New Game* buttons permanently `[disabled]="true"`.
2. **Stale Post-Capture Session Mutation & Save Resurrection (`REC-011`):**
   - When `restart()`, `backHome()`, or `startGame()` ran during `await tokenAnimation.animateCaptures(...)`, `tokenAnimation.cancel()` resolved the pending promise. `App.selectToken()` had no epoch check after `animateCaptures`, ignored `completeTurn(epoch) === false`, resolved the old turn, re-armed `scheduleComputerTurn()`, and called `this.save()` — resurrecting a deleted `ludo-arena-save` into `localStorage`.
   - Additionally, if `App` started a programmatic match prior to Angular's initial macrotask change detection, `App.ngOnInit()` could clobber the live match from `localStorage` mid-hop.

---

## 2. Implemented Transaction & Recovery Architecture

Implemented the strict 7-stage transaction lifecycle across `rollDice()` and `selectToken()`:

```text
ACTION_ACCEPTED
→ VISUAL_OPERATION_STARTED
→ SESSION_VALIDATED (side-effect-free coordinator.isEpochValid + turnSequence + screen)
→ LOGICAL_ACTION_COMMITTED (exactly once)
→ VISUAL_SETTLED_OR_RECOVERED
→ TURN_RESOLVED (exactly once)
→ PERSISTED
```

1. **Side-Effect-Free Epoch Validation (`animation-coordinator.service.ts:25-35`):**
   - Added `currentEpoch(): number` and `isEpochValid(epoch: number): boolean` without mutating coordinator phase signals.
   - Stale continuations exit immediately *before* touching `this.rolling`, `this.animatingMove`, `this.engine`, `this.audio`, `this.save()`, or `this.scheduleComputerTurn()`, ensuring an old promise can never reset animation flags belonging to a newly started session.
2. **Deterministic Dice Animation Recovery (`app.ts:296-346` & `dice-animation.service.ts:97-112`):**
   - `result = this.diceService.roll(activePlayer.color)` is generated **once** before `animateRoll()`.
   - If `animateRoll()` throws while the session is still active, `diceAnimation.settleFaceImmediately(playerId, result)` snaps the player's 3D die face to `result` and clears `rollingLock`, and `rollDice()` proceeds through `markDiceSettled(epoch)` -> `resolveRoll(result, epoch)` without generating a replacement roll.
3. **Deterministic Token Hop, Capture, Audio & Effects Recovery (`app.ts:455-580`):**
   - If `animateTokenHops()` throws while the session is active, `tokenAnimation.cancel()` and `visualEffects.clearAll()` clear transient motion without incrementing `sessionEpoch`, then `engine.move(token, dice)` commits the selected legal move **exactly once**.
   - If `animateCaptures()` throws after `engine.move()` has committed, transient capture visuals are cleared so captured tokens snap immediately to their authoritative yard slots (`-1`), and turn resolution runs **once** without duplicating captures or history entries.
   - Immediately after `await animateCaptures()`, `isEpochValid(epoch) && turnSequence === turnAtStart && screen === 'game'` is verified before mutating `animatingMove`, resolving the turn, or calling `save()` (`REC-011`).
   - `safePlaySound()` isolates `GameAudioService.play()` errors from aborting post-move turn completion.
   - `sessionInitiated` prevents late `ngOnInit()` execution from clobbering an already-started match on the same `App` instance while allowing fresh `App` instances to restore saved games cleanly.

---

## 3. Verification Evidence

- **Fault-Injection & Regression Suites:**
  - `animation-recovery.regression.spec.ts` (`7/7` passing: `REC-003a`, `REC-003b`, `REC-011`, single authoritative roll preservation on dice fault, capture + audio fault non-duplication, visual-effects hop fault recovery, new-session + `ngOnDestroy` mid-flight promise isolation).
  - `animation-engine.spec.ts` (`11/11` passing: 3D dice face fidelity, concurrent roll lock, 1–6 step hop transitions, corner traversal, stack determinism, capture preview, resize math, reset cancellation, rapid duplicate tap rejection, reduced-motion mode).
- **Evidence Artifacts:** `audit/phase-01/evidence/tests/p01-4.txt`, `audit/phase-01/evidence/coverage/v8-coverage-gate.txt`.
