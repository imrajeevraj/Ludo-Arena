# 10 — Landscape & `768px`-Height Overflow Remediation (`REC-021`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Defect Remediated:** `REC-021` (High — **`RESOLVED`**)
- **Before/After Screenshots:**
  - `844 × 390`: `evidence/before/10-mobile-landscape-844x390-overflow.png` -> `evidence/after/10-mobile-landscape-844x390-fixed.png`
  - `568 × 320`: `evidence/before/11-small-landscape-568x320-overflow.png` -> `evidence/after/11-small-landscape-568x320-fixed.png`
  - `1024 × 768`: `evidence/before/13-tablet-landscape-1024x768-overflow.png` -> `evidence/after/13-tablet-landscape-1024x768-fixed.png`
  - `1366 × 768`: `evidence/before/07-active-gameplay-1366x768.png` -> `evidence/after/07-active-gameplay-1366x768.png`

---

## 1. Verified 14-Viewport Before vs After Geometry Matrix (`Chrome 158.0.8127.37` & `Edge`)

All 14 mandatory viewports + all 6 intermediate breakpoint viewports (`539×400`, `540×400`, `600×600`, `767×800`, `900×520`, `900×521`) were verified in live rendered DOM (`SELECTING_TOKEN` with `.move-choices` active, **without** global `overflow-x: hidden`):

| Category | Viewport | Before Vert. Overflow | After Horiz. Overflow | After Vert. Overflow | After Board (`px`) | Dice Overlap | Modal Unclipped | Verdict |
|---|---|---:|---:|---:|---:|---|---|---|
| Extra-small mobile | `320 × 568` | `26 px` | **`0 px`** | **`0 px`** | `300 × 300` | `false` | `true` | **PASS** |
| Standard mobile | `360 × 800` | `0 px` | **`0 px`** | **`0 px`** | `350 × 350` | `false` | `true` | **PASS** |
| Modern mobile | `390 × 844` | `0 px` | **`0 px`** | **`0 px`** | `380 × 380` | `false` | `true` | **PASS** |
| Large mobile | `430 × 932` | `0 px` | **`0 px`** | **`0 px`** | `420 × 420` | `false` | `true` | **PASS** |
| Small landscape | `568 × 320` | `130 px` | **`0 px`** | **`0 px`** | `224 × 224` | `false` | `true` | **PASS** |
| Mobile landscape | `667 × 375` | `130 px` | **`0 px`** | **`0 px`** | `279 × 279` | `false` | `true` | **PASS** |
| **Modern landscape** | **`844 × 390`** | **`130 px` (`88` idle)** | **`0 px`** | **`0 px`** | **`294 × 294`** | **`false`** | **`true`** | **PASS (`REC-021`)** |
| Large mobile landscape | `932 × 430` | `130 px` | **`0 px`** | **`0 px`** | `334 × 334` | `false` | `true` | **PASS** |
| Tablet portrait | `768 × 1024` | `0 px` | **`0 px`** | **`0 px`** | `640 × 640` | `false` | `true` | **PASS** |
| **Tablet landscape** | **`1024 × 768`** | **`97 px` (`44` idle)** | **`0 px`** | **`0 px`** | **`552 × 552`** | **`false`** | **`true`** | **PASS (`REC-021`)** |
| Desktop minimum | `1280 × 720` | `94 px` | **`0 px`** | **`0 px`** | `576 × 576` | `false` | `true` | **PASS** |
| **Laptop** | **`1366 × 768`** | **`97 px` (`44` idle)** | **`0 px`** | **`0 px`** | **`624 × 624`** | **`false`** | **`true`** | **PASS (`REC-021`)** |
| Full HD | `1920 × 1080` | `0 px` | **`0 px`** | **`0 px`** | `840 × 840` | `false` | `true` | **PASS** |
| QHD desktop | `2560 × 1440` | `0 px` | **`0 px`** | **`0 px`** | `840 × 840` | `false` | `true` | **PASS** |

Microsoft Edge independently confirmed `0 px` horizontal/vertical overflow and `0` pod overlaps at `844×390` and `1366×768`.
