# 11 — UI/UX and Responsive Design Audit

- **Verification ID:** `VER-UI-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Test Browser:** Google Chrome `158.0.8127.37` (Headless Chromium on Windows NT 10.0.26300.0, `deviceScaleFactor = 1`)
- **Tested Build:** Production (`dist/ludo-arena/browser` served at `http://127.0.0.1:4310`)
- **Evidence Files:**
  - `audit/evidence/accessibility/browser-accessibility-and-responsive.json`
  - `audit/evidence/screenshots/` (`18` genuine rendered PNG screenshots)
- **Overall Verdict:** `PARTIAL` — Portrait mobile (`320–430px`), tablet portrait (`768×1024`), and Full HD / QHD desktop (`1920–2560px`) render cleanly with zero overflow, **but Mobile Landscape (`844×390`) suffers severe overlap and clipping (`REC-021`), `768px`-tall viewports (`1024×768`, `1366×768`) overflow vertically by `44px`, and key user flows (`Continue Game` `REC-004`, `Captured/Home` counters `REC-029`) are missing.**

---

## 1. Screen-by-Screen UX Evaluation

| Screen / Dialog | Screenshot Evidence | Status | UX Audit Findings |
|---|---|---|---|
| **Home Screen (Light & Dark)** | `01-home-light-1920x1080.png`, `02-home-dark-390x844.png`, `17-home-after-save-exit-1366x768.png` | PARTIAL (`REC-004`) | Clean visual hierarchy and instant theme toggle. **Defects:** (1) `Play Offline` and `Play With Friends` both execute identical `setup(0)` (`app.html:19-20`), offering redundant entry points without distinguishing pass-and-play vs solo practice; (2) After `Save and exit`, **no `Continue Game` button appears** (`REC-004`), stranding saved sessions unless the user reloads the browser tab. |
| **Game Setup & Custom Probabilities** | `05-setup-advantage-custom-1366x768.png`, `06-setup-small-mobile-320x568.png` | PARTIAL (`REC-006`, `REC-023`) | Zero horizontal overflow even at `320×568` (`scrollWidth = 320px`). Asymmetric dice probabilities are clearly disclosed in amber callout box. **Defects:** (1) Custom six-chance inputs allow out-of-range values (`0`, `120`, blank) while displaying divergent percentages (`REC-006`); (2) Player name inputs allow empty strings and lack `maxlength` (`REC-023`); (3) Clicking `←` calls `save()` (`REC-014`). |
| **Active Game Board & Player Pods** | `07-vp-320x568-game.png` .. `16-vp-2560x1440-game.png` | PARTIAL (`REC-021`, `REC-029`) | Crisp 15×15 traditional Ludo board, glossy SVG pin tokens, 3D tumbled cube dice, and `BLUE & GREEN ADVANTAGE` disclosure pill. **Defects:** (1) `PlayerPanelComponent` omits `captured` and `finished` counts promised in `README.md:37` (`REC-029`); (2) Multi-token `.move-choices` pills (`Token 1`, `Token 2`) lack board token numbers (`REC-026`); (3) Board is capped at `560×560px` on `2560×1440` (`21.9%` of width), leaving wide empty margins on QHD displays. |
| **Rules & Settings Modals** | `03-rules-modal-1366x768.png`, `04-settings-modal-1366x768.png` | PARTIAL (`REC-014`, `REC-015`, `REC-019`) | Clean card layout with backdrop click dismissal. **Defects:** Rules omit three-sixes turn forfeiture (`REC-015`) and colored start-square protection (`REC-017`); Settings lacks `Escape` / focus trap (`REC-019`) and corrupts `ludo-arena-save` when opened from Home (`REC-014`). |
| **Winner Celebration Modal** | `18-winner-celebration-1366x768.png` | PARTIAL (`REC-009`, `REC-019`) | Clear podium ranking (`#1..#4`) with color dots. **Defect:** `Play Again` (`replayMatch()`) loses customized player setup when match was restored from `localStorage` (`REC-009`). |

---

## 2. Mandatory 10-Viewport Responsive Matrix (Measured on Production Build)

All measurements recorded directly from live DOM `getBoundingClientRect()` and `documentElement` scroll metrics in Chrome `158.0.8127.37` (`audit/evidence/accessibility/browser-accessibility-and-responsive.json`):

| Device Category | Viewport (`W × H`) | Screenshot | Horiz. Overflow | Vert. Overflow | Board Size (`px`) | Cell Size (`px`) | Pod Height (`px`) | Footer Clipped? | Verdict |
|---|---|---|---|---|---:|---:|---:|---|---|
| Small mobile | `320 × 568` | `07-vp-320x568-game.png` | None (`320`) | None (`0 px`) | `320 × 320` | `21.33` | `64.0` | No (`562 <= 568`) | **PASS** *(tight cell target)* |
| Standard mobile | `360 × 800` | `08-vp-360x800-game.png` | None (`360`) | None (`0 px`) | `360 × 360` | `24.00` | `64.0` | No (`794 <= 800`) | **PASS** |
| Modern mobile | `390 × 844` | `09-vp-390x844-game.png` | None (`390`) | None (`0 px`) | `390 × 390` | `26.00` | `64.3` | No (`838 <= 844`) | **PASS** |
| Large mobile | `430 × 932` | `10-vp-430x932-game.png` | None (`430`) | None (`0 px`) | `430 × 430` | `28.67` | `70.9` | No (`926 <= 932`) | **PASS** |
| **Mobile landscape** | **`844 × 390`** | `11-vp-844x390-game-landscape.png` | None (`844`) | **`+88 px` (`478 > 390`)** | **`240 × 240`** | **`16.00`** | **`84.0`** | **YES (`476 > 390`)** | **FAIL (`REC-021`)** |
| Tablet portrait | `768 × 1024` | `12-vp-768x1024-game.png` | None (`768`) | None (`0 px`) | `560 × 560` | `37.33` | `84.0` | No (`1016 <= 1024`) | **PASS** |
| **Tablet landscape** | **`1024 × 768`** | `13-vp-1024x768-game.png` | None (`1024`) | **`+44 px` (`812 > 768`)** | `533 × 533` | `35.53` | `84.0` | **YES (`803.7 > 768`)** | **FAIL (`REC-021`)** |
| **Laptop** | **`1366 × 768`** | `14-vp-1366x768-game.png` | None (`1366`) | **`+44 px` (`812 > 768`)** | `533 × 533` | `35.53` | `84.0` | **YES (`803.7 > 768`)** | **FAIL (`REC-021`)** |
| Full HD desktop | `1920 × 1080` | `15-vp-1920x1080-game.png` | None (`1920`) | None (`0 px`) | `560 × 560` | `37.33` | `84.0` | No (`1072 <= 1080`) | **PASS** |
| Large desktop | `2560 × 1440` | `16-vp-2560x1440-game.png` | None (`2560`) | None (`0 px`) | `560 × 560` | `37.33` | `84.0` | No (`1432 <= 1440`) | **PASS** |

---

## 3. Root-Cause Diagnosis of Landscape & `768px` Vertical Clipping (`REC-021`)

1. **Mobile Landscape (`844 × 390`, `11-vp-844x390-game-landscape.png`):**
   - `ludo-board.component.css:276-287` keeps `.board-shell` in `flex-direction: column` (pods stacked *above* and *below* the board instead of flanking its left and right sides where `604px` of horizontal space sits empty!).
   - Simultaneously, `.dice-box` uses `clamp(64px, 16.5vw, 84px)` (`player-panel.component.css:86-87`), evaluating `16.5vw` against `844px` width -> **`84px` tall**!
   - Because `.pods-row` shrinks to `width: 240px` (`calc(100svh - 150px)`) while each left/right pod is `~138px` wide (`276px` combined), **Green and Yellow's dice boxes physically collide and overlap in the center**, quadrant player names truncate and overlap yard tokens (`"Gree..."`, `"Yello..."`), board cells shrink to an unusable **`16 × 16 px`**, and `.pods-bottom` + `.game-footer` overflow `88px` below the viewport!
2. **Tablet Landscape (`1024 × 768`) & Laptop (`1366 × 768`):**
   - `ludo-board.component.css:35` budgets `235px` of vertical chrome (`width: min(100%, calc(100svh - 235px), 560px)`), yielding a `533px` board at `768px` height.
   - However, actual vertical chrome is `38px (topbar) + 84px (top pods) + 31px (2× gaps) + 84px (bottom pods) + 28px (footer) + 14px (padding) = 279px` — exceeding `235px` by **`44px`**, pushing `.game-footer` (`bottom: 803.7px`) off-screen!
