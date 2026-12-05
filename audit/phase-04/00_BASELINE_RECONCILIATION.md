# 00 — Phase 04 Baseline Reconciliation (`P04.0`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 04 — Enterprise-Grade Animation Engine Modernization, Advanced Motion Design, Board Rendering Optimization & Real-Time Performance Engineering
- **Active Branch:** `feature/phase-04-advanced-animation-engine`
- **Verified Phase 03 Baseline Commit (`feature/phase-03-computer-ai-2`):** `babd132a63beee698b4ec6a76d8de7e1194aec48`
- **Phase 02 Commit (`feature/phase-02-game-state-persistence`):** `05d63bb63090411b81225ce9782077940213462e`
- **Phase 01 Commit (`feature/phase-01-core-engine-hardening`):** `234a8603af047280b7a0026e0499a3d4293b01e0`
- **Phase 00 Commit (`audit/phase-00-baseline`):** `751e544f8a956725fbd13f0e3c9bb43747dc39b2`
- **Original Audited Main Commit (`main`, unmodified):** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Toolchain:** Node.js `v20.20.0`, npm `11.12.1`, Angular `21.2.0`, Vitest `4.1.0`, Headless Chrome `158.0.8127.37`

---

## 1. Repository & Build Baseline Verification

All Phase 03 baseline checks were independently verified prior to branching `feature/phase-04-advanced-animation-engine` from `babd132a63beee698b4ec6a76d8de7e1194aec48` and stored under `audit/phase-04/evidence/before/`:

| Baseline Metric | Phase 03 Reported | Reconciled on Workspace | Status | Evidence |
|---|---:|---:|---|---|
| Verified completion (12-category sum) | `84.50%` | **`84.50%`** *(Phase 02 corrected `83.00%` vs legacy prompt ref `84.90%`)* | **EXACT MATCH** | `audit/phase-03/17_UPDATED_COMPLETION_SCORECARD.md` |
| Critical / Active defects | `0 / 11` | **`0 / 11`** | **EXACT MATCH** | `audit/defect-register.json` |
| TypeScript (`app` / `spec`) | `0 / 0` errors | **`0 / 0` errors** | **EXACT MATCH** | `audit/phase-04/evidence/before/tsc-{app,spec}-before.txt` |
| Production initial bundle (raw / transfer) | `496.14 kB / 123.77 kB` | **`496.14 kB / 123.77 kB`** (`0` warnings, `3.86 kB` under `500 kB`) | **EXACT MATCH** | `audit/phase-04/evidence/before/npm-run-build-before.txt` |
| Automated test suites / tests | `38 / 155` (`100%`) | **`38 / 155` (`100%`)**, `29 / 29` original passing | **EXACT MATCH** | `audit/phase-04/evidence/before/test-coverage-before.txt` |
| V8 Coverage (`Stmts / Br / Func / Lines`) | `92.84 / 88.05 / 90.34 / 94.55%` | **`92.84 / 88.05 / 90.34 / 94.55%`** | **EXACT MATCH** | `audit/phase-04/evidence/before/test-coverage-before.txt` |
| Shipped AI difficulties | `Easy, Medium, Hard` | **`Easy, Medium, Hard`** (`Expert` experimental & unshipped) | **EXACT MATCH** | `src/app/app.html` |

---

## 2. Authoritative Phase 04 Remediation Targets (`audit/defect-register.json`)

1. **`REC-020` (Medium — `CONFIRMED`, Assigned Phase 04):**
   - **Title:** `setTimeout` animation scheduling causes frame jitter and background-tab slowdown.
   - **Root Cause:** `DiceAnimationService` (`line 301`) and `TokenAnimationService` (`lines 378, 419, 554, 616`) schedule visual frames via `setTimeout(step, frameIntervalMs)` instead of `requestAnimationFrame` with `visibilitychange` fast-forward/recovery, and `TokenAnimationService.triggerFinishPop` (`line 634`) creates an untracked `650ms` `setTimeout` that is not cancelled on `cancel()`.
   - **Acceptance Criteria:** Unified `requestAnimationFrame` frame scheduler + clock, deterministic timeline separation of completion vs cancellation, hidden-tab fast-forward/settle policy without `7+` second throttling stalls, and `0` untracked timers remaining after `cancel()`/`reset()`/`clearAll()`.

2. **`REC-026` (Medium — `CONFIRMED`, Assigned Phase 04):**
   - **Title:** Unmemoized `O(225 × 3 × 16)` template evaluations in `LudoBoardComponent` per animation tick.
   - **Root Cause:** `LudoBoardComponent` (`lines 98–117, 180, 446–468, 490–517`) invokes `tokensAt()`, `selectableTokens()`, and `cellLabel()` across `153` active cells on every change-detection cycle, while reading high-frequency `tokenAnimation.activeMotion()` directly in the board template (`~7,344` coordinate evaluations per animation frame).
   - **Acceptance Criteria:** Memoize static cell descriptors (`225` cells) and dynamic cell->token maps (`computed()` keyed on logical `revision()`, `validTokens()`, and transient token start/end), isolate high-frequency hopping/capture/effects overlays into a dedicated `OnPush` component using compositor-friendly `transform: translate3d(...)`, and consolidate duplicated board coordinate transforms (`app.ts` / `ludo-board.component.ts` / `token-animation.service.ts`) into a shared `board-geometry.ts` module (`> 95%` reduction in per-frame board evaluations).

3. **Remaining `9` Active Defects Preserved Untouched for Phases `05–09`:**
   - Phase 05: `REC-017`, `REC-019`, `REC-021` (landscape layout), `REC-025`, `REC-027`, `REC-029` (plus design decision `REC-030`).
   - Phase 06: `REC-032` (Android/Capacitor).
   - Phase 08: `REC-028` (strict CSP / CLI dev advisories).
   - Phase 09: `REC-031` (release governance).
