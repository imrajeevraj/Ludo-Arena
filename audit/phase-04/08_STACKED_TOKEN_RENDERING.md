# 08 — Stacked Token Rendering & Interaction Fidelity (`P04.7`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:**
  - `src/app/core/engine/board-geometry.ts` (`computeStackTokenLayout`)
  - `src/app/features/game/ludo-board.component.ts` (deterministic sort `playerId` then `token`)
  - `src/app/features/game/token.component.ts` (smooth stack-shift CSS transition)
- **Verification:** `src/app/core/engine/board-geometry.spec.ts`, `src/tests/regression/animation-recovery/rec026-board-optimization.regression.spec.ts`

---

## 1. Legal Occupancy & Deterministic Layout (`1..16` Tokens)

Under canonical Ludo Arena rules, up to **`16` tokens** (`4` players × `4` tokens) can legally share a single protected safe square simultaneously. `computeStackTokenLayout(stackIndex, stackCount)` guarantees distinct, non-overlapping deterministic coordinates for every occupancy count:

| Occupancy | Layout Pattern | Scale | Distinct Offsets Verified |
|---|---|---:|---|
| `1` token | Centered `(0, 0)` | `1.00` | `1 / 1` |
| `2` tokens | Horizontal pair `(-5px, 0), (+5px, 0)` | `0.88` | `2 / 2` |
| `3` tokens | Triangle `(-6, +2), (0, -3), (+6, +2)` | `0.80` | `3 / 3` |
| `4` tokens | `2 × 2` quad `(±6, -3/+4)` | `0.78` | `4 / 4` |
| `5..16` tokens | Deterministic `3`-col (`<=6`) or `4`-col (`7..16`) centered grid fan | `0.68` / `0.58` | `6/6` & `16/16` |

## 2. Stability, Transitions & Authorization

- **Stable Identity Sorting:** `cellRenderMap` sorts stacked tokens deterministically by `(playerId, tokenIndex)` so token positions never jitter or reorder randomly between frames.
- **Smooth Entry/Exit Transitions:** Static stacked tokens apply `transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1)` (disabled during `.state-jumping`/`.state-captured` and `@media (prefers-reduced-motion: reduce)`), smoothly adjusting remaining stack neighbors without duplicate token rendering (`activeTokenKey` / `capturedTokenKeys` hide the in-flight token in the static layer).
- **Human vs Computer Authorization:** Verified in `rec026-board-optimization.regression.spec.ts` that mixed-color stacks expose legal human moves (`selectableTokens` + `.move-choices` fallback buttons) and strictly block selection (`0` selectable tokens) on computer turns.
