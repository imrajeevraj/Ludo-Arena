# 12 — Offline WebView Asset Packaging & Service-Worker Separation (`P06.9`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `src/app/app.config.ts`, `PlatformPwaIsolationService` (`src/app/core/platform/pwa/platform-pwa-isolation.service.ts`), `PwaInstallService`
- **Verification:** `platform-pwa-isolation.spec.ts`, `verify-android-artifacts.mjs`, Android Emulator Workflows 2, 8, 27

---

## 1. 100% Local Asset Packaging & Airplane-Mode Readiness

- Every Angular JS chunk (including lazy-loaded `Hard` AI lookahead and worker chunks), CSS stylesheet, dice visual, rule guide, and all 13 original SVG assets are packaged inside `assets/public/` of the APK/AAB and served locally by Capacitor's `WebViewAssetLoader` over `https://localhost` with **zero remote network requests**.

## 2. Platform-Aware Service-Worker Separation

- **Web / PWA Preserved:** `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() && !isNativeAndroidRuntime() })` keeps the Angular Service Worker enabled on production browser/PWA deployments.
- **Native Android Isolated:** Inside the native APK (`isNativeAndroidRuntime() === true`), Service Worker registration is disabled at bootstrap, `PlatformPwaIsolationService.enforceNativeServiceWorkerCleanup()` unregisters any stray registrations, and `PwaInstallService` suppresses browser install prompts (`showInstallAction() === false`), ensuring in-place APK upgrades (`versionCode 1 -> 2`) immediately serve updated packaged assets without stale SW cache interference.
