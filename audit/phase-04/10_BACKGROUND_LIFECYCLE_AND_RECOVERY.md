# 10 — Browser Lifecycle, Background Recovery & Cancellation (`P04.9` / `REC-020`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Primary Defect Target:** `REC-020` (`RESOLVED`)
- **Implementation Files:**
  - `src/app/core/services/animation-coordinator.service.ts` (`100.00%` line / `100.00%` branch coverage)
  - `src/app/app.ts` (`handleBackgroundCheckpoint`, `handleForegroundResume`, `cancelAllAnimations`)
  - `src/app/core/services/dice-animation.service.ts` (`fastForwardActiveRoll`), `token-animation.service.ts` (`fastForwardActiveMotion`)
- **Regression Verification:** `rec020-background-lifecycle.regression.spec.ts`, Chrome E2E Workflows 7, 8, 9, 10 (`browser-verification.json`)

---

## 1. Explicit Backgrounding Policy (`visibilitychange` / `pagehide`)

| Subsystem | Background Policy (`visibilityState === 'hidden'`) | Rationale |
|---|---|---|
| Bot thinking timers (`TurnManagerService`) | `cancelBotSchedule()` | Prevents unobserved computer turns in hidden tabs |
| Async AI search (`AIDecisionService`) | `cancelActiveSearch('TAB_HIDDEN')` | Prevents stale worker callbacks returning into a resumed session |
| Active 3D Dice roll | `fastForwardActiveRoll()` (preserves `pendingRoll`) | Settles authoritative roll immediately without regenerating dice |
| Active Token hop / capture return | `fastForwardActiveMotion()` | Completes in-flight visual steps in `< 100 ms` instead of `7+ s` 1Hz throttling |
| Decorative VFX (`VisualEffectsService`) | `clearAll()` **after** fast-forward | Guarantees `0` residual particles/trails or active scheduler handles while hidden |
| Web Audio (`GameAudioService`) | `suspendForBackground()` | Releases audio voices cleanly when backgrounded |
| Persistence (`GameSessionFacade`) | Checkpoint saved if in stable non-animating state | Zero mid-commit corruption; `pendingRoll` already persisted before roll started |

## 2. Foreground Recovery & Long Gap Resilience

- On `visibilityState === 'visible'` / `pageshow`: refreshes OS `prefers-reduced-motion`, resumes audio, checks external multi-tab storage conflicts, validates session/epoch/turn identity, syncs dice faces, and schedules computer turns at most once.
- **Measured Browser Recovery (`browser-verification.json` Workflow 8):** Backgrounding mid-6-step token hop resolved and persisted the authoritative move in **`95 ms`** (down from **`7,000+ ms`** before Phase 04 — **`73×` faster**, `0` active handles left).
- **Long Frame Gaps (`100 ms`, `500 ms`, `1 s`, `5 s`, `30 s`):** Verified in `animation-scheduler.spec.ts` to settle in 1 tick with zero catch-up loop.
- **Mandatory Guarantees Verified Across Cancellation Matrix:** `0` duplicate rolls, `0` duplicate moves, `0` duplicate captures, `0` stale session writes, `0` accepted stale callbacks, `0` permanently locked states.
