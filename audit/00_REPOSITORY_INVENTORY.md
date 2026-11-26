# 00 — Repository Inventory

- **Project:** Ludo Arena (`ludo-arena`)
- **Organization:** SMVM Software
- **Audit Phase:** Phase 00 — Enterprise-Grade Audit Reconciliation & Baseline Verification
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5` (`efbc038`)
- **Initial Branch Inspected:** `main`
- **Audit Working Branch:** `audit/phase-00-baseline` (branched cleanly from `efbc038009f891fa463a60f184ae7afaa676abb5`)
- **Remote Repository:** `origin` -> `https://github.com/imrajeevraj/Ludo-Arena.git` (fetch/push; no embedded credentials)
- **Inventory Timestamp:** `2026-11-26T01:16:03+05:30`

---

## 1. Git Baseline State

Commands executed prior to any repository modification:

| Command | Recorded Output |
|---|---|
| `git status --short` | *(empty — clean working tree)* |
| `git branch --show-current` | `main` |
| `git rev-parse HEAD` | `efbc038009f891fa463a60f184ae7afaa676abb5` |
| `git log -5 --oneline` | `efbc038 Initial commit: Ludo Arena Angular app` |
| `git remote -v` | `origin https://github.com/imrajeevraj/Ludo-Arena.git (fetch / push)` |

### Comparison Against Previous Audit Reference

The repository at commit `efbc038009f891fa463a60f184ae7afaa676abb5` contains a single squashed initial commit with **55 tracked files**. Inspection of the committed codebase against the previous provisional audit findings reveals that several post-initial-prototype hardening additions are already present in `efbc038`:

1. A dedicated 3D CSS dice component (`src/app/features/game/dice-3d.component.ts`) and animation lifecycle services (`AnimationCoordinatorService`, `DiceAnimationService`, `TokenAnimationService`, `VisualEffectsService`, `TurnManagerService`).
2. Partial `isValidSave` validation in `src/app/app.ts` (`lines 613–681`) covering player count `2..4`, duplicate player IDs/colors, integer token bounds `-1..57`, and basic enum checks.
3. Dedicated animation QA tests in `src/app/core/services/animation-engine.spec.ts` (11 tests).

However, source-level and runtime verification confirms that **none of the 10 mandatory reconciliation items (`REC-001` through `REC-010`) were fully resolved** in `efbc038`; all 10 remain reproducible in whole or in critical part (documented in `audit/18_AUDIT_RECONCILIATION_REGISTER.md`).

---

## 2. Complete Tracked Repository Inventory (55 Files)

### 2.1 Root Configuration & Documentation (12 files)

| Path | Size (Bytes) | Purpose |
|---|---:|---|
| `.editorconfig` | 331 | UTF-8, 2-space indent, single quotes for TypeScript |
| `.gitignore` | 666 | Excludes `/dist`, `/node_modules`, `/.angular/cache`, `/coverage` |
| `.vscode/extensions.json` | 115 | Recommends `angular.ng-template` |
| `.vscode/launch.json` | 462 | Chrome launch configs for `ng serve` (4200) and `ng test` (9876) |
| `.vscode/mcp.json` | 185 | Angular CLI MCP server config (`npx -y @angular/cli mcp`) |
| `.vscode/tasks.json` | 817 | VS Code npm background tasks for `start` and `test` |
| `README.md` | 2,612 | Project overview, run/build/test instructions, game modes, architecture |
| `angular.json` | 2,103 | Angular CLI workspace (`@angular/build:application`, budgets, `ngsw-config.json`) |
| `ngsw-config.json` | 642 | Angular Service Worker asset groups (`app` prefetch, `assets` lazy) |
| `package.json` | 1,067 | Package manifest (`ludo-arena@0.0.0`, Angular `^21.1.0`, Tailwind `^4.3.5`, Vitest `^4.0.8`) |
| `package-lock.json` | 317,928 | npm lockfile v3 (`615` total packages across prod/dev/optional) |
| `tsconfig.json` / `tsconfig.app.json` / `tsconfig.spec.json` | 990 / 444 / 456 | Strict TypeScript & Angular compiler configuration (`ES2022`, `vitest/globals`) |

*(Note: `tsconfig.json`, `tsconfig.app.json`, and `tsconfig.spec.json` bring the root/VSC config file count to 14 files total.)*

### 2.2 Public Assets & PWA Manifest (3 files)

| Path | Type | Purpose |
|---|---|---|
| `public/manifest.webmanifest` | Web App Manifest | Standalone PWA config (`#172033` theme, SVG-only icon) |
| `public/icons/ludo-arena.svg` | Vector Icon | 512×512 viewBox custom Ludo board SVG icon |
| `public/icons/ludo-pattern.svg` | Vector Background | 220×220 repeating board pattern used on `.game-screen` |

### 2.3 Application Entry & Root Shell (8 files)

| Path | Lines | Purpose |
|---:|---:|---|
| `src/index.html` | 18 | HTML shell, viewport meta, manifest & SVG icon links |
| `src/main.ts` | 6 | `bootstrapApplication(App, appConfig)` |
| `src/styles.css` | 7 | `@import "tailwindcss";` + base typography and box-sizing |
| `src/app/app.config.ts` | 15 | Router, global error listeners, Service Worker registration (`!isDevMode()`) |
| `src/app/app.routes.ts` | 3 | Empty route array (`Routes = []`; screen switching is state-driven in `App`) |
| `src/app/app.ts` | 682 | Monolithic root controller: screens, setup, turn orchestration, persistence, theme/audio |
| `src/app/app.html` | 190 | Templates for Home, Setup, Game screen, and Rules/Settings modals |
| `src/app/app.css` | 84 | Custom CSS variables, light/dark themes, responsive rules, modal styling |

### 2.4 Core Models, Engine & Injectable Services (14 files)

| Path | Lines | Purpose |
|---|---:|---|
| `src/app/core/models/game.models.ts` | 29 | `Player`, `PlayerColor`, `GameMode`, `Difficulty`, `DiceConfiguration`, `TurnHistoryEntry` |
| `src/app/core/models/animation.models.ts` | 140 | Lifecycle phases, 3D dice snapshots, token hop/capture motion & effect types |
| `src/app/core/engine/game-engine.ts` | 180 | Pure TypeScript Ludo board geometry (`COMMON_PATH`, `SAFE_SQUARES`), movement, captures, turns, ranking |
| `src/app/core/services/game-engine.service.ts` | 9 | `@Injectable({ providedIn: 'root' })` wrapper extending `GameEngine` |
| `src/app/core/services/dice.service.ts` | 84 | `DiceProbabilityService` (`fair`, `mild`, `strong`, `custom`, CSPRNG fallback, rolling lock) |
| `src/app/core/services/bot-player.service.ts` | 38 | Easy, Medium, and Hard heuristic move selection |
| `src/app/core/services/turn-manager.service.ts` | 41 | Active player signals and `setTimeout`-based bot roll/select scheduling |
| `src/app/core/services/game-persistence.service.ts` | 24 | `localStorage` JSON read/write/clear under `'ludo-arena-save'` |
| `src/app/core/services/animation-coordinator.service.ts` | 110 | Session-epoch and lifecycle state machine (`IDLE` .. `TURN_COMPLETED`) |
| `src/app/core/services/dice-animation.service.ts` | 311 | 3D Euler rotation trajectory and multi-stage dice roll animation |
| `src/app/core/services/token-animation.service.ts` | 617 | Cell-to-cell parabolic token hops, landing settle, and capture return arcs |
| `src/app/core/services/visual-effects.service.ts` | 81 | Transient trail, landing pulse, capture burst, and under-glow signals |
| `src/app/core/services/game-audio.service.ts` | 121 | Procedural Web Audio API synthesizer tones and `navigator.vibrate` haptics |

### 2.5 Game Feature UI Components (12 files)

| Path | Lines | Purpose |
|---|---:|---|
| `src/app/features/game/ludo-board.component.ts` | 558 | 15×15 CSS Grid board, quadrant yards, orientation rotation, token rendering |
| `src/app/features/game/ludo-board.component.css` | 288 | Board sizing, quadrants, yard boxes, responsive portrait/landscape rules |
| `src/app/features/game/board-cell.component.ts` | 129 | Individual board cell `<button>`, star SVG, home-entry arrows |
| `src/app/features/game/token.component.ts` | 255 | Glossy SVG teardrop pin token, stack offsets, elevation & squash/stretch |
| `src/app/features/game/token-highlight.component.ts` | 73 | Pulsing selection halo for legal movable tokens |
| `src/app/features/game/dice.component.ts` | 1 | Re-export alias for `Dice3DComponent` |
| `src/app/features/game/dice-3d.component.ts` | 192 | 6-face CSS 3D cube die with pip patterns and dynamic ground shadow |
| `src/app/features/game/player-panel.component.ts` | 140 | Corner player pod housing token badge, 3D die, and turn indicator |
| `src/app/features/game/player-panel.component.css` | 168 | Gold-bordered corner pod styling and active glow animations |
| `src/app/features/game/capture-effects.component.ts` | 92 | Starburst SVG impact and captured token return overlay |
| `src/app/features/game/movement-effects.component.ts` | 142 | Step trail, under-glow, and landing sparkle pulses |
| `src/app/features/game/turn-indicator.component.ts` | 82 | Animated directional turn arrow |
| `src/app/features/game/winner-celebration.component.ts` | 168 | End-of-match trophy modal and ordered player rankings |

### 2.6 Existing Automated Test Files (4 files)

| Path | Lines | Existing Tests |
|---|---:|---:|
| `src/app/app.spec.ts` | 31 | 2 |
| `src/app/core/engine/game-engine.spec.ts` | 150 | 14 |
| `src/app/core/services/animation-engine.spec.ts` | 263 | 11 |
| `src/app/core/services/game-persistence.service.spec.ts` | 23 | 2 |

---

## 3. Missing Repository Artifacts Identified in Inventory

The following commercial/enterprise artifacts are **absent** from `efbc038009f891fa463a60f184ae7afaa676abb5`:

- **CI/CD Workflows:** No `.github/workflows/` directory or pipeline definitions.
- **Governance & Release Docs:** No `LICENSE`, `CHANGELOG.md`, or `SECURITY.md`.
- **Code Quality Tooling:** No ESLint configuration (`eslint.config.js`) and no Prettier CLI script despite `"prettier"` config in `package.json`.
- **PostCSS Config:** No `.postcssrc.json` (Tailwind v4 is auto-wired by `@angular/build` via `@tailwindcss/postcss`, documented in `02_DEPENDENCY_AND_CONFIGURATION_AUDIT.md`).
- **Native Android / Capacitor:** No `capacitor.config.ts`, `android/` directory, `AndroidManifest.xml`, or Gradle wrapper (`gradlew`).
- **Raster PWA Icons:** No `192x192`, `512x512`, or `maskable` PNG icons in `public/icons/`.
