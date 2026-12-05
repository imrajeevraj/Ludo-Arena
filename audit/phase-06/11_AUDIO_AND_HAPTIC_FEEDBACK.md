# 11 — Native Audio Lifecycle & Tactile Haptic Feedback (`P06.8`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `HapticFeedbackService` (`src/app/core/platform/feedback/haptic-feedback.service.ts`), `GameAudioService`, `PreferencesService`
- **Verification:** `haptic-feedback.spec.ts`, `native-audio-lifecycle.spec.ts`, Android Emulator Workflows 23 & 24

---

## 1. Bounded Capacitor Haptics & Independent User Preference

- **Independent Preference:** Added `hapticsEnabled?: boolean` (default `true`) to `UserPreferences` (`ludo-arena-prefs`) and exposed **Haptic feedback: On / Off** in Game Settings (`app.html`), decoupled from **Sound effects: On / Muted** so players can mute audio while keeping tactile haptics (or disable haptics while keeping audio).
- **Tactile Event Mapping (`@capacitor/haptics`):**
  - Primary tap, dice roll (`DICE_ROLL`), and token hop landing (`TOKEN_LANDING`) -> `ImpactStyle.Light` (`90 ms` cooldown throttle prevents rapid multi-step hops from vibrating every frame).
  - Dice landing (`DICE_LANDING`) -> `ImpactStyle.Medium`.
  - Opponent capture (`CAPTURE`) -> `ImpactStyle.Heavy`.
  - Token reaching home (`TOKEN_FINISH`) & match victory (`VICTORY`) -> `NotificationType.Success`.
- **Fault Isolation:** All native haptic and Web Audio calls are wrapped in `try/catch` / `.catch(() => undefined)`; missing vibration hardware or audio focus changes never interrupt gameplay, and `AudioContext` suspends/cancels oscillators immediately on app backgrounding or session cancellation.
