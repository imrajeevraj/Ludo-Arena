# 13 — Performance and Memory Audit

- **Verification ID:** `VER-PRF-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Test Environment:** 13th Gen Intel Core i5-13420H (8C/12T), 16 GiB RAM, Windows NT 10.0.26300.0, Node `v20.20.0`, Headless Chrome `158.0.8127.37`, Production build (`dist/ludo-arena/browser`)
- **Evidence Files:**
  - `audit/evidence/performance/engine-and-persistence-benchmarks.json`
  - `audit/evidence/performance/browser-runtime-performance.json`
  - `audit/evidence/build/dist-prod-manifest.json`
- **Overall Verdict:** `PARTIAL` — Initial load (`58.2 ms`), bundle size (`99.20 kB` transfer), CLS (`0.000`), engine move/dice microbenchmarks (`< 0.003 ms` p95), and normal save latency (`0.16 ms` p95) comfortably beat proposed engineering targets, **but `setTimeout`-driven animation pacing (`42.6 FPS` effective), unmemoized `LudoBoardComponent` template recomputations (`REC-026`), and unbounded history growth (`REC-010`) require optimization.**

---

## 1. Comparison Against Proposed Engineering Targets

| Metric | Proposed Target | Verified Baseline Result | Status | Evidence Source |
|---|---:|---:|---|---|
| Initial JS + CSS Bundle (Transfer) | `< 500 kB` raw | `396.82 kB` raw / **`99.20 kB` transfer** | **PASS** | `ng-build-prod.txt` |
| DOM Interactive / Full Load (localhost prod) | `<= 2,500 ms` LCP | `17.8 ms` DOMInteractive / **`58.2 ms` Load** *(headless LCP null — see §3)* | **PASS** | `browser-runtime-performance.json` |
| Cumulative Layout Shift (CLS) | `<= 0.10` | **`0.00000`** (initial & across 10 viewport transitions) | **PASS** | `browser-runtime-performance.json` |
| Long Tasks (`> 50 ms`) | Minimize | `0` on initial load; `1` across full multi-screen/10-viewport stress run | **PASS** | `browser-runtime-performance.json` |
| Legal Move + Capture Preview (`10,000` ops) | `< 10.0 ms` p95 | `0.0009 ms` p50 / **`0.0029 ms` p95** / `0.3303 ms` max | **PASS (`3,400×` faster)** | `engine-and-persistence-benchmarks.json` |
| Dice Probability Roll (`10,000` ops) | `< 1.0 ms` p95 | `0.0001 ms` p50 / **`0.0002 ms` p95** / `0.4917 ms` max | **PASS (`5,000×` faster)** | `engine-and-persistence-benchmarks.json` |
| Local Save Round-Trip (`300`-turn match) | `< 50.0 ms` p95 | `0.1559 ms` p50 / **`0.1617 ms` p95** (`19.17 KiB`) | **PASS** *(degrades to `62.1 ms` max at `25k` uncapped entries)* | `engine-and-persistence-benchmarks.json` |
| Animation Frame Pacing (3D Dice Roll) | `~60 FPS` (`16.67 ms`) | **`42.6 FPS` avg** (`23.47 ms` avg delta; `16.7 ms` p95, `350 ms` max spike in headless `--disable-gpu`) | **PARTIAL (`REC-020`)** | `browser-runtime-performance.json` |
| Invalid Concurrent Moves | `0` | **`0`** across `70,000` matches & rapid double-tap tests | **PASS** | `match-simulations-70k.json` |
| Unhandled Runtime Page Exceptions | `0` | **`0`** during normal play; **reproducible on storage restriction (`REC-018`) or animation fault (`REC-003b`)** | **PARTIAL** | `browser-runtime-performance.json`, `baseline-b-tests.txt` |

---

## 2. Rendering, Change Detection & Memory Analysis

### 2.1 Unmemoized Board Template Recomputation (`REC-026` — Medium)
In `src/app/features/game/ludo-board.component.ts` (`lines 98-116`), the `@for (cell of cells; track cell.key)` loop (`225` cells, `153` non-quadrant track/center cells) invokes **three separate linear-scan methods per cell** on every `LudoBoardComponent` change-detection pass:
1. `tokensAt(cell.row, cell.col)` (`line 99`)
2. `selectableTokens(cell.row, cell.col)` (`line 104` -> calls `tokensAt` again)
3. `cellLabel(cell.row, cell.col)` (`line 105` -> calls `tokensAt` a third time)

Because `activeHopMotion()` (`line 180`) reads `tokenAnimation.activeMotion()` directly in `LudoBoardComponent`'s template, every `4–16 ms` signal update during token hopping marks `LudoBoardComponent` dirty, triggering `153 × 3 × 16 = 7,344` coordinate/rotation evaluations **per animation frame** (`~440,000` calls/sec at 60 Hz). Memoizing cell-to-token lookup in a single `computed()` `Map<string, RenderToken[]>` keyed only on `revision()` and transient token start/end will reduce per-frame board work by **>98%**.

### 2.2 Timer & Event Listener Cleanup
- **Properly Cleaned Up:** `LudoBoardComponent.resizeObserver` (`disconnect()` in `ngOnDestroy`), `VisualEffectsService.timers` (`Set<Timeout>` cleared in `clearAll()`), `TurnManagerService.pendingBotTimer`, `DiceAnimationService.activeTimer`, and `TokenAnimationService.activeTimer`.
- **Minor Timer Leak (`REC-020`):** `TokenAnimationService.triggerFinishPop` (`token-animation.service.ts:605-611`) schedules a `650 ms` `setTimeout` without storing the timer handle; if a match is restarted within `650 ms` of a token finishing, that callback mutates `finishingTokens` on the new session.
- **Memory Stress Results:**
  - `500` repeated 50-turn match initialization/cleanup cycles in Node V8 showed **zero engine object retention** (`heapBefore = 39.05 MiB`, `heapAfter = 36.46 MiB`, `delta = -2,656.47 KiB` after GC), **except** `DiceProbabilityService.history` grew monotonically to **`25,000` numbers** (`REC-010`).
  - Browser JS heap grew from `3.59 MB` (Home screen) to `23.58 MB` after mounting the 225-cell SVG board, modals, 10 viewport resizes, and offline reload — well within normal Angular + SVG DOM footprint.

---

## 3. Documented Profiling Limitations

1. Because headless Chrome was launched with `--disable-gpu` (software SwiftShader/compositor), the measured `42.6 FPS` (`maxFrameDeltaMs = 350 ms` during initial button click/audio context creation) reflects software rasterization plus `setTimeout` timer quantization rather than hardware-accelerated GPU vsync; `largest-contentful-paint` buffered entry reported `null` under headless software paint, while `domInteractive` (`17.8 ms`) and `loadEventEnd` (`58.2 ms`) were captured directly from Navigation Timing Level 2.
2. Migrating `DiceAnimationService` and `TokenAnimationService` from `setTimeout` to `requestAnimationFrame` in Phase 04 is still architecturally required regardless of GPU hardware so animations align cleanly to display `vsync`.
