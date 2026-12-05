# 07 — Board Rendering & Coordinate Optimization (`P04.6` / `REC-026`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Primary Defect Target:** `REC-026` (`O(225 × 3 × 16)` unmemoized `LudoBoardComponent` evaluations per animation frame)
- **Implementation Files:**
  - `src/app/core/engine/board-geometry.ts` (`100.00%` line / `96.61%` branch coverage)
  - `src/app/features/game/ludo-board.component.ts`
  - `src/app/features/game/active-motion-overlay.component.ts`
  - `src/app/features/game/capture-effects.component.ts`, `movement-effects.component.ts`, `token.component.ts`, `dice-3d.component.ts`
- **Regression Test:** `src/tests/regression/animation-recovery/rec026-board-optimization.regression.spec.ts`

---

## 1. Root Cause Eliminated (`REC-026`)

Prior to Phase 04, `LudoBoardComponent` called `tokensAt(r, c)`, `selectableTokens(r, c)`, `cellLabel(r, c)`, `cellClass(r, c)`, `isStarCell(r, c)`, and `entryArrowClass(r, c)` inline across `225` cells (`153` active cells) while binding high-frequency `tokenAnimation.activeMotion()` directly in the same template — producing **`~7,344` coordinate evaluations per animation frame (`~440,000/sec` at 60Hz)** plus per-frame `style.left.%` / `style.top.%` layout recalculations.

## 2. Seven-Layer Rendering Separation & Memoization

1. **Consolidated Coordinate Engine (`board-geometry.ts`):** Eliminated duplicated `toDisplayCoord`, `getYardSlotDisplayCoord`, `PIN_PALETTE`, `CLOCKWISE_COLORS`, and `DICE_FACE_ROTATIONS` across `app.ts`, `ludo-board.component.ts`, `token-animation.service.ts`, `token.component.ts`, `player-panel.component.ts`, and `dice-3d.component.ts`.
2. **Static Geometry Memoization (`staticCells` `computed()`):** Precomputes all `225` cell descriptors (`cellClasses`, `isStar`, `entryArrowColor`, `defaultAriaLabel`) **once per orientation (`bottomLeftColor()`)** — `0` work per turn or per frame.
3. **O(<=16) Logical Token Map (`cellRenderMap` `computed()`):** Iterates only the `<= 16` active tokens once per logical turn revision (`revision()`, `validTokens()`, `activeTokenKey()`, `capturedTokenKeys()`), outputting a `ReadonlyMap<string, MemoizedCellRenderState>`.
4. **Isolated `OnPush` Active Motion Overlay (`ActiveMotionOverlayComponent`):** Owns 100% of 60/144Hz signals (`activeMotion`, `capturedMotions`, `trails`, `landingPulses`, `captureBursts`, `underGlow`). Verified in `rec026-board-optimization.regression.spec.ts`: across `40` consecutive 60Hz hop frames, **`LudoBoardComponent.cellMapComputations` increased by `0` (`100.00%` reduction in per-frame board scans)**.
5. **GPU Compositor Positioning (`translate3d`) & Selective `will-change`:** Replaced `style.left.%`/`style.top.%` on hopping tokens, captured tokens, trails, landing pulses, and under-glow with `cellOverlayTransform()` (`translate3d(col*100%, row*100%, 0)`), and restricted `will-change: transform` strictly to actively moving/rolling elements.
6. **Coalesced `ResizeObserver`:** Coalesces resize callbacks to at most one `requestAnimationFrame` update and disconnects cleanly in `ngOnDestroy()`.

## 3. Measured Browser Rendering Impact (`Chrome 158.0.8127.37`)

- **Per-frame `LudoBoardComponent` coordinate evaluations during token hop:** `7,344 / frame` -> **`0 / frame` (`-100.0%`)**
- **CDP `LayoutDuration` (dice + 6-step capture benchmark):** `25.1 ms` -> **`14.9 ms` (`-40.6%`)**
- **Browser `JSHeapUsedSize`:** `16.21 MB` -> **`14.38 MB` (`-11.3%`)**
