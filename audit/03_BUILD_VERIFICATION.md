# 03 — Build Verification

- **Verification ID:** `VER-BLD-001`
- **Timestamp:** `2026-11-26T01:22:00+05:30`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Evidence Directory:** `audit/evidence/build/`
- **Status:** `PASS`

---

## 1. Build & Type-Check Execution Matrix

All five mandatory build and TypeScript compilation commands succeeded with **exit code `0`**, **zero compilation errors**, and **zero build warnings**:

| Command | Exit Code | Wall Duration | Compilation Errors | Warnings | Evidence File |
|---|---:|---:|---:|---:|---|
| `npm run build` | `0` | `4,861 ms` (`3.448 s` bundler) | `0` | `0` | `audit/evidence/build/npm-run-build.txt` |
| `npx tsc --noEmit -p tsconfig.app.json` | `0` | `< 2,500 ms` | `0` | `0` | `audit/evidence/build/tsc-app.txt` |
| `npx tsc --noEmit -p tsconfig.spec.json` (Baseline A) | `0` | `< 2,500 ms` | `0` | `0` | `audit/evidence/build/tsc-spec.txt` |
| `npx tsc --noEmit -p tsconfig.spec.json` (Baseline B) | `0` | `< 3,000 ms` | `0` | `0` | `audit/evidence/tests/tsc-spec-baseline-b.txt` |
| `npx ng build --configuration development` | `0` | `5,223 ms` (`3.397 s` bundler) | `0` | `0` | `audit/evidence/build/ng-build-dev.txt` |
| `npx ng build --configuration production` | `0` | `4,169 ms` (`2.608 s` bundler) | `0` | `0` | `audit/evidence/build/ng-build-prod.txt` |

---

## 2. Production vs. Development Bundle Metrics

### 2.1 Production Bundle (`npx ng build --configuration production`)

| Chunk / Asset | Output Filename | Raw Size | Estimated Transfer (gzip/brotli) | Budget Status |
|---|---|---:|---:|---|
| Application JS (`main`) | `main-3U535OGN.js` | `375.15 kB` (`375,147 B`) | `94.46 kB` | PASS |
| Global Styles (`styles`) | `styles-RF2LNZKS.css` | `21.68 kB` (`21,677 B`) | `4.74 kB` | PASS |
| **Initial Total** | — | **`396.82 kB`** | **`99.20 kB`** | **PASS** (`< 500 kB` warn / `< 1 MB` error) |

### 2.2 Development Bundle (`npx ng build --configuration development`)

| Chunk / Asset | Output Filename | Raw Size | Source Maps |
|---|---|---:|---|
| Application JS (`main`) | `main.js` | `1.74 MB` | Generated (`main.js.map`) |
| Global Styles (`styles`) | `styles.css` | `23.16 kB` | Generated (`styles.css.map`) |
| **Initial Total** | — | **`1.76 MB`** | Enabled (`sourceMap: true`, `optimization: false`) |

---

## 3. Complete Production Output Inventory (`dist/ludo-arena/`)

Verified from `audit/evidence/build/dist-prod-manifest.json`:

| Relative Path | Exact Size (Bytes) | Role |
|---|---:|---|
| `dist/ludo-arena/3rdpartylicenses.txt` | `20,607` | Extracted OSS license attributions |
| `dist/ludo-arena/prerendered-routes.json` | `18` | Empty prerender map (`{"routes":{}}`) |
| `dist/ludo-arena/browser/index.html` | `2,034` | Entry HTML with inlined critical CSS |
| `dist/ludo-arena/browser/main-3U535OGN.js` | `375,147` | Hashed ES2022 application bundle (no prod source map) |
| `dist/ludo-arena/browser/styles-RF2LNZKS.css` | `21,677` | Hashed global stylesheet |
| `dist/ludo-arena/browser/manifest.webmanifest` | `310` | PWA Web App Manifest |
| `dist/ludo-arena/browser/ngsw.json` | `1,560` | Generated Angular Service Worker manifest & SHA-1 hash table |
| `dist/ludo-arena/browser/ngsw-worker.js` | `84,828` | Angular Service Worker runtime |
| `dist/ludo-arena/browser/safety-worker.js` | `785` | Emergency SW unregister worker |
| `dist/ludo-arena/browser/worker-basic.min.js` | `785` | Minimal SW worker |
| `dist/ludo-arena/browser/icons/ludo-arena.svg` | `828` | Vector app icon |
| `dist/ludo-arena/browser/icons/ludo-pattern.svg` | `1,957` | Vector board backdrop pattern |

- **Source Map Configuration:** Disabled in `production` (no `.map` files leaked in `dist/ludo-arena/browser/`); enabled in `development`.
- **Service Worker Generation:** Confirmed (`ngsw.json` + `ngsw-worker.js` generated with SHA-1 integrity hashes for all 6 app/icon files).
- **Production Serving Verification:** Served `dist/ludo-arena/browser` over HTTP at `http://127.0.0.1:4310` via `audit/scripts/serve-prod.mjs`; all assets returned HTTP `200` with zero missing resources or runtime page errors.
