# 03 — Deterministic Animation Timeline & Motion Mathematics (`P04.2`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:**
  - `src/app/core/animation/animation-scheduler.ts` (`runTimeline`, `scheduleDelayed`, `AnimationTerminalOutcome`, `AnimationTimelineStage`)
  - `src/app/core/animation/easing.ts` (`100.00%` line / `100.00%` function coverage)
- **Automated Tests:** `src/app/core/animation/animation-scheduler.spec.ts`, `src/app/core/animation/easing.spec.ts`

---

## 1. Timeline Stages & Terminal Outcomes

`AnimationScheduler.runTimeline(segments, options)` executes ordered `TimelineSegmentSpec` sequences on one continuous `requestAnimationFrame` track, eliminating inter-segment timer gaps:

- **Stages:** `PREPARATION`, `ANTICIPATION`, `ACCELERATION`, `ACTIVE_MOTION`, `DECELERATION`, `IMPACT`, `SETTLE`, `COMPLETED`.
- **Distinct Terminal Outcomes:** Every `AnimationHandle.promise` resolves to `'COMPLETED' | 'CANCELLED' | 'FAILED'`.
  - A **`CANCELLED`** track **never** invokes `onComplete` — preventing cancelled visual timelines from triggering authoritative gameplay callbacks as though they succeeded.
  - **`finishImmediately()`** completes a track cleanly at `progress = 1` (used for background-tab fast-forward recovery in `REC-020`).
  - **`scheduleDelayed(delayMs, callback, tag)`** replaces untracked `setTimeout` timers for `triggerFinishPop` and `VisualEffectsService` cleanups so `cancelAll()` clears `100%` of pending handles.

## 2. Clamped Motion Mathematics (`easing.ts`)

| Function | Formula / Purpose |
|---|---|
| `clamp01(t)` | Safe finite `[0, 1]` clamping (`NaN`/`±Infinity` -> `0`/`1`) |
| `lerp(a, b, t)` | Clamped linear interpolation |
| `easeInCubic`, `easeOutCubic`, `easeInOutCubic`, `easeOutQuint` | Smooth acceleration/deceleration curves |
| `dampedSpring(t, damping, freq)` | Normalized damped overshoot settling to exact `1.0` at `t = 1` |
| `parabolicHop(t, height)` | Canonical `-4 * height * t * (1 - t)` parabolic lift (`0` at ends, `-height` at `t = 0.5`) |
| `quaternionFromCssEuler`, `slerpQuaternion`, `rotateVec3ByQuaternion`, `getFrontFacingDieFace` | Right-handed CSS `rotateX/Y/Z` unit-quaternion orientation & `< 0.01°` final-face verification |
| `createPresentationRng(seed)` | Presentation-only Mulberry32 PRNG strictly isolated from `DiceProbabilityService` |
