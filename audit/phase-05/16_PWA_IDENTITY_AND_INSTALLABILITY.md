# 16 — PWA Identity, Raster Icons, Installability & Offline Verification (`P05.11` & `REC-025`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Defect Remediated:** `REC-025` (Medium — **`RESOLVED`**)
- **Implementation Files:** `public/manifest.webmanifest`, `src/index.html`, `ngsw-config.json`, `src/app/core/services/pwa-install.service.ts`, `public/icons/*`
- **Verification Evidence:** `audit/phase-05/pwa-verification.json`, `src/app/core/services/pwa-installation.spec.ts`, Browser Workflow 23

---

## 1. Web App Manifest & Cross-Platform Icon Matrix (`REC-025`)

`public/manifest.webmanifest` and `src/index.html` now provide full vector, raster PNG, maskable adaptive, and iOS Home Screen icon coverage:

| File | Declared Sizes | Purpose | Verified HTTP Status | Verified Bitmap Dimensions |
|---|---|---|---:|---:|
| `icons/ludo-arena.svg` | `any` | `any` | `200` | Vector (`512×512` viewBox) |
| `icons/icon-192x192.png` | `192x192` | `any` | `200` | **`192 × 192`** |
| `icons/icon-512x512.png` | `512x512` | `any` | `200` | **`512 × 512`** |
| `icons/icon-maskable-192x192.png` | `192x192` | `maskable` | `200` | **`192 × 192`** (80% safe zone) |
| `icons/icon-maskable-512x512.png` | `512x512` | `maskable` | `200` | **`512 × 512`** (80% safe zone) |
| `icons/apple-touch-icon.png` | `180x180` | iOS `apple-touch-icon` | `200` | **`180 × 180`** |
| `icons/favicon-32x32.png` | `32x32` | Raster favicon | `200` | **`32 × 32`** |

## 2. Platform-Appropriate Installation UX (`PwaInstallService`)

- Captures `beforeinstallprompt` cleanly without unsolicited popups; surfaces `Install App` in `.home-links` only when `showInstallAction()` is true and hides it immediately when running in `standalone` mode or after `appinstalled`.
- Reports installation acceptance only when `userChoice.outcome === 'accepted'`.
- On iOS/iPadOS Safari (where `beforeinstallprompt` is absent), clicking `Install App` surfaces honest manual guidance (*"Tap Share then Add to Home Screen"*).

## 3. True Offline Service Worker Verification (`Workflow 23`)

- Updated `ngsw-config.json` to remove dead `/index.csr.html` and set `installMode: "prefetch"` on both `app` and `assets` groups.
- Live Chromium verification confirmed `ngsw-worker.js` activation, followed by `context.setOffline(true)` full network disconnect, cold `page.reload()`, offline rendering of `ludo-arena-logo.svg` (`naturalWidth > 0`), and offline `Hard` AI match execution (`lazy` AI chunks served from SW cache with `0` errors).
- **First-Visit Limitation:** As with all Service Worker PWAs, a user's very first visit requires network connectivity to download and cache the initial `~110 kB` transfer bundle before offline mode becomes available.
