# 19 — Real-Time Rendering & Frame-Timing Performance Report (`P05.12`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Machine-Readable Evidence:** `audit/phase-05/performance-benchmark.json`, `audit/phase-05/evidence/traces/phase05-animation-trace.json`

---

## 1. Phase 04 `p99 = 69.6 ms` Investigation & Remediation Summary

| Condition / Benchmark (`1366×768`, Chromium `158.0.8127.37`, `144 Hz` Host) | `p50` (`ms`) | `p95` (`ms`) | `p99` (`ms`) | `max` (`ms`) | Dropped Frames (`>25ms`) | Target (`p99 <= 25ms`) |
|---|---:|---:|---:|---:|---:|---|
| Phase 03 Baseline (6-step hop + capture) | `6.9` | `7.2` | `20.9` | — | `0.78%` | — |
| Phase 04 Reported (with `reload('domcontentloaded')` + 144Hz `waitForFunction(JSON.parse)` polling) | `6.9` | `7.1` | `69.6` | `451.5` | `1.01%` | Investigated |
| Phase 04 Untouched Build — Cold `AudioContext` (without `JSON.parse` polling) | `7.7` | `8.6` | `16.4` | `45.2` | `0.43%` | Isolated |
| Phase 04 Untouched Build — Audio Muted (without `JSON.parse` polling) | `7.7` | `8.7` | `15.7` | `16.5` | `0.00%` | Isolated |
| **Phase 05 Final — Warm Steady-State 6-Step Hop + Capture (`GameAudioService.warmUp()`)** | **`7.7`** | **`8.6`** | **`16.5`** | **`23.0`** | **`0.00%`** | **`PASS (<= 25ms)`** |

### Key Engineering Remediations in Phase 05
1. **`GameAudioService.warmUp()`:** Pre-initializes and resumes `AudioContext` on non-animating user navigation gestures (`setup()`, `startGame()`, `resumeSavedMatch()`, `toggleSound()`), removing the `30–45 ms` first-sound `new AudioContext()` spike from active dice/token animations (`max = 23.0 ms <= 25 ms`, `0.00%` dropped frames).
2. **Eliminated Modal `backdrop-filter: blur(...)`:** Removed GPU-expensive `backdrop-filter: blur(4px)` from `WinnerCelebrationComponent` and avoided decorative continuous CSS blur animations (`P05.12`).
3. **Zero Gameplay Layout Shift (`CLS = 0.00 px`) & Zero Per-Frame Board Scans:** Preserved Phase 04's `ActiveMotionOverlayComponent` (`0` `cellRenderMap` recomputations across 40+ hop frames) and reserved `.move-choices-slot` height.
