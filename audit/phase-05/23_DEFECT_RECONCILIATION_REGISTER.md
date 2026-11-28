# 23 — Phase 05 Defect Reconciliation Register

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Machine-Readable Registers:** `audit/phase-05/defect-remediation-register.json`, `audit/defect-register.json`

---

## 1. Master Defect Register Summary (`32` Total Entries)

| Metric | Phase 00 | Phase 01 | Phase 02 | Phase 03 | Phase 04 | **Phase 05** | Phase 05 Delta |
|---|---:|---:|---:|---:|---:|---:|---:|
| Total register entries | `32` | `32` | `32` | `32` | `32` | **`32`** | `0` |
| Critical defects | `4` | `0` | `0` | `0` | `0` | **`0`** | `0` |
| Resolved entries (`RESOLVED`) | `0` | `15` | `20` | `20` | `22` | **`28`** | **`+6` (`REC-017, 019, 021, 025, 027, 029`)** |
| Reconciled design decisions | `1` (`OPEN`) | `1` | `1` | `1` | `1` | **`1` (`REC-030` visual alignment complete)** | Visual parity closed |
| **Remaining active (`DEFERRED`) defects** | `31` | `16` | `11` | `11` | `9` | **`3`** | **`-6`** |
| New regressions introduced | — | `0` | `0` | `0` | `0` | **`0`** | `0` |

---

## 2. Detailed Phase 05 Remediation Records (`6` Active Defects + `REC-030`)

1. **`REC-021` (High -> `RESOLVED`):** Implemented 3-column side-flanking CSS Grid landscape/desktop layout and calibrated portrait chrome budgets. Verified `0 px` horizontal and `0 px` vertical overflow and `0` pod overlaps across all 14 mandatory viewports (`844×390`: `88/130 px -> 0 px`; `1024×768` & `1366×768`: `44/97 px -> 0 px`) + 6 intermediate breakpoints in Chrome and Microsoft Edge (`responsive-verification.json`).
2. **`REC-019` (Medium -> `RESOLVED`):** Implemented `AccessibleDialogDirective` (`src/app/shared/directives/accessible-dialog.directive.ts`) across How to Play, Game Settings, Replace-Save Confirmation, Discard/Restart Confirmation, and Winner Celebration dialogs. Verified initial focus entry, cyclic `Tab`/`Shift+Tab` containment, background `aria-hidden="true"`, `Escape` dismissal, and trigger focus restoration (`dialog-focus.regression.spec.ts` & Browser Audit).
3. **`REC-025` (Medium -> `RESOLVED`):** Generated crisp `192×192`, `512×512`, `192×192` maskable, `512×512` maskable, `180×180` `apple-touch-icon`, and `32×32` favicon PNGs alongside `ludo-arena.svg`; updated `public/manifest.webmanifest`, `src/index.html`, and `ngsw-config.json` (`prefetch` assets); implemented `PwaInstallService` (`pwa-installation.spec.ts` & Browser Workflow 23).
4. **`REC-027` (Medium -> `RESOLVED`):** Darkened light-theme secondary text to `#435269` (`6.91:1` contrast vs `4.27:1` before) and dark-theme secondary text to `#B6C5DA` (`>= 9.15:1`), expanded primary touch controls to `44×44 px`, and exposed descriptive `.move-choice` legal-token buttons for **all** `>= 1` legal moves (`keyboard-gameplay.regression.spec.ts` & Browser Contrast Scan).
5. **`REC-017` (Low -> `RESOLVED`):** Added `.cell-safe-start` vector shield-star markers and `"Safe <color> start square"` ARIA labels to all 4 colored start squares and documented all 8 safe squares in How to Play (`game-board-geometry.spec.ts`).
6. **`REC-029` (Low -> `RESOLVED`):** Surfaced factual `X / 4 Home` and `⚔ Y` capture counters (with primitive `OnPush` inputs) in `PlayerPanelComponent`, deduplicated `PIP_PATTERNS` between `Dice3DComponent` and `App.diceDots`, and removed unused `@angular/router` (`provideRouter` / `app.routes.ts`), shrinking initial bundle by `-36.81 kB` (`player-panel.spec.ts`).
7. **`REC-030` (Design Decision -> `RESOLVED` Visual Alignment):** Preserved `57`-step `GameEngine` coordinate scale (maintaining 100% V1/V2 save & AI parity) and aligned all 4 visual board entry arrows (`getHomeEntryDisplayCells`) to canonical `pos = 51` (`(6,0), (0,8), (8,14), (14,6)`) pointing diagonally into `pos = 52` (`game-board-geometry.spec.ts`).

---

## 3. Remaining `3` Active Defects (Strictly Scoped to Phases `06`, `08`, `09`)

- **`REC-032` (High — Phase 06):** Native Android / Capacitor project scaffolding & OS lifecycle bridges.
- **`REC-028` (Medium — Phase 08):** Strict production `Content-Security-Policy` (`inlineCritical` / `autoCsp`) and 16 dev-only `@angular/cli` transitive advisories.
- **`REC-031` (Medium — Phase 09):** Repository release governance (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`) and production release pipeline.
