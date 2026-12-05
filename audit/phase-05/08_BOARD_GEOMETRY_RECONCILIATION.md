# 08 — Authoritative Board Geometry Reconciliation (`REC-017` & `REC-030`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/core/engine/board-geometry.ts`, `src/app/features/game/ludo-board.component.ts`, `src/app/features/game/board-cell.component.ts`, `src/app/app.html`
- **Verification Suite:** `src/app/features/game/game-board-geometry.spec.ts`

---

## 1. Exhaustive Safe-Square Reconciliation (`REC-017` — `RESOLVED`)

In `src/app/core/engine/game-engine.ts:14`, `SAFE_SQUARES` contains 8 canonical engine coordinates:

| Category | Canonical Engine Coords | Oriented Display Coords (All 4 Rotations) | Visual Marker | Default ARIA Label |
|---|---|---|---|---|
| Mid-arm Star Squares (`4`) | `(8,2), (2,6), (6,12), (12,8)` | `(8,2), (2,6), (6,12), (12,8)` | `.cell-star` (5-point star SVG) | `"Safe star square"` |
| Colored Start Squares (`4`) | `(6,1)` Red, `(1,8)` Green, `(8,13)` Yellow, `(13,6)` Blue | `(6,1)` TL, `(1,8)` TR, `(8,13)` BR, `(13,6)` BL | `.cell-safe-start` (Shield-star SVG) | `"Safe <color> start square"` |

Occupied safe squares also prefix their cell label with `"Safe square: ..."`, and the How to Play dialog (`src/app/app.html`) explicitly documents both the 4 white star squares and all 4 colored start squares. Verified across all `4 × 8 = 32` orientation-square pairs in `game-board-geometry.spec.ts`.

---

## 2. Home-Entry Arrow Design Decision & Alignment (`REC-030` — Reconciled)

- **Architectural Decision:** Preserve `GameEngine`'s 52-square `COMMON_PATH` (`0..51`) + 6-step `HOME_PATHS` (`52..57`, with **`57` as exact finishing position**) so 100% of historical V1/V2 persisted saves, AI heuristics, and 50,000 verified animation paths remain invariant, and **reconcile the visual board entry arrows to match canonical `pos = 51 -> pos = 52` geometry**.
- **Exact Coordinate Mapping (`getHomeEntryDisplayCells`):**
  - Previously, arrows were drawn on `(7,0), (0,7), (7,14), (14,7)` (`pos = 50`), one step *before* the actual inward turn.
  - Across all 4 orientations (`red`, `green`, `yellow`, `blue`), `pos = 51` maps rotationally invariantly to:
    - Top-Left player (`tl`): **`(6, 0)`** -> diagonal `arrow-dir-down-right` (`+45°`) into `(7, 1)` (`pos = 52`)
    - Top-Right player (`tr`): **`(0, 8)`** -> diagonal `arrow-dir-down-left` (`+135°`) into `(1, 7)` (`pos = 52`)
    - Bottom-Right player (`br`): **`(8, 14)`** -> diagonal `arrow-dir-up-left` (`-135°`) into `(7, 13)` (`pos = 52`)
    - Bottom-Left player (`bl`): **`(14, 6)`** -> diagonal `arrow-dir-up-right` (`-45°`) into `(13, 7)` (`pos = 52`)
  - Verified across all 16 `(orientation × playerColor)` combinations in `game-board-geometry.spec.ts` + all `50,000` animation paths (`0` mismatches).
