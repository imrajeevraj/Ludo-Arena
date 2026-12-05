# 00 — Phase 05 Baseline Reconciliation & Source-of-Truth Verification (`P05.0`)

- **Organization:** SMVM Software | **Project:** Ludo Arena
- **Implementation Branch:** `feature/phase-05-premium-ui-ux`
- **Resolved Full Phase 04 Baseline Commit SHA:** `723b5e65c967f2e8e6e13cf2e7f817091f538ae1` (`feature/phase-04-advanced-animation-engine`)
- **Historical Branch Lineage (Untouched):**
  - `main`: `efbc038009f891fa463a60f184ae7afaa676abb5`
  - `audit/phase-00-baseline`: `751e544f8a956725fbd13f0e3c9bb43747dc39b2` (`53.75%`)
  - `feature/phase-01-core-engine-hardening`: `234a8603af047280b7a0026e0499a3d4293b01e0` (`75.00%`)
  - `feature/phase-02-game-state-persistence`: `05d63bb63090411b81225ce9782077940213462e` (`83.00%`)
  - `feature/phase-03-computer-ai-2`: `babd132a63beee698b4ec6a76d8de7e1194aec48` (`84.50%`)
  - `feature/phase-04-advanced-animation-engine`: `723b5e65c967f2e8e6e13cf2e7f817091f538ae1` (`85.60%`)
- **Toolchain Environment:** Node.js `v20.20.0`, npm `11.12.1`, Angular `21.1.0`, Tailwind CSS `4.3.5`, Vitest `4.0.8`, Playwright Core `1.65.1`, Chromium `158.0.8127.37`.

---

## 1. Independent Baseline Verification Results (`723b5e65c967f2e8e6e13cf2e7f817091f538ae1`)

All reported Phase 04 baseline metrics were independently reproduced prior to modifying any source file (`audit/phase-05/evidence/before/`):

| Metric | Reported Phase 04 | Independently Verified (`P05.0`) | Reconciliation |
|---|---:|---:|---|
| Verified completion | `85.60%` | `85.60%` | **EXACT MATCH** |
| Critical / Active defects | `0 / 9` | `0 / 9` (`+1` `REC-030` design decision) | **EXACT MATCH** |
| Automated test suites / passing | `47 / 174` | `47 / 174` (`0` failures) | **EXACT MATCH** |
| Original baseline tests passing | `29 / 29` | `29 / 29` | **EXACT MATCH** |
| V8 Coverage (Stmts / Br / Fn / Lines) | `93.72 / 89.35 / 92.83 / 95.11%` | `93.72 / 89.35 / 92.83 / 95.11%` | **EXACT MATCH** |
| Production initial bundle (raw / transfer) | `476.07 kB / 119.79 kB` | `476.07 kB / 119.79 kB` (`0` warnings) | **EXACT MATCH** |
| TypeScript (`tsconfig.app` & `tsconfig.spec`) | `0` errors | `0` errors | **EXACT MATCH** |

---

## 2. Authoritative Defect Definitions Assigned to Phase 05

Reconciled directly against `audit/defect-register.json`:

1. **`REC-021` (High — `CONFIRMED`):** Landscape (`844×390`: `88 px` overflow in `WAITING_FOR_ROLL`, `130 px` overflow in `SELECTING_TOKEN`, `16 px` cells, overlapping dice boxes) and `768 px`-height (`1024×768`, `1366×768`: `44 px` overflow in `WAITING_FOR_ROLL`, `97 px` in `SELECTING_TOKEN`) layouts suffer vertical clipping and pod collisions.
2. **`REC-019` (Medium — `CONFIRMED`):** Rules, Settings, Confirmation, and Winner modal dialogs lack initial focus entry, `Tab`/`Shift+Tab` focus containment, `Escape` dismissal, background `aria-hidden` isolation, and focus restoration.
3. **`REC-025` (Medium — `CONFIRMED`):** `public/manifest.webmanifest` declares only `icons/ludo-arena.svg` without `192×192`, `512×512`, `maskable` PNGs, or `180×180` PNG `apple-touch-icon`.
4. **`REC-027` (Medium — `CONFIRMED`):** Light-theme `--muted` (`#64748b`) measures `4.27:1` contrast (`< 4.5:1` WCAG AA) on `#edf3fc`, and small-board cells (`21.33 px` at `320×568`, `16.00 px` at `844×390`) fall below `24×24 CSS px` without always-available accessible legal-token controls (`validTokens.length === 1` hid `.move-choices`).
5. **`REC-017` (Low — `PARTIALLY_CONFIRMED`):** All 8 `SAFE_SQUARES` are enforced in `GameEngine`, but only the 4 white star squares are visually marked/labeled while the 4 colored start squares lack safe visual markers, safe ARIA labels, and How to Play disclosure.
6. **`REC-029` (Low — `CONFIRMED`):** `PlayerPanelComponent` omits `player.finished` and `player.captured` counters documented in `README.md`, `App.diceDots` duplicates pip patterns, and `@angular/router` (`provideRouter(routes)`) is eagerly bundled despite zero routes.
7. **`REC-030` (Low — `DESIGN_DECISION_REQUIRED`, not counted as active defect):** Visual home-entry arrows were drawn at `pos = 50` (`(7,0), (0,7), (7,14), (14,7)`), whereas `GameEngine` traverses `50 -> 51 -> 52` (turning inward from `pos = 51` at `(6,0), (0,8), (8,14), (14,6)` into `pos = 52`).
8. **Later-Phase Defects Retained Untouched:** `REC-032` (Phase 06 Android/Capacitor), `REC-028` (Phase 08 strict CSP / CLI dev advisories), `REC-031` (Phase 09 release governance).

---

## 3. Empirical Investigation of Phase 04 `p99 = 69.6 ms` Frame Interval

Controlled baseline experiments (`audit/phase-05/evidence/before/before-baseline-14vp-and-p99.json`) isolated two non-scheduler root causes behind Phase 04's `69.6 ms` `p99`:

1. **Profiling Harness Per-Frame `JSON.parse` Polling (`profile-phase04-animation.mjs:205-208`):** Phase 04's harness called `page.reload({ waitUntil: 'domcontentloaded' })` followed immediately by `page.waitForFunction(() => JSON.parse(localStorage.getItem('ludo-arena-save')) ...)` polling at 144 Hz during the animation. Removing that synthetic `waitForFunction(JSON.parse)` loop immediately dropped untouched Phase 04 `p99` from **`69.6 ms` -> `16.4 ms`**!
2. **Cold First-Use Web Audio `new AudioContext()` Initialization (`max = 45.2 ms` vs `16.5 ms` muted):** On the very first unmuted sound cue after page load, `new AudioContext()` synchronously initializes the browser audio graph (`~29–45 ms` single-frame stall). Pre-warming `AudioContext` on non-animating user navigation gestures (`GameAudioService.warmUp()`) eliminates this first-animation stall completely (`0.00%` dropped frames).
