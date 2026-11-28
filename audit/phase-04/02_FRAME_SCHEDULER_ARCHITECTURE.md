# 02 — Unified Frame Scheduler & Animation Clock Architecture (`P04.1`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Primary Defect Target:** `REC-020` (`setTimeout` frame polling & background-tab stalling)
- **Implementation Files:**
  - `src/app/core/animation/animation-clock.ts` (`100.00%` line / `100.00%` function coverage)
  - `src/app/core/animation/animation-scheduler.ts` (`100.00%` line / `100.00%` function coverage)
- **Automated Tests:** `src/app/core/animation/animation-clock.spec.ts`, `src/app/core/animation/animation-scheduler.spec.ts`

---

## 1. Clock Abstraction (`AnimationClock` & `ANIMATION_CLOCK`)

`AnimationClock` decouples visual frame timing from browser globals:

```typescript
export interface AnimationClock {
  now(): number;
  requestFrame(callback: (timestamp: number) => void): number;
  cancelFrame(handle: number): void;
}
```

- **`BrowserFrameClock`:** Backed by `window.requestAnimationFrame` + `window.cancelAnimationFrame` + monotonic `performance.now()` (clamping backward clock adjustments). Gracefully falls back to a tracked `16 ms` timer only when `window.requestAnimationFrame` is undefined (SSR/non-DOM environments).
- **`ManualFrameClock`:** Deterministic testing clock exposing `advance(deltaMs)`, `stepFrames(count, hz)`, `flushAll(hz, maxMs)`, and `pendingCount()`, enabling bit-exact multi-refresh-rate equivalence verification across `30 / 60 / 90 / 120 / 144 Hz`.

## 2. Shared Frame Scheduler (`AnimationScheduler`)

- **Single Shared Loop, Zero Idle Spin:** `AnimationScheduler` maintains a `Map<number, InternalTrack>` and registers at most **one** `requestAnimationFrame` callback while `tracks.size > 0`. The moment the last track finishes or cancels, `syncLoopState()` calls `cancelFrame()` and sets `activeFrameLoopRunning(false)` (`0` idle callbacks confirmed in Chrome & unit tests).
- **Elapsed-Time Progression:** Every track computes `progress = clamp01((timestamp - startTimeMs) / durationMs)`. High-refresh-rate `144 Hz` screens render smoother intermediate frames without accelerating gameplay duration.
- **Verified Multi-Hz Equivalence (`audit/phase-04/animation-benchmark.json`, `735 ms` dice roll):**
  - `30 Hz`: `766.67 ms` (`23` frames) — **PASS**
  - `60 Hz`: `750.00 ms` (`45` frames) — **PASS**
  - `90 Hz`: `744.44 ms` (`67` frames) — **PASS**
  - `120 Hz`: `741.67 ms` (`89` frames) — **PASS**
  - `144 Hz`: `736.11 ms` (`106` frames) — **PASS**
- **CPU Budget:** Measured scheduler per-frame overhead `p95 = 0.0320 ms` (target `<= 4.00 ms`, `125×` headroom).
- **Exception Isolation & Long Gap Safety:** Throwing track callbacks transition cleanly to `'FAILED'` without disrupting sibling tracks or leaking `rAF` handles. Long frame gaps (`100 ms` to `30 s`) settle in a **single** tick with zero catch-up loop.
