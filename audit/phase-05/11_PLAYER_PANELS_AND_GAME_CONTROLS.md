# 11 — Player Panels, Dice Pods & Accessible Turn Controls (`P05.7` & `REC-029`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/features/game/player-panel.component.ts` & `.css`, `src/app/features/game/dice-3d.component.ts`, `src/app/features/game/ludo-board.component.ts`
- **Verification Suites:** `src/app/features/game/player-panel.spec.ts`, `src/tests/regression/ui-compatibility/keyboard-gameplay.regression.spec.ts`

---

## 1. Expressive Player Panel Architecture (`REC-029` — `RESOLVED`)

Each `PlayerPanelComponent` (`role="region"`) now surfaces complete, factual, engine-derived player telemetry without fictional progression bars or XP:

1. **Original SVG Crest Avatar:** Color- and shape-distinct emblem (`avatar-red/green/yellow/blue.svg`) plus an `AI` badge chip on computer seats.
2. **Player Name & Controller Role Badge:** Truncation-safe name (`[title]`) paired with `HUMAN`, `AI·EASY`, `AI·MED`, or `AI·HARD` reflecting actual active difficulty.
3. **Factual Engine Progress Counters (`REC-029`):**
   - `X / 4 Home` (`aria-label="Tokens finished: X / 4"`) bound via primitive `[finishedCount]` signal input so `OnPush` updates immediately even on bonus-roll turns.
   - `⚔ Y` (`aria-label="Captures: Y"`) bound via primitive `[capturedCount]` signal input.
4. **Color-Independent Turn & Bot Lifecycle Pill (`.turn-status-pill`):**
   - Human active states: `YOUR TURN` -> `ROLLING...` -> `PICK TOKEN` -> `MOVING...`.
   - Computer active states: `THINKING...` -> `ROLLING...` -> `THINKING...` -> `MOVING...`.
   - Completed player state: `FINISHED ✓`.
5. **Authoritative 3D Dice Pod (`Dice3DComponent`):** Preserves Phase 04 quaternion/5-stage `rAF` dice engine (`36/36` face transitions), shares single `PIP_PATTERNS` constant with `App.diceDots`, and adds high-contrast `#FDE047` `:focus-visible` outlines.
6. **Dedicated Legal-Token Action Pills (`.move-choices`):** Rendered for **all** human `SELECTING_TOKEN` states (`validTokens().length >= 1`), providing descriptive labels (`Token 1 · Exit Yard ★`, `Token 2 · Safe ★`, `Token 3 · Capture!`, `Token 4 · Finish Home!`) with zero need to tab across 225 grid cells.
