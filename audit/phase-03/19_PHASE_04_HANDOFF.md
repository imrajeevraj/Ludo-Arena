# 19 — Phase 04 Handoff: Advanced Animation Engine & Rendering Optimization (`Section 13`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Completed Prerequisite Phases:**
  - Phase 00 (`audit/phase-00-baseline`): Baseline Audit & Verification
  - Phase 01 (`feature/phase-01-core-engine-hardening`): Core Engine Hardening & Turn Authorization
  - Phase 02 (`feature/phase-02-game-state-persistence`): Fault-Tolerant Persistence, Session Store & V2 Migration
  - Phase 03 (`feature/phase-03-computer-ai-2`): Enterprise-Grade Computer AI 2.0
- **Next Target Phase:** **Phase 04 — Advanced Animation Engine & Rendering Optimization**
- **Assigned Defects for Phase 04:** `REC-020` (Medium), `REC-026` (Medium)

---

## 1. Existing Animation & Rendering Architecture

### 1.1 3D Dice Animation (`src/app/core/services/dice-animation.service.ts`)
- Drives per-player 3D die tumbling, squash/stretch, shadow scaling, and face settling (`animateRoll()`, `settleFaceImmediately()`, `setInitialFaces()`).
- **Current Limitation (`REC-020`):** Uses a `setTimeout` polling loop (`~16ms` nominal interval) rather than `requestAnimationFrame`. In foreground rendering, `setTimeout` is unaligned with display VSync (`~42.6 FPS` measured in headless Chrome audit); in backgrounded tabs, browser timer throttling (`1 Hz`) stretches multi-step animations.

### 1.2 Step-by-Step Token Hopping & Capture Return (`src/app/core/services/token-animation.service.ts`)
- Orchestrates parabolic step-by-step token hops (`animateTokenHops()`), home-yard release arcs, safe-star pulses, home-lane glows, finish pop animations (`triggerFinishPop`), and captured-token knockback/return-to-yard trajectories (`animateCaptures()`).
- **Current Limitation (`REC-020`):** Frame interpolation loops rely on `setTimeout`, and the `triggerFinishPop` cleanup timer is not tracked inside `TokenAnimationService.cancel()`.

### 1.3 Board Template Change Detection (`src/app/features/game/ludo-board.component.ts`)
- Renders the `15 × 15` Ludo grid (`153` active board cells + `4` corner yards).
- **Current Limitation (`REC-026`):** The template calls unmemoized helper methods (`tokensAt(r, c)`, `selectableTokens(r, c)`, `cellIndicator(r, c)`) multiple times per cell on every high-frequency `activeHopMotion()` signal update (`~7,344` coordinate evaluations per animation tick).

### 1.4 Duplicated Display Geometry (`app.ts` vs `ludo-board.component.ts`)
- `toDisplayCoord()` and `getYardSlotDisplayCoord()` are currently duplicated between `src/app/app.ts` and `src/app/features/game/ludo-board.component.ts`.

---

## 2. Phase 04 Technical Requirements & Implementation Plan

1. **`requestAnimationFrame` Modernization & Deterministic Timelines (`REC-020`):**
   - Replace `setTimeout` frame loops in `DiceAnimationService` and `TokenAnimationService` with timestamp-driven `requestAnimationFrame` loops (`elapsed = now - startTime`).
   - Preserve deterministic `timeScale === 0` / Vitest test compatibility and graceful fallback when `document.visibilityState === 'hidden'` (fast-forwarding or snapping in-flight visual steps when backgrounded so background tabs never stall for `7+` seconds).
   - Track all transient effect timers (including `triggerFinishPop` and `VisualEffectsService` particle cleanup timers) so `cancel()` clears 100% of pending callbacks.
2. **Memoized Board Cell Lookup Map & Isolated Overlay (`REC-026`):**
   - Replace per-cell template method scans in `LudoBoardComponent` with a `computed()` dictionary (`Map<string, CellRenderState>`) keyed strictly on logical board state (`revision()`, `validTokens()`, `movingToken()`), decoupling static cell token stacks from 60 FPS hop interpolation signals.
   - Consolidate `toDisplayCoord()` and `getYardSlotDisplayCoord()` into a single pure geometry module (`src/app/core/engine/board-geometry.ts`).
3. **Transform-Based GPU Rendering & Frame Pacing:**
   - Ensure all moving token and dice animations animate exclusively composite properties (`transform: translate3d(...) scale(...)`, `opacity`) without triggering layout thrashing.
4. **Main-Thread Coordination with Phase 03 AI 2.0:**
   - Keep AI decision computation (`AIDecisionService`) decoupled from active animation frames: `App.scheduleComputerTurn()` schedules bot token selection during `SELECTING_TOKEN` before `animateTokenHops()` starts, and `cancelAllAnimations()` cancels both `TurnManagerService` and `AIDecisionService` atomically.
5. **Audio Synchronization, Reduced-Motion & Lifecycle Compatibility:**
   - Synchronize hop, capture, safe-star, and victory audio cues with visual impact timestamps while wrapping `GameAudioService.play()` in fault-tolerant guards.
   - Honor `prefers-reduced-motion: reduce` across all new `requestAnimationFrame` timelines.
   - Ensure clean pause/cancel behavior on `visibilitychange`, `pagehide`, and future Phase 06 Capacitor Android `appStateChange` events.

---

## 3. Phase 04 Acceptance & Performance Exit Criteria

- `REC-020` and `REC-026` resolved and verified with dedicated regression tests.
- All `38` existing test suites (`154` tests) + new Phase 04 animation test suites pass (`100%`).
- Per-frame coordinate evaluations in `LudoBoardComponent` reduced by `> 95%`.
- Zero untracked timers remaining after `DiceAnimationService.reset()`, `TokenAnimationService.cancel()`, or `VisualEffectsService.clearAll()`.
- Foreground animation frame pacing `>= 55–60 FPS` on standard desktop/mobile viewports with `0` layout shifts (`CLS = 0`).
