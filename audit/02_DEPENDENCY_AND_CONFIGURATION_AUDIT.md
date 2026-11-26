# 02 — Dependency and Configuration Audit

- **Verification ID:** `VER-DEP-001`
- **Timestamp:** `2026-11-26T01:21:28+05:30`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Evidence Directory:** `audit/evidence/dependencies/`
- **Status:** `PASS` (with documented configuration findings)

---

## 1. Dependency Installation & Lockfile Consistency

| Check | Command | Exit Code | Evidence File | Result |
|---|---|---:|---|---|
| Initial `npm ci` (with live `ng serve` lock) | `npm ci` | `-4048` (`EPERM`) | `audit/evidence/dependencies/npm-ci-attempt1-eperm.txt`, `npm-ci-attempt2-lmdb-eperm.txt` | Blocked only by Windows NTFS file handle held by pre-existing `ng serve` (PID `15784`) on `esbuild.exe` / `@lmdb/lmdb-win32-x64/node.napi.node` |
| Lockfile-preserving reconciliation | `npm install` | `0` | `audit/evidence/dependencies/npm-install-recovery.txt` | Restored all 491 packages; `git diff package-lock.json` confirmed **zero lockfile changes** at baseline |
| `npm ci` lockfile validation | `npm ci --dry-run` | `0` | `audit/evidence/dependencies/npm-ci-dry-run.txt` | `up to date in 728ms` — `package.json` and `package-lock.json` (`lockfileVersion: 3`) are 100% consistent |
| Direct dependency tree check | `npm ls --depth=0` | `0` | `audit/evidence/dependencies/npm-ls-depth0.txt` | Zero unmet, invalid, or extraneous packages |

### Phase 00 Test-Only Tooling Additions

Per P00.4 and Section 8, two test/audit-only `devDependencies` were added on branch `audit/phase-00-baseline` **after** capturing Baseline A:

1. `@vitest/coverage-v8@^4.1.12` — required by `@angular/build:unit-test --coverage` (`audit/evidence/coverage/baseline-a-coverage-attempt.txt`).
2. `playwright-core@^1.58.2` — headless Chrome driver used by `audit/scripts/run-browser-audit.mjs` (`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, uses local `chrome.exe`).

No production runtime dependencies were added, upgraded, or modified.

---

## 2. Direct Dependencies & Version Alignment

| Package | Declared Spec (`package.json`) | Resolved Version (`npm ls`) | Scope | Audit Notes |
|---|---|---|---|---|
| `@angular/common` | `^21.1.0` | `21.2.26` | `dependencies` | Aligned (`21.2.26`) |
| `@angular/compiler` | `^21.1.0` | `21.2.26` | `dependencies` | Aligned (`21.2.26`) |
| `@angular/core` | `^21.1.0` | `21.2.26` | `dependencies` | Aligned (`21.2.26`) |
| `@angular/forms` | `^21.1.0` | `21.2.26` | `dependencies` | Used (`FormsModule` in `App`) |
| `@angular/platform-browser` | `^21.1.0` | `21.2.26` | `dependencies` | Aligned (`21.2.26`) |
| `@angular/router` | `^21.1.0` | `21.2.26` | `dependencies` | **Unused in practice** — `provideRouter(routes)` registers an empty `routes = []` (`src/app/app.routes.ts:3`), and `<router-outlet>` is never rendered |
| `@angular/service-worker` | `^21.1.0` | `21.2.26` | `dependencies` | Active in production builds (`!isDevMode()`) |
| `tailwindcss` | `^4.3.5` | `4.3.5` | `dependencies` | Build-time CSS tool placed in `dependencies` instead of `devDependencies`; furthermore, **zero Tailwind utility classes** (other than `.sr-only`, which is also manually defined in `app.css:79`) are used in templates |
| `@tailwindcss/postcss` | `^4.3.5` | `4.3.5` | `dependencies` | Build-time PostCSS plugin placed in `dependencies` instead of `devDependencies` |
| `rxjs` | `~7.8.0` | `7.8.2` | `dependencies` | Required peer of `@angular/core` |
| `tslib` | `^2.3.0` | `2.9.1` | `dependencies` | Required TypeScript runtime helpers (`importHelpers: true`) |
| `@angular/build` | `^21.1.2` | `21.2.30` | `devDependencies` | Aligned with `@angular/cli@21.2.30` |
| `@angular/cli` | `^21.1.2` | `21.2.30` | `devDependencies` | Aligned |
| `@angular/compiler-cli` | `^21.1.0` | `21.2.26` | `devDependencies` | Aligned with `@angular/core@21.2.26` |
| `typescript` | `~5.9.2` | `5.9.3` | `devDependencies` | Compatible with Angular 21.2 |
| `vitest` | `^4.0.8` | `4.1.12` | `devDependencies` | Executed via `@angular/build:unit-test` |
| `jsdom` | `^27.1.0` | `27.4.0` | `devDependencies` | DOM environment for Vitest |

---

## 3. Configuration File Audit

### 3.1 `tsconfig.json`, `tsconfig.app.json`, `tsconfig.spec.json`
- **Strictness (`PASS`):** `strict: true`, `noImplicitOverride: true`, `noPropertyAccessFromIndexSignature: true`, `noImplicitReturns: true`, `noFallthroughCasesInSwitch: true`, `isolatedModules: true`, `strictInjectionParameters: true`, `strictInputAccessModifiers: true`, and `strictTemplates: true` are all enabled (`tsconfig.json:6-23`).
- **Target (`PASS`):** `"target": "ES2022"`, `"module": "preserve"`.
- **Spec Discovery (`PASS`):** `tsconfig.spec.json` includes `"src/**/*.d.ts"` and `"src/**/*.spec.ts"` with `"types": ["vitest/globals"]`.

### 3.2 `angular.json`
- **Builder (`PASS`):** Uses modern esbuild-based `@angular/build:application` (`angular.json:18`) and `@angular/build:unit-test` (`angular.json:70`, defaulting to Vitest + jsdom).
- **Production Budgets (`PASS`):**
  - `initial`: warning at `500kB`, error at `1MB` (actual production initial bundle is `396.82 kB` raw / `99.20 kB` transfer).
  - `anyComponentStyle`: warning at `10.75kB`, error at `12kB` (`app.css` is ~7.5 kB, `ludo-board.component.css` is ~5.2 kB — note that the default 4kB/8kB budget was previously raised to `10.75kB`/`12kB` to accommodate `app.css`).
- **Analytics UUID (`LOW`):** `angular.json:6` commits a CLI analytics UUID (`9a0bd89e-2a1d-4990-a369-9de662d5b520`); should be set to `false` for deterministic CI environments.
- **CSP Configuration (`MEDIUM`):** Does not configure `"security": { "autoCsp": true }` or disable inline critical CSS (`inlineCritical`), causing production `index.html` to emit an inline `<style>` block and `onload="this.media='all'"` event attribute (`dist/ludo-arena/browser/index.html:13`).

### 3.3 Tailwind CSS v4 & PostCSS (`src/styles.css`)
- Although no `.postcssrc.json` file exists, `@angular/build@21.2.30` natively detects `@tailwindcss/postcss` when `@import "tailwindcss";` is present in `src/styles.css:1`, emitting `@layer theme,base,components,utilities` into `styles-RF2LNZKS.css` (`21.68 kB` raw).
- However, all component styling is handwritten custom CSS (`app.css`, `ludo-board.component.css`, `player-panel.component.css`, and inline `styles` arrays). Tailwind contributes only its Preflight base reset while adding ~14 kB of unused theme CSS variables.

### 3.4 `ngsw-config.json` & `src/app/app.config.ts`
- `ngsw-config.json:10` lists `"/index.csr.html"` alongside `"/index.html"`. Because SSR/prerendering is not enabled, `index.csr.html` is never emitted; `@angular/service-worker` safely omits it from `dist/ludo-arena/browser/ngsw.json`, caching `/index.html`, `/main-3U535OGN.js`, `/styles-RF2LNZKS.css`, and `/manifest.webmanifest` under `prefetch` and `/icons/*.svg` under `lazy`.
- `app.config.ts:8` omits explicit `provideZonelessChangeDetection()` (Angular 21 defaults to zoneless when `zone.js` is absent from `package.json` and `angular.json` polyfills — verified working via `ChangeDetectionStrategy.OnPush` and signals, though `App` relies on a manual `revision` counter signal to trigger template updates on mutable `GameEngine` fields).

### 3.5 `.gitignore`
- Properly ignores `/dist`, `/node_modules`, `/.angular/cache`, and `/coverage`.
- Should be updated in Phase 01/09 to ensure temporary local playwright/simulation caches (if any) remain excluded while `audit/` evidence is intentionally tracked on the audit branch.
