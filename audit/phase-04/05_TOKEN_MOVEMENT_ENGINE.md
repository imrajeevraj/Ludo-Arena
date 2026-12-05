# 05 — Advanced Token Movement Engine (`P04.4`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:**
  - `src/app/core/services/token-animation.service.ts`
  - `src/app/core/engine/board-geometry.ts` (`100.00%` line coverage)
- **Verification:** `src/app/core/services/token-path-animation.spec.ts`, `audit/phase-04/path-verification.json`

---

## 1. Continuous Single-Timeline Per-Cell Hopping

Replaced all four `setTimeout` polling loops in `TokenAnimationService` with a single continuous `AnimationScheduler.runTimeline()` sequence spanning `N` consecutive cell hops plus final elastic landing settle:

| Movement Event | Tuned Duration | Elevation & Squash/Stretch |
|---|---:|---|
| Normal cell hop (`1..6` steps) | **`135 ms`** *(target `110–150 ms`)* | `parabolicHop(t, 0.40)` (`-4 · h · t · (1-t)`), takeoff/midair scale `1.07`, landing compression `0.92Y / 1.07X` |
| First yard-release arc | **`215 ms`** *(target `180–250 ms`)* | `parabolicHop(t, 0.54)`, scale `1.08`, starting from exact yard slot center |
| Final landing settle | **`85 ms`** *(target `70–120 ms`)* | `dampedSpring` rebound from landing compression back to exact `1.00 / 1.00` |
| Tracked finish-pop flourish | `650 ms` *(tracked handle)* | Stored in `finishPopHandles` `Set<AnimationHandle>` and 100% cleared on `cancel()` (`REC-020`) |

## 2. Low-Frequency Identity Signals (`REC-026`)

`TokenAnimationService` separates high-frequency 60/144Hz interpolation (`activeMotion`, `capturedMotions`) from low-frequency start/end identity signals (`activeTokenKey`, `capturedTokenKeys`). `LudoBoardComponent` subscribes ONLY to the low-frequency identity signals, while `ActiveMotionOverlayComponent` consumes the 60/144Hz frames exclusively via GPU `translate3d`.

## 3. 50,000-Case Bulk Path Verification (`audit/phase-04/path-verification.json`)

- **Total Cases Verified:** **`50,000`** across all `4` player colors and all `4` board orientations (`5,000` yard releases, `5,000` corner transitions, `5,000` exact finishes, `2,175` home-lane entries).
- **Skipped Required Cells:** **`0`**
- **Incorrect Logical Paths:** **`0`**
- **Incorrect Final Positions:** **`0`**
- **Canonical Corner Geometry Note:** The 4 inner cross-arm junctions (`[6,5]->[5,6]`, `[5,8]->[6,9]`, `[8,9]->[9,8]`, `[9,6]->[8,5]`) are canonical `(|dr|=1, |dc|=1)` Ludo track steps verified step-by-step against `GameEngine.getStepCoordinates()` with zero unintended corner cutting.
