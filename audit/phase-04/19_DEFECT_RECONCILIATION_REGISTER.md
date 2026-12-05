# 19 — Phase 04 Defect Reconciliation Register (`REC-020`, `REC-026`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Machine-Readable Companion Registers:** `audit/phase-04/defect-remediation-register.json`, `audit/defect-register.json`

---

## 1. Cumulative Master Defect Register Status (`32` Entries)

| Metric | Phase 00 | Phase 01 | Phase 02 | Phase 03 | Phase 04 | Delta (Phase 04) |
|---|---:|---:|---:|---:|---:|---:|
| Total register entries | `32` | `32` | `32` | `32` | `32` | `0` |
| Critical defects | `4` | `0` | `0` | `0` | **`0`** | `0` |
| Resolved register entries | `0` | `15` | `20` | `20` | **`22`** | **`+2` (`REC-020`, `REC-026`)** |
| Active (`DEFERRED`) defects | `31` | `16` | `11` | `11` | **`9`** | **`-2`** |
| `DESIGN_DECISION_REQUIRED` | `1` | `1` | `1` | `1` | **`1`** (`REC-030`) | `0` |
| New regressions introduced | — | `0` | `0` | `0` | **`0`** | `0` |

---

## 2. Detailed Closure Records (`REC-020` & `REC-026`)

### 2.1 `REC-020` — `setTimeout` Animation Scheduling Causes Frame Jitter & Background-Tab Slowdown
- **Original Severity:** Medium
- **Status:** **`RESOLVED`**
- **Root Cause:** `DiceAnimationService` (`line 301`) and `TokenAnimationService` (`lines 378, 419, 554, 616`) used `setTimeout` polling loops; `triggerFinishPop` (`line 634`) leaked an untracked `650 ms` `setTimeout`; no `visibilitychange` animation fast-forward handler existed.
- **Implementation Changes:** Created `AnimationClock` (`BrowserFrameClock` / `ManualFrameClock`), unified `AnimationScheduler` (`requestAnimationFrame` + `runTimeline` + `scheduleDelayed`), migrated `DiceAnimationService`, `TokenAnimationService`, and `VisualEffectsService` off `setTimeout`, tracked all `finishPopHandles`, and wired `AnimationCoordinatorService.handleVisibilityHidden()` / `handleVisibilityVisible()` into `App`.
- **Before vs After Measurements:**
  - Visual-service `setTimeout` loops / leaked timers: `6` loops + `1` leak -> **`0` loops, `0` leaked timers**
  - Background-tab 6-step token hop recovery: `7,000+ ms` -> **`95 ms`** (`Chrome 158.0.8127.37`, Workflow 8)
  - Multi-Hz equivalence (`30/60/90/120/144 Hz`): Verified bit-consistent elapsed duration; `0` idle `rAF` handles
- **Regression & Browser Evidence:** `animation-clock.spec.ts`, `animation-scheduler.spec.ts`, `dice-orientation.spec.ts`, `token-path-animation.spec.ts`, `rec020-background-lifecycle.regression.spec.ts`, `audit/phase-04/browser-verification.json` (Workflows 7 & 8), `audit/phase-04/memory-benchmark.json` (`0` retained handles after `3,800+` stress cycles).

### 2.2 `REC-026` — Unmemoized `O(225 × 3 × 16)` Template Evaluations in `LudoBoardComponent` per Animation Tick
- **Original Severity:** Medium
- **Status:** **`RESOLVED`**
- **Root Cause:** `LudoBoardComponent` invoked unmemoized `tokensAt()`, `selectableTokens()`, and `cellLabel()` across `153` active cells on every high-frequency `activeHopMotion()` signal update (`~7,344` coordinate evaluations per frame) while animating layout `left`/`top` styles.
- **Implementation Changes:** Created `src/app/core/engine/board-geometry.ts` (single coordinate projection module), memoized all `225` `staticCells` (`computed()` keyed on orientation) and `O(<=16)` `cellRenderMap` (`computed()` keyed only on logical `revision()`, `validTokens()`, and start/end transient token keys), extracted isolated `OnPush` `ActiveMotionOverlayComponent`, and converted all motion/capture/trail overlays to GPU-composited `translate3d(...)`.
- **Before vs After Measurements:**
  - `LudoBoardComponent` coordinate evaluations per hop frame: `~7,344 / frame` -> **`0 / frame` (`-100.0%`)**
  - CDP `LayoutDuration` (dice + 6-step capture): `25.1 ms` -> **`14.9 ms` (`-40.6%`)**
  - 6-step hop + capture duration: `1,908.3 ms` -> **`1,390.6 ms` (`-27.1%`)**
  - Browser `JSHeapUsedSize`: `16.21 MB` -> **`14.38 MB` (`-11.3%`)**
- **Regression & Browser Evidence:** `board-geometry.spec.ts`, `rec026-board-optimization.regression.spec.ts` (`0` `cellMapComputations` across `40` active hop frames), `audit/phase-04/path-verification.json` (`50,000` cases, `0` errors), `audit/phase-04/frame-timing-results.json`.

---

## 3. Remaining `9` Active Master Defects (Unmodified Carry-Forward to Phases `05–09`)

| ID | Severity | Assigned Phase | Status | Summary |
|---|---|---|---|---|
| `REC-021` | High | **Phase 05** | `DEFERRED` | Landscape `844×390` (`88 px` overflow, `16 px` cells) and `768 px`-height (`44 px` overflow) layout |
| `REC-019` | Medium | **Phase 05** | `DEFERRED` | Modal dialogs lack keyboard focus trap & `Escape` dismissal |
| `REC-025` | Medium | **Phase 05** | `DEFERRED` | PWA manifest uses SVG-only icon without raster/maskable PNGs |
| `REC-027` | Medium | **Phase 05** | `DEFERRED` | WCAG 2.2 AA light-mode muted text contrast (`4.27:1`) and `<24px` mobile/landscape targets |
| `REC-017` | Low | **Phase 05** | `DEFERRED` | Colored start-square safe protection undisclosed in UI & rules |
| `REC-029` | Low | **Phase 05** | `DEFERRED` | Player pods omit captured/home counts + legacy helpers |
| `REC-032` | High | **Phase 06** | `DEFERRED` | Native Android / Capacitor scaffolding & OS lifecycle bridges |
| `REC-028` | Medium | **Phase 08** | `DEFERRED` | Strict CSP (`index.html` inline `onload`) & `16` moderate dev CLI advisories |
| `REC-031` | Medium | **Phase 09** | `DEFERRED` | Missing release governance (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`) |
| `REC-030` | Informational | **Phase 05** | `DESIGN_DECISION_REQUIRED` | Visual entry-arrow alignment vs `57`-step home-entry scale |
