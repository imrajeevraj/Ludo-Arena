# 03 — Tactical Board Analysis & Canonical Geometry (`P03.3`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.3`
- **Source Files:**
  - `src/app/core/ai/engine/board-analyzer.ts`
  - `src/app/core/ai/engine/move-generator.ts`
  - `src/app/core/ai/engine/board-analyzer.spec.ts`

---

## 1. Canonical Geometry & Precomputed Lookup Tables

`BoardAnalyzer` derives all positional coordinates directly from `GameEngine`'s authoritative constants (`COMMON_PATH`, `START_OFFSETS`, `SAFE_SQUARES`, and `HOME_PATHS`) and precomputes two static O(1) lookup tables at module initialization:

1. **`PRECOMPUTED_COORDS[color][position]` (`4 colors × 58 positions`):**
   - Maps every `(color, position)` pair (`0 <= position <= 57`) to its immutable logical board coordinate `[row, col]`.
   - For `0 <= position <= 51`: `COMMON_PATH[(START_OFFSETS[color] + position) % 52]`.
   - For `52 <= position <= 57`: `HOME_PATHS[color][position - 52]`.
   - For `position === -1` (yard): returns `null`.
   - Verified in `board-analyzer.spec.ts` to match `GameEngine.prototype.getCoordinate(color, position)` 100% across all `4 × 58 = 232` valid cells.
2. **`PRECOMPUTED_SAFE_FLAGS[color][position]`:**
   - Precomputes `position < 52 && SAFE_SQUARES.has(`${row},${col}`)` for every color and logical step (`0..57`).
   - Across every color, the 8 protected safe squares (`4` colored start squares + `4` star squares) correspond to relative common-path steps `{ 0, 8, 13, 21, 26, 34, 39, 47 }`.
3. **Display-Orientation Invariance:**
   - All board analysis operates strictly on logical coordinates (`0..14 × 0..14` engine grid and `-1..57` relative path steps), never on rotated screen coordinates (`toDisplayCoord`), guaranteeing identical tactical decisions across all 4 board orientations (`red`, `green`, `yellow`, `blue` bottom-left anchor).

---

## 2. Candidate Move Positional Intelligence (`TacticalMoveCandidate`)

For each legal move `tokenIndex` on roll `dice`, `BoardAnalyzer.analyzeCandidateMove()` computes 18 positional and tactical attributes:

| Attribute | Definition & Tactical Purpose |
|---|---|
| `fromPosition` / `toPosition` | Starting (`-1..56`) and destination (`0..57`) logical positions |
| `fromCoordinate` / `toCoordinate` | Canonical `[row, col]` board coordinates |
| `progressGained` | `1` on yard release (`-1 -> 0`), or `dice` (`1..6`) on track advancement |
| `isReleaseMove` | `true` iff `fromPosition === -1 && toPosition === 0` (`dice === 6`) |
| `fromSafeSquare` / `toSafeSquare` | Whether origin or destination is one of the 8 protected `SAFE_SQUARES` |
| `toOpponentOccupiedSafeSquare` | `true` when `toSafeSquare` already holds an opponent token (yields `0` captures and places an opponent at distance `0` behind the token on future moves) |
| `entersHomeLane` | `fromPosition < 52 && toPosition >= 52 && toPosition < 57` (crosses into permanent safety) |
| `staysInHomeLane` | `fromPosition >= 52 && toPosition >= 52 && toPosition < 57` |
| `finishesToken` | `toPosition === 57` (exact home completion) |
| `isMatchWinningMove` | `finishesToken && player.finished === 3` (completes 4th token and wins match) |
| `capturedTargets` / `captureCount` | All opponent tokens legally captured at `toCoordinate`, enriched with `isLeadingOpponent` and `opponentFinishedCount` |
| `grantsBonusTurn` | Whether the move earns a bonus roll (`dice === 6` without exceeding `maxConsecutiveSixes`, or `extraTurnOnCapture && captureCount > 0`) |
| `friendlyStackCountAtDestination` | Number of friendly tokens already occupying `toPosition` |
| `threatBefore` / `threatAfter` | Full probability-aware `PositionThreatAssessment` at `fromPosition` and post-capture `toPosition` |
