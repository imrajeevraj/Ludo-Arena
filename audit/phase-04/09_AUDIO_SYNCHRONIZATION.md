# 09 — Audio Synchronization & Haptic Abstraction (`P04.8`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:**
  - `src/app/core/services/game-audio.service.ts` (`94.79%` line / `100.00%` function coverage)
  - `src/app/core/animation/animation-quality.service.ts` (`HapticEvent`, `HapticProvider`)
- **Automated Tests:** `src/tests/regression/animation-recovery/rec020-background-lifecycle.regression.spec.ts`

---

## 1. Timeline-Synchronized Audio Events

All gameplay sound cues are triggered directly from `AnimationScheduler` timeline segment hooks (`onEnter` / `onExit` / tumble milestones) rather than unrelated timers:

| Sound Cue | Trigger Point | Haptic Event Mapping |
|---|---|---|
| `dice-activate` / `roll` | Dice timeline anticipation start | `DICE_ROLL` (`10 ms`) |
| `dice-tumble` | Dice free-rotation milestones (3 buckets) | — |
| `dice-settle` | Dice landing settle `onEnter` | `DICE_LANDING` (`8 ms`) |
| `token-takeoff` | Each hop segment `onEnter` | — |
| `token-land` | Standard hop segment `onExit` | `TOKEN_LANDING` (`6 ms`) |
| `safe-star` | Protected star landing `onExit` | — |
| `home-entry` | Home-lane arrival `onExit` | — |
| `capture` | Capture impact burst start | `CAPTURE` (`[18, 25, 28]`) |
| `home` | Individual token finish `onExit` | `TOKEN_FINISH` (`[15, 20, 35]`) |
| `extra-turn` | Authoritative bonus turn resolution | — |
| `victory` | Authoritative `GAME_OVER` transition | `VICTORY` (`[15, 20, 35, 20, 40]`) |

## 2. Audio Reliability & Platform-Neutral Haptics

- **Bounded Simultaneous Voices:** Enforces `MAX_CONCURRENT_VOICES = 8` tracked via `activeOscillators` `Set<OscillatorNode>` and `osc.onended` cleanup so rapid events never clip or leak Web Audio nodes.
- **Background & Cancellation Safety:** `suspendForBackground()` stops/disconnects active oscillators and suspends `AudioContext`; `resumeFromForeground()` resumes cleanly when unmuted; `cancelActiveSounds()` zeroes active voices on match reset.
- **Fault Isolation:** Every audio & haptic call is isolated in `try/catch` (`AudioContext` autoplay restrictions, missing Web Audio API, or throwing haptic providers can never reject gameplay promises).
- **Phase 06 Haptic Hook:** `AnimationQualityService.setHapticProvider(provider)` allows Phase 06 Capacitor Android native haptics to plug in without adding Capacitor packages during Phase 04.
