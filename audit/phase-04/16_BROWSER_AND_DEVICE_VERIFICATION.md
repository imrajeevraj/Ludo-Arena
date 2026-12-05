# 16 — Browser, 10-Viewport & Device Verification Report (`P04.13`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Raw Evidence:** `audit/phase-04/browser-verification.json`
- **Tested Environment:** Headless Chromium `158.0.8127.37` on Windows `x64` (`dist/ludo-arena/browser` served at `http://127.0.0.1:4315`, `0` page errors)
- **Explicitly Unverified Environments:** Firefox, WebKit/Safari, Physical Android Chrome device, Low-power physical mobile handset *(marked unverified — never equated with desktop Chrome emulation)*.

---

## 1. 10-Viewport Animation Coordinate Matrix (`10 / 10` Coordinate-Valid)

| Category | Viewport | Board Size | Cell Size | `225` Cells | Overlay Aligned (`<= 2px`) | Vertical Overflow | Coordinate Status |
|---|---|---:|---:|---:|---|---:|---|
| Small mobile | `320 × 568` | `320 × 320` | `21.33 px` | `225` | Yes | `0 px` | **PASS** |
| Standard mobile | `360 × 800` | `360 × 360` | `24.00 px` | `225` | Yes | `0 px` | **PASS** |
| Modern mobile | `390 × 844` | `390 × 390` | `26.00 px` | `225` | Yes | `0 px` | **PASS** |
| Large mobile | `430 × 932` | `430 × 430` | `28.67 px` | `225` | Yes | `0 px` | **PASS** |
| Mobile landscape | `844 × 390` | `240 × 240` | `16.00 px` | `225` | Yes | `88 px` *(REC-021, Phase 05)* | **COORD PASS** *(REC-021 open)* |
| Tablet portrait | `768 × 1024` | `560 × 560` | `37.33 px` | `225` | Yes | `0 px` | **PASS** |
| Tablet landscape | `1024 × 768` | `533 × 533` | `35.53 px` | `225` | Yes | `44 px` *(REC-021, Phase 05)* | **COORD PASS** *(REC-021 open)* |
| Laptop | `1366 × 768` | `533 × 533` | `35.53 px` | `225` | Yes | `44 px` *(REC-021, Phase 05)* | **COORD PASS** *(REC-021 open)* |
| Desktop | `1920 × 1080` | `560 × 560` | `37.33 px` | `225` | Yes | `0 px` | **PASS** |
| Large desktop | `2560 × 1440` | `560 × 560` | `37.33 px` | `225` | Yes | `0 px` | **PASS** |

> **Honest Defect Discipline:** `REC-021` (`88 px` vertical overflow / `16 px` cells at `844×390`, `44 px` overflow at `768 px` height) remains openly tracked as `DEFERRED` to **Phase 05** — Phase 04 confirms animation overlay alignment at all 10 viewports without falsely closing `REC-021`.

## 2. All 12 Required Browser Workflows (`12 / 12` PASS, `0` Page Errors)

| # | Workflow | Result | Key Observation |
|---:|---|---|---|
| 1 | Human vs `Easy` normal-motion | **PASS** | Bot moved `[5, 28, 46, -1]` cleanly |
| 2 | Human vs `Medium` normal-motion | **PASS** | Bot escaped threat into home lane `[5, 22, 52, -1]` |
| 3 | Human vs `Hard` normal-motion | **PASS** | Bot escaped threat into home lane `[5, 22, 52, -1]` |
| 4 | 4-player computer-only match | **PASS** | Executed offline rolls cleanly without UI lockup |
| 5 | Dice animation during viewport resize (`1366×768 -> 768×1024`) | **PASS** | Settled cleanly without lock or drift |
| 6 | Token hop during viewport resize (`768×1024 -> 1366×768`) | **PASS** | Landed accurately at pos `15` |
| 7 | Background & foreground during dice roll (`visibilitychange`) | **PASS** | Fast-forwarded & recovered immediately |
| 8 | Background & foreground during 6-step token hop | **PASS** | Settled & saved in **`95 ms`** (vs `7+ s` before!) |
| 9 | Save & Exit + Continue Game during computer turn | **PASS** | Resumed and executed computer move cleanly |
| 10 | Restart / New Game during capture move | **PASS** | Cancelled cleanly, opened Setup |
| 11 | Reduced-motion gameplay (`prefers-reduced-motion: reduce`) | **PASS** | Roll completed cleanly in **`70 ms`** |
| 12 | Offline production gameplay (`setOffline(true)`) | **PASS** | 100% functional offline |

## 3. Captured Visual & Trace Artifacts
- `audit/phase-04/evidence/screenshots/01-normal-motion-post-capture-1366x768.png`
- `audit/phase-04/evidence/screenshots/02-mobile-portrait-390x844.png`
- `audit/phase-04/evidence/screenshots/03-all-computer-4p-offline-normal-motion.png`
- `audit/phase-04/evidence/screenshots/04-reduced-motion-gameplay-1366x768.png`
- `audit/phase-04/evidence/traces/phase04-animation-trace.json` (`24,609` CDP timeline events)
