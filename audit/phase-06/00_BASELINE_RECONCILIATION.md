# 00 — Phase 05 Baseline Reconciliation (`P06.0`)

- **Organization:** SMVM Software | **Project:** Ludo Arena (`https://github.com/imrajeevraj/Ludo-Arena.git`)
- **Baseline Branch:** `feature/phase-05-premium-ui-ux` @ `48efc356c1dd2c325230bca47c23c28b415217d1` (`main` @ `efbc038009f891fa463a60f184ae7afaa676abb5` untouched)
- **Active Phase 06 Branch:** `feature/phase-06-native-android`
- **Raw Evidence:** `audit/phase-06/evidence/before/ng-test-coverage-before.txt`, `audit/phase-06/evidence/before/npm-run-build-before.txt`, `audit/phase-06/evidence/before/coverage-summary-before.json`

---

## 1. Reconciled Phase 05 Baseline Table

The Phase 05 scorecard and defect count are historical. The build and coverage logs in evidence/before independently record the baseline test and bundle measurements.

| Metric | Reported Phase 05 | Re-Measured at `P06.0` | Reconciliation |
|---|---:|---:|---|
| Verified completion | `91.95%` | `91.95%` | **EXACT MATCH** |
| Critical / Active defects | `0` / `3` | `0` / `3` (`REC-032`, `REC-028`, `REC-031`) | **EXACT MATCH** |
| Automated test suites / tests | `54` / `186` | **`54 / 54` suites, `186 / 186` tests** | **EXACT MATCH** |
| V8 Coverage (Stmts / Branch / Funcs / Lines) | `94.87 / 90.02 / 94.78 / 96.02%` | **`94.87 / 90.02 / 94.78 / 96.02%`** | **EXACT MATCH** |
| Production initial bundle (Raw / Transfer) | `439.26 kB` / `110.04 kB` | **`439.26 kB` / `110.04 kB`** (`0` warnings) | **EXACT MATCH** |
| Angular output path (`webDir`) | `dist/ludo-arena/browser` | Verified (`index.html`, JS/CSS, 13 SVGs, icons) | **VERIFIED** |
| Primary Phase 06 Defect Target | `REC-032` (High) | Zero `android/` or `capacitor.config.ts` at baseline | **CONFIRMED** |
