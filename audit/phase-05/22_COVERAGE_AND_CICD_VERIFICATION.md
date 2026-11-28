# 22 — Code Coverage, Dependency Security & CI/CD Verification (`Section 7 & 8`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Raw Evidence:** `audit/phase-05/evidence/coverage/ng-test-coverage-after.txt`, `audit/phase-05/evidence/coverage/coverage-summary.json`, `audit/phase-05/evidence/build/npm-audit-prod.json`, `audit/phase-05/evidence/build/npm-audit-all.json`

---

## 1. V8 Code Coverage Verification (`54` Suites / `186` Tests)

| Coverage Scope | Phase 04 Baseline | Phase 05 Target | **Phase 05 Measured** | Status |
|---|---:|---:|---:|---|
| **All Files — Statements** | `93.72%` | `>= 94.00%` | **`94.87%`** (`6,019 / 6,344`) | **PASS** |
| **All Files — Branches** | `89.35%` | `>= 90.00%` | **`90.02%`** (`3,772 / 4,190`) | **PASS** |
| **All Files — Functions** | `92.83%` | `>= 93.00%` | **`94.78%`** (`764 / 806`) | **PASS** |
| **All Files — Lines** | `95.11%` | `>= 95.00%` | **`96.02%`** (`5,163 / 5,377`) | **PASS** |
| `game-engine.ts` — Lines | `95.91%` | `>= 95.00%` | **`95.91%`** (`100.00%` funcs) | **PASS** |
| `board-geometry.ts` — Lines | `96.15%` | `>= 95.00%` | **`100.00%`** (`97.10%` branches) | **PASS** |
| `app/core/animation` — Lines | `97.50%` | `>= 95.00%` | **`97.50%`** | **PASS** |
| `app/core/persistence` — Lines | `96.32%` | `>= 95.00%` | **`96.32%`** | **PASS** |
| `game-save-migrator.ts` — Lines | `100.00%` | `100.00%` | **`100.00%`** (`100.00%` branches) | **PASS** |
| Critical UI (`app.html` / `player-panel` / `token` / `winner` / `accessible-dialog` / `pwa-install`) — Lines | `96.44% / 93.34% / —` | `>= 95.00%` | **`98.08% / 100.00% / 100.00% / 100.00% / 95.94% / 100.00%`** | **PASS** |

---

## 2. Build, TypeScript, Dependency Audit & CI Gate Status

- `npx tsc --noEmit -p tsconfig.app.json`: **`0` errors**
- `npx tsc --noEmit -p tsconfig.spec.json`: **`0` errors**
- `npm run build`: **`0` errors, `0` warnings** (`439.26 kB` raw / `110.04 kB` transfer)
- `npm audit --omit=dev --json`: **`0` runtime production vulnerabilities** (`REC-028`'s 16 dev-only `@angular/cli` transitive advisories remain openly tracked for Phase 08).
- **CI/CD Distinction:** `.github/workflows/ci.yml` blocks on full test, coverage, typecheck, and production build gates locally verified on Windows `x64`; remote GitHub Actions execution remains unexecuted in this session because pushing to `origin` is withheld per governance Rule #8.
