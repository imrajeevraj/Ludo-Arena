# 09 — Edge-to-Edge Display, Safe-Area Insets & Immersive Gameplay (`P06.6`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `MainActivity.java`, `DurableCheckpointPlugin.java`, `SystemUiService` (`src/app/core/platform/system-ui/system-ui.service.ts`), `src/styles.css`
- **Verification:** `android-insets.spec.ts`, Android Emulator Workflows 16, 17, 29 (`1080×2400`, `2400×1080`, `720×1600`, `2560×1600`)

---

## 1. Zero-Double-Application Safe-Area Inset Architecture

Android 15 and Android 16 (`targetSdkVersion = 36`) enforce edge-to-edge rendering (`WindowCompat.setDecorFitsSystemWindows(window, false)`). To prevent camera cutouts, status bars, or 3-button/gesture navigation bars from overlapping `.home-topbar`, `.game-topbar`, or `.game-footer` — while **never double-applying insets**:
1. `MainActivity.java` attaches `ViewCompat.setOnApplyWindowInsetsListener` to the WebView, measuring `WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()` in physical pixels, dividing by display density (`dp`), and writing `--native-safe-top/right/bottom/left` onto `document.documentElement` while returning `WindowInsetsCompat.CONSUMED` (`0 px` native padding on the WebView container).
2. `src/styles.css` defines `--safe-top: max(env(safe-area-inset-top, 0px), var(--native-safe-top, 0px))` (and `right/bottom/left`). If WebView reports `env(safe-area-inset-*) = 0px`, `--native-safe-*` supplies the exact `dp` inset; if WebView also reports `env(...)`, `max(x, x) = x` prevents double padding.

## 2. Orientation & Optional Immersive Mode

- `android:screenOrientation="unspecified"` and `android:resizeableActivity="true"` support seamless portrait, landscape, tablet, and multi-window layouts (`0 px` horizontal/vertical overflow).
- Pressing the gameplay fullscreen toggle (`⛶`) on Android invokes `WindowInsetsControllerCompat` (`BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`) so system bars hide cleanly while remaining swipe-accessible.
