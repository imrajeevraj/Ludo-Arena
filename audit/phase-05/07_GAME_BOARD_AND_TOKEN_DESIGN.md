# 07 — Premium Game Board & Token Visual Design (`P05.5`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:**
  - `src/app/features/game/ludo-board.component.ts` & `.css`
  - `src/app/features/game/board-cell.component.ts`
  - `src/app/features/game/token.component.ts`
  - `src/app/features/game/active-motion-overlay.component.ts`

---

## 1. Commercial-Grade Vector Board Styling

- **Midnight & Gold Frame:** Crisp `#F3C56C` Arena Gold outer bezel with `#0C1528` double border and soft tabletop elevation shadow, scaling smoothly from `216×216 px` on `568×320` up to `840×840 px` on Full HD / QHD desktops.
- **High-Clarity Quadrants & Yards:** Balanced gradient home quadrants (`#15803D`, `#D99B06`, `#B91C1C`, `#0369A1`), recessed `#F8FAFC` inner yard boxes with circular token sockets, and high-contrast stroked player labels.
- **Central Home Medallion (`.center-home`):** Precision 4-triangle finish target topped with a Midnight-and-Gold Arena star medallion.
- **Safe-Square Visual Language (`REC-017`):**
  - 4 mid-arm star squares render golden-tinted vector stars (`.cell-star`).
  - All 4 colored start squares render crisp white vector **Safe-Start Shield-Star** emblems (`.cell-safe-start`), communicating capture immunity via explicit shape rather than glow alone.

## 2. Token Identity & Zero-Reflow Rendering Preservation (`REC-026`)

- **Color-Independent Token Numerals (`1..4`):** `TokenComponent` now accepts `[tokenNumber]="1..4"` and renders a high-contrast numeral inside each pin's top orb (`#172033` on yellow, `#FFFFFF` with dark stroke on red/green/blue), allowing instant identification of `Token 1..4` on single cells, yards, and multi-token stacks without relying on color alone.
- **Preserved Phase 04 Layer Separation:** `LudoBoardComponent` retains `staticCells` (computed once per orientation) and `cellRenderMap` (`0` recomputations across 60/144Hz hop frames), while `ActiveMotionOverlayComponent` drives hopping and captured tokens exclusively via GPU-composited `translate3d(...)`.
