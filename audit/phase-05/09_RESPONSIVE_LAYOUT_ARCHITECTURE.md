# 09 — Responsive Desktop, Tablet & Mobile Layout Architecture (`P05.6`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/features/game/ludo-board.component.css`, `src/app/features/game/player-panel.component.css`, `src/app/app.css`
- **Verification Data:** `audit/phase-05/responsive-verification.json`, `audit/phase-05/evidence/browser/phase05-full-browser-verification.json`

---

## 1. Container- & Orientation-Driven CSS Grid Architecture

Rather than relying on device-name assumptions or `overflow: hidden` hacks, Ludo Arena adapts continuously to available viewport width (`vw`) and dynamic viewport height (`svh` / `dvh`):

1. **Portrait Stack (`orientation: portrait`):**
   - Vertical flex column: `.game-topbar` | `.pods-top` | square `.board` | `.pods-bottom` | reserved `.move-choices-slot` | `.game-footer`.
   - `--portrait-board-size` subtracts exact measured vertical chrome (`292px` on tablet portrait `>=441px`, `254px` on standard mobile `<=440px`, `256px` capped at `300px` on extra-short `320×568`), scaling the square board up to `640×640 px` on `768×1024` tablets.
2. **Side-Flanking 3-Column Landscape & Desktop Grid (`@media (orientation: landscape) and (min-width: 480px)`):**
   - `.board-shell` switches to `grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)` with `.pods-row { display: contents }`, anchoring `tl`/`bl` pods to the left of `.board` and `tr`/`br` pods to the right of `.board`, with `.move-choices-slot` spanning cleanly beneath.
   - Standard/Desktop landscape (`min-height: 521px`) scales `.board` via `clamp(220px, min(calc(100dvh - 144px), calc(100vw - 472px)), 840px)` — expanding the board to **`840×840 px` (`56 px` cells)** on `1920×1080` and `2560×1440` displays (up `+50%` from the legacy `560 px` cap).
   - Compact mobile landscape (`max-height: 520px`) scales `.board` via `clamp(196px, min(calc(100dvh - 96px), calc(100vw - 324px)), 380px)` with compact pod metrics.
3. **Zero Gameplay Layout Shift (`CLS = 0.00 px`):**
   - `.move-choices-slot` reserves consistent vertical space across `WAITING_FOR_ROLL` and `SELECTING_TOKEN`, yielding **`0.00 px`** board top delta during gameplay transitions.
