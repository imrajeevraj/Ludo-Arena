# 03 — Platform Abstraction Specification (`P06.2`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implemented Modules (`src/app/core/platform/`):**
  - `platform.models.ts`, `platform.service.ts`, `platform-bootstrap.service.ts`
  - `storage/capacitor-kv.driver.ts`, `storage/native-storage.adapter.ts`
  - `lifecycle/android-lifecycle.service.ts`
  - `navigation/android-back-navigation.service.ts`
  - `system-ui/system-ui.service.ts`
  - `feedback/haptic-feedback.service.ts`
  - `pwa/platform-pwa-isolation.service.ts`
  - `security/android-security-policy.ts`

---

## 1. Clean Domain & Infrastructure Separation

- **100% Platform-Neutral Core Preserved:** `GameEngine`, `DiceProbabilityService`, `AIDecisionService`, `SimulationEngine`, `board-geometry.ts`, `GameSaveValidator`, and `GameSaveMigrator` contain **zero** Capacitor or Android imports (`0` lines modified across core engine, dice, AI, and save schema validators).
- **Runtime Classification (`PlatformService`):** Uses `@capacitor/core`'s `Capacitor.isNativePlatform()` & `Capacitor.getPlatform()` plus `matchMedia('(display-mode: standalone)')` to distinguish `'ANDROID_NATIVE'`, `'PWA'`, and `'WEB'` without relying on user-agent strings.
- **Zero Eager Native Plugin Bloat on Web:** All Capacitor plugins (`@capacitor/app`, `@capacitor/preferences`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`) are dynamically imported (`await import(...)`) only on `ANDROID_NATIVE`, preserving the Web initial bundle well under the `500 kB` budget.
