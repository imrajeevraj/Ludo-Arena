# 11 — Adaptive Rendering Quality & Reduced-Motion Accessibility (`P04.10`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation File:** `src/app/core/animation/animation-quality.service.ts`
- **Verification:** `rec020-background-lifecycle.regression.spec.ts`, `token-path-animation.spec.ts`, Chrome E2E Workflow 11 (`reducedMotion: 'reduce'`)

---

## 1. Visual Quality Modes & Effect Budgets

| Tier | Max Trails | Max Landing Pulses | Max Capture Bursts | Shadows | Particles | Bounce |
|---|---:|---:|---:|---|---|---|
| `HIGH` | `6` | `5` | `4` | Enabled | Enabled | Enabled |
| `BALANCED` | `4` | `3` | `3` | Enabled | Enabled | Enabled |
| `LOW` | `2` | `2` | `2` | Reduced | Disabled | Disabled |
| `REDUCED_MOTION` | `0` | `1` | `1` | Disabled | Disabled | Disabled |

## 2. Hysteresis-Guarded Automatic Adaptation (`AUTO`)

- `AnimationCoordinatorService` streams real `AnimationScheduler` frame deltas into `AnimationQualityService.recordFrameInterval(deltaMs)`.
- **Tab-Gap Filter:** Intervals `> 250 ms` are ignored so backgrounding never causes false quality downgrades.
- **Asymmetric Hysteresis:** Requires **`12` consecutive slow frames (`> 24 ms`)** to step down (`HIGH -> BALANCED -> LOW`), and **`60` consecutive smooth frames (`<= 18.5 ms`)** to step back up (`LOW -> BALANCED -> HIGH`), eliminating rapid oscillation.
- **Accessibility Precedence:** OS `prefers-reduced-motion: reduce` (tracked live via `matchMedia(...).addEventListener('change', ...)`) ALWAYS takes priority over `HIGH` / `AUTO`, never increasing motion against accessibility requirements.
- **Live Browser Reduced-Motion Check (`Workflow 11`):** Dice roll completed cleanly in **`70 ms`** with zero visual disorientation and identical gameplay rules.
