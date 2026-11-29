# 23 — Web & Android CI/CD Verification (`P06.15`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Workflow Files:** `.github/workflows/ci.yml` (strict web gate preserved), `.github/workflows/android-ci.yml` (dedicated Android build & artifact verification pipeline)

---

## 1. Dedicated Android Verification Pipeline (`android-ci.yml`)

1. **Least-Privilege Permissions:** `permissions: { contents: read }` with **zero signing secrets exposed to pull-request workflows** and **zero automatic store publishing**.
2. **End-to-End Pipeline Stages:**
   - Checkout -> Node.js `20.20.0` + Temurin JDK `21` -> `npm ci` -> `tsc --noEmit` (app & specs) -> complete blocking Vitest + V8 coverage gate -> `npm run android:sync` -> `generate-android-branding.mjs` -> `./gradlew testDebugUnitTest lintDebug` -> `android-workflow.mjs package-all` (`assembleDebug`, `assembleRelease`, `bundleRelease`) -> `SHA256SUMS.txt` checksum validation -> artifact upload.
3. **Honest Governance Distinction:** All pipeline commands were executed and verified locally on this workstation; remote GitHub Actions execution and release governance (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`, Play Console CD) remain tracked under **`REC-031` (Phase 09)**.
