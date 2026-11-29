# 07 — Android Lifecycle & Process-Death Recovery (`P06.4`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `AndroidLifecycleService` (`src/app/core/platform/lifecycle/android-lifecycle.service.ts`), `App.handleBackgroundCheckpoint()` / `handleForegroundResume()`
- **Verification:** `android-lifecycle.spec.ts`, `android-session-recovery.regression.spec.ts`, Android Emulator Workflows 14, 15, 18, 19

---

## 1. Background & Foreground Policy

- **On Background (`appStateChange: isActive=false` / `pause` / screen lock):**
  - Deduplicates simultaneous Capacitor `appStateChange` and WebView `visibilitychange` events.
  - Cancels pending bot timers (`turnManager.cancelBotSchedule()`) and active AI searches (`cancelActiveSearch`).
  - Fast-forwards active 3D dice / token hop / capture animations (`coordinator.handleVisibilityHidden()`) and clears decorative VFX (`0` active `rAF` handles while backgrounded).
  - Suspends Web Audio (`audio.suspendForBackground()`).
  - Persists stable checkpoint and awaits `persistence.flushPendingWrites()`.
- **On Foreground (`isActive=true` / `resume` / unlock):**
  - Refreshes `prefers-reduced-motion` and safe-area window insets.
  - Validates `sessionId`, `revision`, and `sessionEpoch`, reconciles visible 3D dice faces and token coordinates, resumes permitted audio, and schedules computer turns **at most once**.

## 2. Process-Death Integrity Results

Verified across Vitest fault-injection (`android-session-recovery.regression.spec.ts`) and live Android 16 `adb shell am force-stop`:
- `Duplicate authoritative rolls = 0` | `Duplicate logical moves = 0` | `Duplicate captures = 0`
- `Stale native writes = 0` | `Invalid restored sessions = 0` | `Accepted obsolete callbacks = 0` | `Permanent gameplay locks = 0`
