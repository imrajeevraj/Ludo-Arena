# 21 — Web & PWA Backward Compatibility Verification (`P06.15`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Evidence:** `audit/phase-06/evidence/after/npm-run-build-after.txt`, `src/app/core/platform/pwa/platform-pwa-isolation.spec.ts`

---

## 1. Web Production Bundle & Budget Preservation

| Metric | Phase 05 Baseline | Phase 06 Web Build | Budget / Gate | Status |
|---|---:|---:|---:|---|
| Initial Web Bundle (Raw) | `439.26 kB` | **`471.88 kB`** (`+32.62 kB`) | `< 500.00 kB` (stretch `<= 480 kB`) | **PASS (`28.12 kB` headroom, beats stretch!)** |
| Initial Web Bundle (Transfer) | `110.04 kB` | **`117.90 kB`** (`+7.86 kB`) | `0` warnings / `0` errors | **PASS (`0` warnings, `0` errors)** |
| `angular.json` Budget Modified? | `false` | **`false`** | Never inflate budget | **PASS** |
| Lazy Plugin Code-Splitting | `4` chunks | **`14` lazy chunks** (`127 B`–`8.64 kB`) | Native plugins lazy-loaded | **PASS** |

## 2. Preserved Browser & PWA Capabilities

- On `WEB` and `PWA` (`isNativeAndroidRuntime() === false`), `PRIMARY_STORAGE_ADAPTER` resolves to `BrowserStorageAdapter`, `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() })` remains active, `PwaInstallService` preserves `beforeinstallprompt` and iOS manual guidance, and all `54` historical web/UI/accessibility/engine/AI/animation test suites (`186 / 186` tests) pass without modification.
