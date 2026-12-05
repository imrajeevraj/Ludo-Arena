# 16 — CI/CD Pipeline & Production Build Verification (`P02.10 §3–4`)

- **Work Package:** `P02.10 §3–4 — Build Verification & CI/CD Remediation`
- **Modified Files:**
  - `.github/workflows/ci.yml`
  - `vitest-base.config.ts`
- **Evidence Files:**
  - `audit/phase-02/evidence/build/npm-run-build.txt`
  - `audit/phase-02/evidence/after/tsc-app.txt`
  - `audit/phase-02/evidence/after/tsc-spec.txt`
  - `audit/phase-02/evidence/after/full-test-suite.txt`
  - `audit/phase-02/evidence/coverage/v8-coverage-full-suite.txt`

---

## 1. CI/CD Promotion to Complete Unfiltered Blocking Gate (`P02.10 §4`)

In Phase 01, `.github/workflows/ci.yml` ran two test steps:
1. A blocking Phase 01 acceptance gate with `--exclude="src/tests/regression/persistence/persistence-integrity.regression.spec.ts"`.
2. A secondary `set +e` step that ran the regression suite while tolerating the `5` deferred Phase 02 persistence RED tests (`REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018`).

With all 5 Phase 02 persistence defects **100% `RESOLVED`**, `.github/workflows/ci.yml` has been upgraded to a single, strict, **zero-exclusion blocking CI gate**:
- **Minimal Permissions Preserved:** `permissions: { contents: read }`.
- **Reproducible Dependencies:** `npm ci` on Node.js `20.20.0`.
- **Strict TypeScript Gates:**
  - `npx tsc --noEmit -p tsconfig.app.json` (blocking, `0` errors)
  - `npx tsc --noEmit -p tsconfig.spec.json` (blocking, `0` errors)
- **Complete Blocking Test & V8 Coverage Gate:**
  - `npx ng test --watch=false --coverage | tee full-test-suite-report.txt`
  - **Zero `--exclude` flags** and **zero `set +e` / `continue-on-error` allowances on test steps**.
- **Production Build & Service Worker Gate:**
  - `npx ng build --configuration production`
- **Artifact Retention:** Uploads `dist/ludo-arena/`, `coverage/ludo-arena/` (including machine-readable `coverage-summary.json`), `full-test-suite-report.txt`, and `npm-audit-ci.json`.

---

## 2. Deterministic Test Runner Configuration (`vitest-base.config.ts`)

Per `@angular/build:unit-test` (`runnerConfig: true` in `angular.json`), `vitest-base.config.ts` bounds worker concurrency (`maxWorkers: 3`, `testTimeout: 30000`, `hookTimeout: 30000`) so expanding the suite from `14` to `24` test files executes in **`9.54s`** without JSDOM worker CPU starvation on 2-vCPU/4-vCPU CI runners or developer workstations.

---

## 3. Production Build & Service Worker Integrity (`P02.10 §3`)

| Build Metric | Phase 01 Baseline | Phase 02 Actual | Budget / Status |
|---|---:|---:|---|
| `npm run build` exit code | `0` | **`0`** | **PASS (`0` errors, `0` warnings)** |
| `main` JS bundle (raw / transfer) | `389.27 kB` / `97.15 kB` | **`441.48 kB` / `107.14 kB`** | Includes storage adapters, V1->V2 migrator, V2 validator, preferences, session store & facade |
| `styles` CSS bundle (raw / transfer) | `21.68 kB` / `4.74 kB` | **`21.68 kB` / `4.74 kB`** | Unchanged global stylesheet size |
| **Initial Total (raw / transfer)** | **`410.95 kB` / `101.89 kB`** | **`463.15 kB` / `111.88 kB`** | **PASS (`< 500 kB` warning / `< 1 MB` error budget)** |
| New runtime dependencies added | `0` | **`0`** | **PASS (`package.json` dependencies unchanged)** |
| Angular Service Worker (`ngsw.json`) | Generated in `dist/ludo-arena/browser/` | **Generated & verified** | **PASS** |
