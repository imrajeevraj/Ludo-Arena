# 26 — Phase 06 Implementation Handoff: Native Android Application & Capacitor Integration (`Section 14`)

- **Organization:** SMVM Software | **Project:** Ludo Arena
- **Target Phase:** **Phase 06 — Native Android Application & Capacitor Integration**
- **Primary Defect Target:** **`REC-032`** (High — Native Android / Capacitor scaffolding & mobile OS lifecycle bridges)
- **Provisional Application Identifier:** `com.smvmsoftware.ludoarena` *(keep provisional until confirmed during Phase 06 kickoff)*
- **Prerequisite Baseline:** `feature/phase-05-premium-ui-ux` (`91.95%` verified completion, `439.26 kB` initial bundle, `0 px` overflow across 14 viewports, `viewport-fit=cover` + `env(safe-area-inset-*)` CSS tokens already wired).

---

## 1. Angular Production Build & Capacitor Feasibility

1. **Web Asset Directory (`webDir`):** Angular's `@angular/build:application` builder outputs static client assets to `dist/ludo-arena/browser`. `capacitor.config.ts` must set `webDir: 'dist/ludo-arena/browser'` and `server.androidScheme: 'https'`.
2. **Service Worker Strategy on Native Android:** Disable Angular Service Worker (`ngsw-worker.js`) when running inside Capacitor's local `https://localhost` WebView (`Capacitor.isNativePlatform()`), as assets are already bundled locally inside the APK/AAB and `ngsw` caching can delay native app updates.
3. **Bundle Footprint Suitability:** At `439.26 kB` raw JS+CSS + `~11.5 kB` SVG assets (`0` external CDN requests, offline system fonts), Ludo Arena boots near-instantaneously in Android System WebView.

---

## 2. Android Platform, SDK, Android Studio & Gradle Requirements

- **Minimum / Target SDK:** `minSdkVersion = 24` (Android 7.0+, WebView Chromium ES2022+ support), `compileSdkVersion = 35` / `targetSdkVersion = 35` (Android 15 edge-to-edge compliance).
- **Toolchain Prerequisites:** JDK `21` (required by Capacitor 7 / Android Gradle Plugin `8.7+`), Android Studio Ladybug+, Gradle `8.10+`, Android SDK Command-Line Tools & Platform-Tools (`adb`).
- **Environment Check Requirement:** Verify `java -version`, `ANDROID_HOME` / `ANDROID_SDK_ROOT`, and `sdkmanager` availability at `P06.0` before claiming APK/AAB compilation; if Android SDK is absent on the host, document exact build blockers honestly without fabricating APK binaries.

---

## 3. Native Storage Adapter & Browser Persistence Migration

- **Existing Seam (`Phase 02`):** `src/app/core/persistence/storage-adapter.ts` (`PRIMARY_STORAGE_ADAPTER`) and `ResilientStorageAdapter` were designed for drop-in native storage backing.
- **Native Implementation Plan:**
  - Implement `CapacitorPreferencesStorageAdapter` backed by `@capacitor/preferences` (or an initialized synchronous cache hydrated at `APP_INITIALIZER` before `App.ngOnInit` runs, flushing writes asynchronously to Android `SharedPreferences` while keeping synchronous read parity with `StorageAdapter`).
  - **One-Time WebView `localStorage` Migration:** On first native boot, if `SharedPreferences` has no `ludo-arena-save` / `ludo-arena-prefs` entry but WebView `window.localStorage` contains valid V1/V2 data, migrate and validate through `migratePersistedGame` before switching authoritative reads to native preferences.

---

## 4. Android Lifecycle, Hardware Back Button, Audio & Haptics

1. **OS Lifecycle (`@capacitor/app` `appStateChange` & `pause`/`resume`):**
   - On `isActive === false`: invoke `App`'s background checkpoint path (`turnManager.cancelBotSchedule()`, `aiDecisionService.cancelActiveSearch('APP_PAUSED')`, `coordinator.handleVisibilityHidden()`, `audio.suspendForBackground()`, `sessionFacade.saveCheckpoint(...)`).
   - On `isActive === true`: invoke `audio.resumeFromForeground()` and resume active session cleanly.
2. **Hardware Back Button (`backButton` listener):**
   - Priority 1: If any modal (`showRules`, `showSettings`, `showReplaceSaveConfirm`, `pendingConfirmAction`, or `WinnerCelebrationComponent`) is open -> dismiss top modal (`closeModal()`).
   - Priority 2: If `screen === 'game'` -> save checkpoint & return to `home` (`backHome()`).
   - Priority 3: If `screen === 'setup'` -> non-destructively return to `home` (`backHome()`).
   - Priority 4: If `screen === 'home'` -> show exit confirmation or call `App.minimizeApp()` / `exitApp()`.
3. **Display Cutouts, Safe-Area Insets, Status/Navigation Bars & Orientation:**
   - Phase 05 already wired `viewport-fit=cover` and `--safe-top/right/bottom/left: env(safe-area-inset-*, 0px)` plus both Portrait and 3-column Landscape (`844×390`, `568×320`) layouts (`0 px` overflow).
   - Configure Android 15 edge-to-edge window insets + `@capacitor/status-bar` dark style (`#0C1528` matching Midnight Arena) and optional immersive mode toggle during active board gameplay.
4. **Native Haptics (`@capacitor/haptics`):**
   - Implement `CapacitorHapticProvider` implementing Phase 04's `HapticProvider` interface (`src/app/core/animation/animation-quality.service.ts:13`) and register via `animationQuality.setHapticProvider(...)` — mapping `DICE_ROLL` -> `ImpactStyle.Light`, `TOKEN_LANDING` -> `ImpactStyle.Light`, `CAPTURE` -> `ImpactStyle.Heavy`, `VICTORY` -> `NotificationType.Success`.
5. **Native Icons & Splash Screen (`@capacitor/splash-screen`):**
   - Export Android Adaptive Launcher Icons (`mipmap-anydpi-v26/ic_launcher.xml` foreground + `#0C1528` background) from `public/assets/pwa/icon-maskable.svg`, and configure Android 12+ SplashScreen API (`#0C1528` background + centered Ludo Arena crest).

---

## 5. Signing, Build Outputs, Physical Device QA & Play Store Prerequisites

- **Build Targets:** Debug APK (`./gradlew assembleDebug`) for sideload/emulator QA and Release Android App Bundle (`./gradlew bundleRelease`) with R8/ProGuard verification.
- **Secure Key Management:** Load signing keystore path/passwords strictly from environment variables (`LUDO_UPLOAD_STORE_FILE`, `LUDO_UPLOAD_KEY_ALIAS`, etc.) — **never commit `.jks` / `.keystore` files or credentials to git**.
- **Physical Device & Emulator Verification:** Verify cold start, offline airplane-mode gameplay, orientation rotation mid-animation, incoming-call/lock-screen interruption, back-button stack, memory footprint, and 60/120Hz frame pacing on actual Android hardware/emulator before closing `REC-032`.
- **Play Store Readiness:** Privacy policy declaration (100% offline local data, zero third-party ad/analytics trackers), content rating questionnaire (Everyone — traditional board game), Data Safety form, and store listing screenshots.
