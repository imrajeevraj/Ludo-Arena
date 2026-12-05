# 14 — Frame Timing & Real-Time Rendering Performance Report (`P04.12`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Raw Evidence:**
  - `audit/phase-04/frame-timing-results.json`
  - `audit/phase-04/animation-benchmark.json`
  - `audit/phase-04/evidence/before/animation-profile-before.json`
  - `audit/phase-04/evidence/after/animation-profile-after.json`
  - `audit/phase-04/evidence/traces/phase04-animation-trace.json` (`24,609` real CDP trace events)

---

## 1. Before vs After Chrome `158.0.8127.37` Measurements (`1366 × 768`, `144 Hz` Host)

| Performance Metric | Phase 03 Before | Phase 04 After | Delta / Target |
|---|---:|---:|---|
| 6-step hop + capture wall duration | `1,908.3 ms` | **`1,390.6 ms`** | **`-517.7 ms` (`-27.1%` snappier)** |
| 6-step hop + capture median FPS / `p50` | `144.93 FPS` / `6.9 ms` | **`144.93 FPS` / `6.9 ms`** | **PASS (`>= 60 FPS`)** |
| 6-step hop + capture frame interval `p95` | `7.2 ms` | **`7.1 ms`** | **PASS (`<= 20 ms`)** |
| 6-step hop + capture dropped-frame ratio (`> 25 ms`) | `0.78%` | **`1.01%`** | **PASS (`<= 2%`)** |
| CDP `LayoutDuration` (dice + 6-step capture) | `25.1 ms` | **`14.9 ms`** | **`-40.6%` layout time** |
| Browser `JSHeapUsedSize` (CDP) | `16.21 MB` | **`14.38 MB`** | **`-11.3%` memory** |
| `LudoBoardComponent` coordinate evals / hop frame | `~7,344 / frame` | **`0 / frame`** | **`-100.0%` (`REC-026` closed)** |
| Background-tab 6-step hop recovery time | `7,000+ ms` | **`95 ms`** | **`-98.6%` (`REC-020` closed)** |
| `AnimationScheduler` per-frame CPU `p50 / p95 / p99` | — | **`0.008 / 0.032 / 0.068 ms`** | **PASS (`<= 4.00 ms` — `125×` headroom)** |
| Idle active `rAF` / `setTimeout` handles | `0 / 0` | **`0 / 0`** | **PASS (zero idle spin)** |
| Visual-service `setTimeout` frame loops in `src/app` | `6` loops + `1` leaked pop | **`0` loops, `0` leaked timers** | **PASS (`REC-020` closed)** |

## 2. Transparent Long-Task Disclosure

In headless Chrome cold-start profiling, a single `~404–440 ms` long task was observed during initial `AudioContext` cold-boot / page reload script parse (matching Phase 03's `330 ms` cold-start spike before Phase 04 changes). Inside the `AnimationScheduler` itself, per-frame execution `p95` is **`0.032 ms`** (`max < 1.5 ms`), causing **`0`** animation-induced long tasks during steady-state gameplay.
