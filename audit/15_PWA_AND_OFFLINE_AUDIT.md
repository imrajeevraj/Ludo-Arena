# 15 — PWA and Offline Verification

- **Verification ID:** `VER-PWA-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:** `public/manifest.webmanifest`, `public/icons/ludo-arena.svg`, `ngsw-config.json`, `angular.json`, `src/app/app.config.ts`, `src/index.html`
- **Runtime Test Target:** Production build (`http://127.0.0.1:4310`) in Chrome `158.0.8127.37`
- **Evidence Files:**
  - `audit/evidence/pwa/ngsw-generated.json`
  - `audit/evidence/pwa/pwa-runtime-verification.json`
- **Overall Verdict:** `PARTIAL` — Service Worker registration, application-shell prefetching, true offline reload, and offline gameplay **all passed live verification**, **but SVG-only manifest icons (`REC-025`) limit cross-platform PWA installation on iOS Safari and Android WebAPK.**

---

## 1. Web App Manifest & Asset Configuration Audit

| Property | Configured Value (`public/manifest.webmanifest`) | Status | Audit Finding |
|---|---|---|---|
| `name` / `short_name` | `"Ludo Arena"` / `"Ludo Arena"` | PASS | Clear, concise branding |
| `display` | `"standalone"` | PASS | Launches without browser URL chrome |
| `start_url` / `scope` | `"./"` / `"./"` | PASS | Relative paths support root or subdirectory hosting |
| `theme_color` / `background_color` | `"#172033"` / `"#edf3fc"` | PASS | Matches `<meta name="theme-color" content="#172033">` in `src/index.html:8` |
| `id` / `description` / `categories` | *(omitted)* | LOW | Adding stable `"id": "/"` and `"description"` improves desktop/mobile install prompts |
| **`icons` (`REC-025`)** | `[{ "src": "icons/ludo-arena.svg", "sizes": "any", "type": "image/svg+xml", "purpose": "any" }]` | **PARTIAL (`CONFIRMED` Gap)** | **No raster PNG icons (`192×192`, `512×512`) and no `"purpose": "maskable"` icon exist.** Furthermore, `src/index.html:11` points `<link rel="apple-touch-icon" href="icons/ludo-arena.svg">` to an SVG, which iOS/iPadOS Safari ignores when adding to Home Screen (requires `180×180` opaque PNG). Android WebAPK generation also requires `192×192` and `512×512` PNGs plus a dedicated full-bleed maskable icon (since `ludo-arena.svg` has `rx="112"` rounded corners). |

---

## 2. Service Worker & True Offline Runtime Verification

Verified live against `http://127.0.0.1:4310` (`audit/evidence/pwa/pwa-runtime-verification.json`):

1. **Registration (`PASS`):**
   - `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' })` (`src/app/app.config.ts:10-13`) registered `http://127.0.0.1:4310/ngsw-worker.js` with `activeState = "activated"` and `scope = "http://127.0.0.1:4310/"`.
2. **Cache Storage Population (`PASS`):**
   - `ngsw:/:...:assets:app:cache` (`installMode: "prefetch"`) cached `/index.html`, `/main-3U535OGN.js`, `/styles-RF2LNZKS.css`, and `/manifest.webmanifest` immediately on initial load.
   - `ngsw:/:...:assets:assets:cache` (`installMode: "lazy"`, `updateMode: "prefetch"`) cached `/icons/ludo-arena.svg` and `/icons/ludo-pattern.svg`.
   - Note: `ngsw-config.json:10` includes `"/index.csr.html"`, which does not exist in non-SSR builds; Angular SW stripped it cleanly at build time, though removing the dead entry from `ngsw-config.json` is recommended. Moving `/icons/*.svg` from `lazy` to `prefetch` is also recommended so visiting Home offline before ever opening `.game-screen` guarantees `ludo-pattern.svg` is already prefetched!
3. **True Offline Startup & Gameplay (`PASS`):**
   - With Playwright network emulation set to `context.setOffline(true)` (complete network disconnect), executing `page.reload()` succeeded (`offlineReloadSucceeded: true`), rendered `Ludo Arena`, navigated to Setup, and started an active 4-player board match (`offlineGameplaySucceeded: true`) with zero errors.
4. **Update & Stale-Cache Lifecycle Note (`LOW`):**
   - `SwUpdate` is not injected in `App` (`src/app/app.ts`) to notify users when a new version is downloaded (`versionUpdates`), relying on standard next-reload activation; acceptable for single-page casual play, though adding an optional `"Update available — Reload"` banner in Phase 05/08 will improve version transitions.
