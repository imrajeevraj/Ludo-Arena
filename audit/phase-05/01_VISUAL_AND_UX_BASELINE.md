# 01 — Visual, Responsive & UX Baseline Inventory (`P05.0`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Before-State Screenshot Archive (`15` Genuine Chrome Captures):** `audit/phase-05/evidence/before/`
- **Before-State 14-Viewport Geometry Dataset:** `audit/phase-05/evidence/before/before-baseline-14vp-and-p99.json`

---

## 1. Captured Before-State Visual Inventory

| # | Baseline Artifact (`audit/phase-05/evidence/before/`) | Documented Pre-Phase 05 UX & Visual Limitations |
|---:|---|---|
| 1 | `01-home-light-1366x768.png` | CSS-rotated `<div>` brand mark; muted text `#64748b` fails WCAG AA (`4.27:1`); `Play Offline` and `Play With Friends` both invoke identical `setup(0)` |
| 2 | `02-rules-modal-light-1366x768.png` | Plain text list without illustrations; omits colored start-square safe protection (`REC-017`); lacks focus trap & `Escape` (`REC-019`) |
| 3 | `03-settings-modal-light-1366x768.png` | Uncategorized 4-row list; no animation quality, audio volume, session management, or about section; no focus trap (`REC-019`) |
| 4 | `04-home-dark-1366x768.png` | Basic slate dark surface without cohesive gaming identity or offline/storage status strip |
| 5 | `05-setup-classic-players-light-1366x768.png` | Plain form rows without player avatars, inline AI/rule selectors, or pre-start match review summary |
| 6 | `06-setup-custom-probability-1366x768.png` | Small numeric-only inputs without range sliders, reset button, or faces `1–5` normalized readout |
| 7 | `07-active-gameplay-1366x768.png` | `+97 px` vertical overflow (`+44 px` without `.move-choices`); pods omit avatars, role tags, and finished/capture counters (`REC-029`) |
| 8 | `08-save-exit-continue-home-1366x768.png` | Basic resume box without explicit durability badge or discard confirmation |
| 9 | `09-mobile-portrait-390x844.png` | Fits vertically (`0 px` overflow), but single legal moves hide `.move-choices` fallback pills |
| 10 | `10-mobile-landscape-844x390-overflow.png` | **Critical `REC-021` failure:** `+130 px` (`+88 px` idle) vertical overflow, `16 px` cells, and overlapping top dice boxes |
| 11 | `11-small-landscape-568x320-overflow.png` | **Critical `REC-021` failure:** `+130 px` vertical overflow, `11.33 px` cells, colliding dice pods |
| 12 | `12-tablet-portrait-768x1024.png` | Board capped at `560×560 px`, underutilizing tablet canvas |
| 13 | `13-tablet-landscape-1024x768-overflow.png` | `+97 px` (`+44 px` idle) vertical overflow clipping footer |
| 14 | `14-desktop-fullhd-1920x1080.png` | Board capped at `560×560 px` with stacked portrait pods rather than tabletop side panels |
| 15 | `15-winner-screen-1366x768.png` | Uses platform emoji `🏆` `<text>`, omits `AggregateMatchStats`, lacks `Return Home` & `Escape` dismissal |

---

## 2. Baseline 14-Viewport Overflow Matrix (`SELECTING_TOKEN` State)

8 of the 14 mandatory viewports exhibited vertical overflow or pod collisions prior to Phase 05:

| Viewport | Before Board (`px`) | Before Cell (`px`) | Vert. Overflow (`px`) | Dice Overlap | Baseline Status |
|---|---:|---:|---:|---|---|
| `320 × 568` | `320 × 320` | `21.33` | `26` | No | **OVERFLOW** |
| `360 × 800` | `360 × 360` | `24.00` | `0` | No | PASS |
| `390 × 844` | `390 × 390` | `26.00` | `0` | No | PASS |
| `430 × 932` | `430 × 430` | `28.67` | `0` | No | PASS |
| `568 × 320` | `170 × 170` | `11.33` | `130` | **YES** | **FAIL (`REC-021`)** |
| `667 × 375` | `225 × 225` | `15.00` | `130` | **YES** | **FAIL (`REC-021`)** |
| `844 × 390` | `240 × 240` | `16.00` | `130` (`88` idle) | **YES** | **FAIL (`REC-021`)** |
| `932 × 430` | `280 × 280` | `18.67` | `130` | **YES** | **FAIL (`REC-021`)** |
| `768 × 1024` | `560 × 560` | `37.33` | `0` | No | PASS *(capped)* |
| `1024 × 768` | `533 × 533` | `35.53` | `97` (`44` idle) | No | **FAIL (`REC-021`)** |
| `1280 × 720` | `485 × 485` | `32.33` | `94` | No | **FAIL (`REC-021`)** |
| `1366 × 768` | `533 × 533` | `35.53` | `97` (`44` idle) | No | **FAIL (`REC-021`)** |
| `1920 × 1080` | `560 × 560` | `37.33` | `0` | No | PASS *(capped)* |
| `2560 × 1440` | `560 × 560` | `37.33` | `0` | No | PASS *(capped)* |

Additionally, `src/styles.css:5` previously applied `overflow-x: hidden` globally on `html, body`, masking potential horizontal overflow bugs. Phase 05 removed that global suppression (`P05.2`) and verified honest `0 px` horizontal and vertical overflow across all 14 viewports.
