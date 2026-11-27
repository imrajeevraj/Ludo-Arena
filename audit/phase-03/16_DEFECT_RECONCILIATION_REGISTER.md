# 16 — Defect Reconciliation & Phase 03 AI Remediation Register

- **Organization:** SMVM Software
- **Project:** Ludo Arena — Phase 03 (Computer AI 2.0)
- **Machine-Readable Companion Registers:**
  - `audit/phase-03/defect-remediation-register.json`
  - `audit/defect-register.json` *(non-destructively updated with `phase03Remediation` on `REC-008` and `phase03Summary`)*

---

## 1. Cumulative Master Defect Register Status (`32` Entries)

| Metric | Phase 00 | Phase 01 | Phase 02 | Phase 03 | Delta (Phase 03) |
|---|---:|---:|---:|---:|---:|
| Total register entries | `32` | `32` | `32` | `32` | `0` |
| Critical defects | `4` | `0` | `0` | **`0`** | `0` |
| Resolved register entries | `0` | `15` | `20` | **`20`** *(+`REC-008` AI 2.0 full upgrade)* | `0` *(no non-AI defect closed)* |
| Active (`DEFERRED`) defects | `31` | `16` | `11` | **`11`** | `0` |
| `DESIGN_DECISION_REQUIRED` | `1` | `1` | `1` | **`1`** (`REC-030`) | `0` |
| Phase 03 AI capability limitations closed (`AI-LIM-01..06`) | — | — | `6` open | **`0` open (`6 / 6` RESOLVED)** | **`-6`** |
| New regressions introduced | — | `0` | `0` | **`0`** | `0` |

> **Zero Scope-Inflation Discipline:** All `11` remaining active defects in `audit/defect-register.json` belong to Phases `04`, `05`, `06`, `08`, and `09` (animation scheduling `REC-020`, board render memoization `REC-026`, landscape responsive layout `REC-021`, modal keyboard focus `REC-019`, WCAG contrast `REC-027`, PWA raster icons `REC-025`, UI safe-square/pod disclosure `REC-017`/`REC-029`, Android Capacitor `REC-032`, strict CSP/CLI dev advisories `REC-028`, release governance `REC-031`). None were prematurely altered or marked resolved in Phase 03.

---

## 2. Phase 03 AI Remediation & Upgrade Ledger (`REC-008` + `AI-LIM-01..06`)

| ID | Description | Pre-Phase 03 Status | Phase 03 Status | Implementation Modules | Verification Evidence |
|---|---|---|---|---|---|
| **`REC-008` (AI 2.0 Upgrade)** | Replace legacy 33-line `BotPlayerService` greedy heuristic (hotfixed in P01.3 for safe squares) with full modular, threat-aware, probability-aware Computer AI 2.0 | `RESOLVED` *(P01.3 safe-square hotfix)* / Upgraded in Phase 03 | **`UPGRADED_AND_VERIFIED`** | `src/app/core/ai/**`, `bot-player.service.ts` | `82.99%` win rate vs Original Hard (`10,000` matches, seed `3003`); `0` false safe-square choices across `70,000` regression matches |
| **`AI-LIM-01`** | Multi-factor & multi-stack capture valuation (denied opponent progress, leading opponent multiplier, opportunity cost) | `OPEN` | **`RESOLVED`** | `move-evaluator.ts`, `board-analyzer.ts` | `move-evaluator.spec.ts`, `hard-strategy.spec.ts` |
| **`AI-LIM-02`** | Incoming capture threat prediction (`1..6` steps behind) & danger escape valuation | `OPEN` | **`RESOLVED`** | `threat-analyzer.ts`, `move-evaluator.ts` | `threat-analyzer.spec.ts` (`98.98%` lines), Chrome E2E Workflow 1 |
| **`AI-LIM-03`** | Safe-square protection valuation & invincible home-lane (`52..56`) entry priority | `OPEN` | **`RESOLVED`** | `board-analyzer.ts`, `move-evaluator.ts` | `board-analyzer.spec.ts`, `move-evaluator.spec.ts` |
| **`AI-LIM-04`** | Calibrated yard release on `6` & active-token mobility balancing | `OPEN` | **`RESOLVED`** | `ai-configuration.models.ts`, `move-evaluator.ts` | `move-evaluator.spec.ts`, `ai-tournament-results.json` |
| **`AI-LIM-05`** | Deterministic seeded PRNG & tie-breaking (eliminating `Math.random()` inside AI decision logic) | `OPEN` | **`RESOLVED`** | `ai-state-snapshot.ts`, `easy.strategy.ts`, `ai-decision.service.ts` | `ai-state-snapshot.spec.ts`, `easy-strategy.spec.ts`, `ai-session-isolation.regression.spec.ts` |
| **`AI-LIM-06`** | Mode-aware dice probability weighting (`Classic`, `Mild`, `Strong`, `Custom`) & stochastic lookahead (`Hard` Expectimax) | `OPEN` | **`RESOLVED`** *(shipped `Easy/Medium/Hard`); `Expert` optional & deferred* | `probability-analyzer.ts`, `expectimax-engine.ts`, `hard.strategy.ts`, `lookahead-registry.ts` | `probability-analyzer.spec.ts`, `ai-tournament-results.json`, `ai-differential-verification.json` |

---

## 3. Optional Scope Disposition & Remaining Deferred Findings

### 3.1 Optional `Expert` Difficulty Disposition (`DEFERRED / NOT SHIPPED`)
- **Finding:** `ExpertStrategy` (`src/app/core/ai/strategies/expert.strategy.ts`) satisfies all architectural, latency (`p95 = 2.44 ms <= 250 ms`), determinism, legality (`0` invalid moves), and lazy-loading (`4.01 kB` lazy chunk, `0` initial bytes) constraints, but scored **`48.27%`** (`CI: 47.29%–49.25%`) against `HardStrategy` over `10,000` held-out 2P Classic matches (seed `3004`) — below the optional `53.0%` strength target.
- **Disposition:** Kept unshipped (not exposed in UI or V2 `Difficulty`), explicitly documented as **`DEFERRED / EXPERIMENTAL`** per Section 11, with zero impact on the three shipped difficulty tiers (`Easy`, `Medium`, `Hard`).

### 3.2 Remaining `11` Active Master Register Defects (Carry-Forward to Phases `04–09`)

| ID | Severity | Assigned Phase | Summary |
|---|---|---|---|
| `REC-020` | Medium | **Phase 04** | `setTimeout` animation scheduling causes frame jitter and background-tab slowdown |
| `REC-026` | Medium | **Phase 04** | Unmemoized `O(225 × 3 × 16)` template evaluations in `LudoBoardComponent` per animation tick |
| `REC-021` | High | **Phase 05** | Landscape `844×390` and `768px`-height viewports suffer pod overlap, `16px` cells, and vertical overflow |
| `REC-019` | Medium | **Phase 05** | Modal dialogs lack keyboard focus management and `Escape` dismissal |
| `REC-025` | Medium | **Phase 05** | PWA manifest uses SVG-only icon without raster PNGs or maskable icon |
| `REC-027` | Medium | **Phase 05** | WCAG 2.2 AA light-mode muted text contrast (`4.27:1`) and `<24px` mobile/landscape cell targets |
| `REC-017` | Low | **Phase 05** | Colored start-square safe protection undisclosed in UI and rules |
| `REC-029` | Low | **Phase 05** | Player pods omit captured/home counts documented in README plus dead legacy helpers |
| `REC-032` | High | **Phase 06** | Zero native Android / Capacitor scaffolding and mobile OS lifecycle bridges |
| `REC-028` | Medium | **Phase 08** | Production `index.html` inline `onload` attribute breaks strict CSP and `16` moderate CLI dev advisories |
| `REC-031` | Medium | **Phase 09** | Missing release governance files (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`) and cross-shell `test:ci` script |
