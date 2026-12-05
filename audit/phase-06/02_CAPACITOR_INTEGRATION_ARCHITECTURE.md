# 02 — Capacitor Integration Architecture (`P06.1`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Key Files:** `capacitor.config.ts`, `scripts/android/android-workflow.mjs`, `package.json`, `android/`

---

## 1. Capacitor Configuration & Local WebView Trust Boundary

- **Application Identity:** `appId: 'com.smvmsoftware.ludoarena'`, `appName: 'Ludo Arena'` *(provisional until Play Console registration)*.
- **Verified Asset Directory:** `webDir: 'dist/ludo-arena/browser'` (verified to contain compiled `index.html`, hashed JS/CSS chunks, lazy AI chunks, and all 13 original SVGs).
- **Local Origin & Zero Remote Dependency:**
  - `server.androidScheme: 'https'`, `server.hostname: 'localhost'`, `server.cleartext: false`, `server.allowNavigation: ['localhost']`.
  - `server.url` is intentionally omitted so production Android builds **never** depend on a remote website or dev server.
  - `android.allowMixedContent: false` and `android.webContentsDebuggingEnabled: false` (debug builds enable WebView DevTools strictly via `BuildConfig.DEBUG` in `MainActivity.java`).

## 2. Reproducible Cross-Platform Build Workflow (`package.json`)

All Android packaging scripts (`android:sync`, `android:open`, `android:run`, `android:build:debug`, `android:build:release`, `android:bundle`) route through `scripts/android/android-workflow.mjs`, which:
1. Automatically resolves `JAVA_HOME` (JDK 21) and `ANDROID_HOME` and generates gitignored `android/local.properties`.
2. Always executes a fresh `npm run build` (`ng build`) prior to `npx cap sync android`, guaranteeing stale JavaScript is never packaged into an APK or AAB.
