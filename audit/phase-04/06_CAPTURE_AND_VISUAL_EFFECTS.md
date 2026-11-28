# 06 — Capture, Safe-Square, Home & Victory Visual Effects (`P04.5`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:**
  - `src/app/core/services/token-animation.service.ts` (`animateCaptures`)
  - `src/app/core/services/visual-effects.service.ts` (`100.00%` line / `100.00%` function coverage)
  - `src/app/features/game/capture-effects.component.ts` (`100.00%` line coverage)
  - `src/app/features/game/movement-effects.component.ts` (`100.00%` line coverage)
  - `src/app/features/game/winner-celebration.component.ts` (`100.00%` line coverage)

---

## 1. Capture Return & Multi-Capture Timeline (`450 ms` Total)

1. **Authoritative Gate:** Captures animate **only** when `GameEngine.move()` commits `outcome.captures > 0` using pre-move `previewCaptures()` identities. Protected safe squares never emit capture bursts when no capture occurs.
2. **Phase 1 — Impact Reaction (`135 ms`, `IMPACT`):** Burst star + `'capture'` audio + `CAPTURE` haptic + horizontal impact shake & pop scale (`1.24×`) across **all** simultaneously captured victims.
3. **Phase 2 — Return-to-Yard Arc (`315 ms`, `ACTIVE_MOTION`):** Smooth cubic return along elevated parabolic arc (`0.65` cells lift) to each victim's exact quadrant yard slot (`getPlayerYardSlotDisplayCoord`), rendered via pure compositor `translate3d(...) rotate(...)`.
4. **Total Capture Duration:** `450 ms` (centered within `350–600 ms` target).

## 2. Safe-Square, Home-Lane, Finish & Victory Feedback

- **Safe Star (`isDisplayStarCell`):** Golden star pulse + sparkle spin + `'safe-star'` chime only on authoritative protected squares.
- **Home-Lane Entry (`isDisplayHomeLaneCell`):** Color-matched home-entry pulse + `'home-entry'` audio cue.
- **Individual Token Finish (`isDisplayCenterCell`):** Finish sparkle + `'home'` arpeggio + tracked `finishPop` handle (distinct from match victory).
- **Match Victory (`WinnerCelebrationComponent`):** Staggered ranking reveal (`idx * 70 ms`), floating trophy badge, synchronized `'victory'` fanfare, `@media (prefers-reduced-motion: reduce)` disablement, and **`0 ms` button lock** (Play Again & New Setup are immediately interactive).

## 3. Bounded Effect Budgets (`VisualEffectsService`)

All effect cleanup timers run on `AnimationScheduler.scheduleDelayed()` (`0` `setTimeout`s, `activeHandleCount() === 0` after `clearAll()`), strictly capped by `AnimationQualityService.profile()`:
- `HIGH`: `6` trails, `5` pulses, `4` capture bursts
- `BALANCED`: `4` trails, `3` pulses, `3` capture bursts
- `LOW`: `2` trails, `2` pulses, `2` capture bursts
- `REDUCED_MOTION`: `0` trails, `1` pulse, `1` capture burst, `underGlow` suppressed
