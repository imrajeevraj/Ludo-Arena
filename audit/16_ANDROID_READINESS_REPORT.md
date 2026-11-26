# 16 — Native Android Integration Readiness Report

- **Verification ID:** `VER-AND-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Proposed Application Identifier (Provisional):** `com.smvmsoftware.ludoarena`
- **Current Android Readiness Verdict:** **`NOT READY` (0% Native Scaffolding Present; Strong Web-Core Reuse Feasibility via Capacitor)**

---

## 1. Current Repository Android Artifact Inventory

Verified across all tracked and untracked workspace paths (`audit/00_REPOSITORY_INVENTORY.md`):

| Artifact / Configuration | Present in Repository? | Notes |
|---|---|---|
| `android/` native Gradle project | **NO** | Absent |
| `capacitor.config.ts` / `@capacitor/core` | **NO** | Absent from root and `package.json` |
| `AndroidManifest.xml` | **NO** | Absent |
| Gradle Wrapper (`gradlew`, `build.gradle`) | **NO** | Absent |
| Native Launcher Icons (`mipmap-*`, adaptive foreground/background) | **NO** | Only `public/icons/ludo-arena.svg` exists |
| Native Splash Screen (`@capacitor/splash-screen` / Android 12 SplashScreen API) | **NO** | Absent |
| APK / AAB Release Build Configuration | **NO** | Absent |
| Keystore / Signing Configuration | **NO** | Absent (must remain externalized via CI secrets / `keystore.properties` ignored by git) |
| Native Bridge Integrations (Back button, Haptics, Preferences, StatusBar) | **NO** | Uses browser-only APIs (`localStorage`, `navigator.vibrate`, `requestFullscreen`) |

Per Non-Negotiable Rule 13 and P00.14, **no native Android project was created during Phase 00.**

---

## 2. Capacitor Architecture Feasibility Assessment

Retaining 100% of the existing Angular 21 + TypeScript game engine, 3D CSS dice, and SVG board UI inside **Capacitor 7/8** (`androidScheme: 'https'`) is **highly feasible and recommended** over a native rewrite:

1. **Bundle Footprint:** The entire compiled web payload is **`396.82 kB` raw** (`~490 kB` including icons), yielding an estimated signed Android App Bundle (`.aab`) size of **`~3.5–5.5 MB`** (thin WebView wrapper relying on Android System WebView).
2. **ES2022 & CSS Compatibility:** Modern Android System WebView (Chromium 105+ on Android 8.0+ / API 26+) natively supports ES2022, CSS Grid, `aspect-ratio`, CSS 3D transforms (`preserve-3d`, `backface-visibility`), `color-mix()`, `100svh`, and Web Crypto (`crypto.getRandomValues`). *(Note: `color-mix(in srgb, ...)` in `app.css:28` requires Chromium 111+; targeting Android System WebView >= 111 or providing a fallback background color is recommended.)*

---

## 3. Platform Gap Analysis & Technical Risks for Android (Phase 06 Scope)

| Subsystem | Current Web Implementation | Android WebView Behavior & Risk | Required Phase 06 Engineering Action |
|---|---|---|---|
| **Service Worker vs Capacitor** | `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() })` (`app.config.ts:10`) | Angular Service Worker inside Capacitor's local asset server is unnecessary and can serve stale cached bundles across native APK/AAB updates. | Disable `ngsw-worker.js` when `Capacitor.isNativePlatform()` is true; bundle assets locally inside the APK. |
| **Hardware Back Button** | None (`Routes = []`, state variable `screen: 'home' \| 'setup' \| 'game'`) | Pressing Android's system Back button or edge-swipe gesture **immediately exits/minimizes the app** instead of closing modals (`showRules`/`showSettings`) or prompting `"Save & Exit"` from `setup`/`game`! | Integrate `@capacitor/app` `backButton` listener: close open modal -> `setup` to `home` -> confirm exit on `game` -> `App.exitApp()` on `home`. |
| **Display Cutouts & Safe-Area Insets** | `viewport` lacks `viewport-fit=cover`; `.game-topbar` (`padding: 0 12px`) and `.home-topbar` (`top: 20px`) ignore `env(safe-area-inset-*)` | Camera punch-holes, status bars, and gesture navigation bars on edge-to-edge Android 15+ (API 35 enforces edge-to-edge by default!) **will overlap `.game-topbar` buttons and `.game-footer`!** | Add `viewport-fit=cover`, configure `@capacitor/status-bar` / SystemBars, and pad `.app-shell` / `.game-screen` with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`. |
| **Screen Orientation** | Unconstrained; landscape `< 540px` height clips vertically (`REC-021`) | Rotating a phone mid-match shrinks the board to `200px` and overflows vertically by `124px` (`844×390`). | Lock phone orientation to `portrait` in `AndroidManifest.xml` (or implement side-by-side landscape pod layout in Phase 05 before unlocking tablet/landscape). |
| **Fullscreen API** | `document.documentElement.requestFullscreen()` (`app.ts:520`) | WebView does not support DOM Fullscreen API unless custom `WebChromeClient` callbacks are wired, and immersive mode is better handled natively. | Abstract fullscreen behind a `PlatformService` using `@capacitor/status-bar` / Android immersive WindowInsetsController on native Android and hide the web fullscreen button when unsupported. |
| **Web Audio Lifecycle** | `AudioContext` created lazily on user gesture; never suspended on app backgrounding (`game-audio.service.ts:20-33`) | If an all-bot or bot-turn sequence is active when the user presses Home/Overview, `AudioContext` and `setTimeout` ticks can continue briefly or stay stuck `suspended` upon resume. | Hook `@capacitor/app` `appStateChange`: pause bot timers + `context.suspend()` on background (`!isActive`), `context.resume()` + reschedule turn cleanly on foreground. |
| **Haptics** | `navigator.vibrate(...)` (`game-audio.service.ts:111-120`) | `navigator.vibrate` in Android WebView requires `<uses-permission android:name="android.permission.VIBRATE"/>` and lacks crisp native tactile feedback primitives. | Bridge `GameAudioService.triggerHaptic` to `@capacitor/haptics` (`ImpactStyle.Light` / `Medium` / `NotificationType.Success`) with `navigator.vibrate` web fallback. |
| **Persistence Reliability** | `localStorage` (`ludo-arena-save`) | Android WebView `localStorage` persists across normal restarts, **but OS storage pressure or WebView cache clearing can evict it**; also blocked if `domStorageEnabled` is misconfigured. | Introduce asynchronous storage abstraction backed by `@capacitor/preferences` (`SharedPreferences`) on Android and `localStorage` on Web. |
| **Release & Play Store Signing** | None | Google Play requires targetSdk 35+, `.aab` Android App Bundle, Play App Signing, adaptive icons (`108×108dp`), and privacy policy disclosure. | Configure `signingConfigs` reading from environment variables / CI secrets (`KEYSTORE_FILE`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`) in Phase 06/09. |
