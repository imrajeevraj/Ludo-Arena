# 17 — CI/CD and Release Readiness

- **Verification ID:** `VER-CICD-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Paths:** `.github/workflows/`, `README.md`, `package.json`, `CHANGELOG.md`, `SECURITY.md`, `LICENSE`
- **Current CI/CD & Release Readiness Verdict:** `FAIL` (Baseline Repository Has Zero Automation & Missing Release Governance; Baseline CI Workflow Authored on Audit Branch)

---

## 1. Repository Release & Governance Inventory at `efbc038`

Revalidation confirms the previous audit's observation: at commit `efbc038009f891fa463a60f184ae7afaa676abb5`, the repository had **zero GitHub Actions workflows, zero CI runs, and zero published releases/tags**:

| Artifact / Practice | Status at `efbc038` | Audit Finding |
|---|---|---|
| `.github/workflows/` | **MISSING** | No automated build, type-check, test, coverage, or security pipeline existed |
| `package.json` version | `0.0.0` (`"private": true`) | Placeholder Angular CLI scaffold version; no semantic versioning or release scripts |
| `package.json` CI scripts | Incomplete (`REC-031`) | Only `ng`, `start`, `build`, `watch`, `test` (`ng test`); lacks `test:ci`, `typecheck`, and `lint` scripts |
| `README.md` | PRESENT (`50 lines`) | Accurate high-level overview, except `npm test -- --watch=false` breaks in PowerShell (`REC-031`) and `README.md:37` inaccurately claims captured/home numeric counts are shown on player pods (`REC-030`) |
| `LICENSE` | **MISSING** | All rights reserved by default; SMVM Software must explicitly add proprietary or open-source `LICENSE` header/file before public distribution |
| `CHANGELOG.md` | **MISSING** | Absent |
| `SECURITY.md` | **MISSING** | Absent |
| Branch Protection (`main`) | Unenforced locally / Direct push used for initial upload | `main` should require PR reviews and passing `ci.yml` status checks before Phase 01 merges |

---

## 2. Baseline GitHub Actions CI Workflow Created (`.github/workflows/ci.yml`)

Per P00.15, a least-privilege baseline CI workflow has been authored at `.github/workflows/ci.yml` on branch `audit/phase-00-baseline` (not pushed to `origin` without authorization).

### Pipeline Architecture
```text
Checkout (actions/checkout@v4)
  -> Configure Node.js 20.x + npm cache (actions/setup-node@v4)
  -> Reproducible install (npm ci)
  -> Strict TypeScript verification (tsconfig.app.json + tsconfig.spec.json)
  -> Baseline A unit tests + V8 coverage gate (existing passing tests)
  -> Phase 00 defect regression gate report (uploaded as verification artifact; switches to strict blocking gate as Phase 01 lands)
  -> Production build (npx ng build --configuration production)
  -> Upload dist/, coverage/, and npm-audit verification artifacts (actions/upload-artifact@v4)
```

### Security Hardening Applied in `.github/workflows/ci.yml`
- Top-level `permissions: contents: read` (strict read-only `GITHUB_TOKEN`, zero write/deploy permissions).
- Pinned Node `20` LTS matching `engines.node` (`^20.19.0`) and `npm ci` lockfile enforcement.
- `NG_CLI_ANALYTICS: "false"` environment variable to prevent CLI telemetry prompts or network calls in CI.
- Explicit artifact retention (`retention-days: 14`) and zero public deployment steps.

---

## 3. Release Readiness Prerequisites Before Public Web / Android Launch

1. **Phase 01–02 Blockers Resolved:** All 25 RED acceptance-gate regression tests in `src/tests/regression/**` must pass (`0` failing tests) so CI enforces `npx ng test --watch=false --coverage` across the entire repository without exclusions.
2. **Governance Files Added:** Add `LICENSE` (SMVM Software commercial/OSS terms), `CHANGELOG.md` (`0.1.0-alpha.1` baseline), and `SECURITY.md` vulnerability reporting policy.
3. **Package Scripts Standardized:** Add `"typecheck"`, `"test:ci": "ng test --watch=false --coverage"`, and `"e2e"` scripts to `package.json` and bump version from `0.0.0` to `0.1.0`.
4. **Branch Protection Enabled on GitHub:** Protect `main` with required status checks (`verify` job from `ci.yml`), linear history, and no force-pushes.
