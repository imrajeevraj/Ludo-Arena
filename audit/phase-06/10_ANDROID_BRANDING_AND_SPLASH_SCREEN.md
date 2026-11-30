# 10 — Android Branding, Adaptive Launcher Icons & Splash Screen (`P06.7`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Generator & Assets:** `scripts/android/generate-android-branding.mjs`, `android/app/src/main/res/`

---

## 1. Adaptive & Legacy Launcher Icon Inventory

Generated deterministically from Ludo Arena's original Phase 05 geometric brand identity (`#0C1528` Midnight Arena field, `#F3C56C` warm-gold crest, and 4 quadrant yards strictly centered inside the `66×66 dp` adaptive safe zone `[24..84]` of the `108×108 dp` viewport):
- **Adaptive Icons (`API 26+`):** `mipmap-anydpi-v26/ic_launcher.xml` & `ic_launcher_round.xml` referencing `@color/ic_launcher_background` (`#0C1528`), `@drawable/ic_launcher_foreground` (vector), and `@drawable/ic_launcher_monochrome` (Android 13+ themed icon vector).
- **Density-Specific Raster Icons:** `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/{ic_launcher.png, ic_launcher_round.png, ic_launcher_foreground.png}` (`48/72/96/144/192 px` legacy + `108/162/216/324/432 px` foreground).

## 2. Android 12+ SplashScreen API & Startup Background

- `AppTheme.NoActionBarLaunch` (`Theme.SplashScreen`) sets `windowSplashScreenBackground = #0C1528`, `windowSplashScreenAnimatedIcon = @drawable/splash_brand_icon`, and `postSplashScreenTheme = @style/AppTheme.NoActionBar` (`android:windowBackground = #0C1528`).
- `capacitor.config.ts` sets `SplashScreen.launchAutoHide: false` and `backgroundColor: '#0C1528'`; `App.finishInitialNativePresentation()` calls `SplashScreen.hide({ fadeOutDuration: 120 })` immediately upon initial hydration with **zero artificial startup delay**.

The launcher screenshot is in evidence/screenshots. A recorded cold launch displayed the branded four-color icon against the dark splash background. The capture then showed a dark background and a light app background during the transition. Android measured 2,296 ms TotalTime in this run. [Splash frame](evidence/screenshots/10-first-launch-frame.png).
