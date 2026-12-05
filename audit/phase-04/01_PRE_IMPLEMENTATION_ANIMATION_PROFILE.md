# 01 — Pre-Implementation Animation & Rendering Profile (`P04.0`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena — Phase 04
- **Profiled Commit:** `babd132a63beee698b4ec6a76d8de7e1194aec48` (Phase 03 production build `dist/ludo-arena/browser`)
- **Environment:** Windows NT `x64`, Node.js `v20.20.0`, Headless Chrome `158.0.8127.37`, `1366 × 768` viewport, `144 Hz` host display refresh (`~6.94 ms` native VSync interval)
- **Raw Evidence:**
  - `audit/phase-04/evidence/before/animation-profile-before.json`
  - `audit/phase-04/evidence/before/timer-and-animation-inventory.txt` (`94` matched lines across `src/app`)

---

## 1. Timer & Animation Mechanism Inventory (`src/app/**`)

| File & Line(s) | Mechanism | Classification | Phase 04 Action |
|---|---|---|---|
| `src/app/core/services/dice-animation.service.ts:58, 301` | `setTimeout(stepFrame, frameIntervalMs)` | **Visual frame loop (`REC-020`)** | Replace with `AnimationScheduler` (`requestAnimationFrame`) + deterministic `AnimationTimeline` |
| `src/app/core/services/token-animation.service.ts:87, 378, 419, 554, 616` | `setTimeout(tick/step, frameInterval)` | **Visual frame loop (`REC-020`)** | Replace with `AnimationScheduler` (`requestAnimationFrame`) + parabolic/spring timeline |
| `src/app/core/services/token-animation.service.ts:634` | Untracked `setTimeout(..., 650)` in `triggerFinishPop` | **Leaked visual timer (`REC-020`)** | Route through tracked `AnimationScheduler.scheduleDelayed()` cleared in `cancel()` |
| `src/app/core/services/visual-effects.service.ts:18, 75` | `Set<Timeout>` effect cleanups | **Visual effect lifecycle** | Route through tracked `AnimationScheduler` with adaptive quality particle/effect budgets |
| `src/app/core/services/turn-manager.service.ts:28, 49` | `setTimeout` (`botRollDelayMs` / `botSelectDelayMs`) | **Deliberate non-visual bot pacing** | **Preserve as `setTimeout`** (with lifecycle pause/resume on `visibilitychange`) |
| `src/app/core/ai/services/ai-decision.service.ts:349` | `setTimeout` Web Worker timeout guard | **Non-visual worker timeout** | **Preserve as `setTimeout`** |
| `src/app/features/game/ludo-board.component.ts:98–117, 180` | Unmemoized `tokensAt/selectableTokens/cellLabel` + `style.left.%`/`style.top.%` hop overlay | **Board render bottleneck (`REC-026`)** | Memoized `computed()` static cells + cell token map + isolated `ActiveMotionOverlayComponent` using `translate3d` |
| `src/app/features/game/capture-effects.component.ts:30–32` & `movement-effects.component.ts:25–26` | Per-frame `style.left.%` / `style.top.%` mutations (`will-change: left, top`) | **Layout-triggering overlay animation** | Replace with compositor-friendly `transform: translate3d(...)` |
| `src/app/features/game/ludo-board.component.ts:323–348` | `ResizeObserver` + `getBoundingClientRect()` | **Board geometry measurement** | Coalesce via frame clock & share geometry via `board-geometry.ts` |

---

## 2. Measured Pre-Phase 04 Chrome Runtime Profile (`before`)

Captured via `node audit/scripts/profile-phase04-animation.mjs before` on `http://127.0.0.1:4314` (`0` page errors):

| Metric | Dice Roll Window (Before) | 6-Step Hop + Capture Window (Before) | Idle Window (Before) |
|---|---:|---:|---:|
| Action wall duration | **`1,349.3 ms`** | **`1,908.3 ms`** | — |
| Frame samples | `83` | `256` | — |
| Median FPS (`1000 / p50`) | `142.86 FPS` (`144 Hz` host) | `144.93 FPS` (`144 Hz` host) | — |
| Frame interval `p50 / p95 / p99 / max` | `7.0 / 13.8 / 319.4 / 319.4 ms` | `6.9 / 7.2 / 20.9 / 55.5 ms` | — |
| Dropped-frame ratio (`> 25 ms`) | **`3.61%`** | `0.78%` | — |
| Long tasks (`> 50 ms`) | **`1` (`330.0 ms`)** | `0` | `0` |
| **`setTimeout` calls during animation** | **`75`** | **`226`** | `0` |
| `requestAnimationFrame` calls | `202` *(profiler sampler + Angular/browser)* | `617` *(profiler sampler)* | `0` (excluding sampler) |
| DOM nodes | `848` | `848` | `848` |
| JS Heap Used | `10.68 MB` | `17.67 MB` | `17.71 MB` |

### Chrome DevTools Protocol (`Performance.getMetrics`) Totals (Before)
- **`LayoutCount`:** `105` (`LayoutDuration: 0.0251 s`)
- **`RecalcStyleCount`:** `368` (`RecalcStyleDuration: 0.0735 s`)
- **`ScriptDuration`:** `0.1941 s`
- **`TaskDuration`:** `0.7000 s`
- **`Nodes`:** `4,233`

### Key Pre-Implementation Findings
1. **301 `setTimeout` frame callbacks (`75` dice + `226` 6-step hop & capture)** confirmed `REC-020` directly in the production bundle, contributing to `3.61%` dropped frames and a `330 ms` main-thread spike during initial dice roll.
2. **`105` layouts and `368` style recalculations** occurred during just two actions because `LudoBoardComponent` re-evaluated all `153` cells via unmemoized `tokensAt()` on every `activeMotion()` frame tick (`REC-026`) while overlays animated layout properties (`left` / `top`).
3. **Zero idle spin confirmed** (`0` idle `setTimeout`s and `0` idle `rAF` callbacks), which must be strictly preserved after introducing `AnimationScheduler`.
