# 15 — Keyboard-Only Gameplay & Screen-Reader Semantics Verification (`P05.10`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Automated Regression Suites:**
  - `src/app/shared/directives/dialog-focus.regression.spec.ts`
  - `src/tests/regression/ui-compatibility/keyboard-gameplay.regression.spec.ts`
  - Browser Workflow 20 (`audit/scripts/run-phase05-verification.mjs`)

---

## 1. Zero-225-Tab-Stop Board Interaction Model

A 15×15 Ludo board contains 225 visual grid cells. Making all 225 cells focusable would force keyboard and switch-access users to press `Tab` hundreds of times per turn. Phase 05 enforces an ergonomic two-path keyboard architecture:

1. **Disabled Non-Actionable Cells (`0` Idle Board Tab Stops):** `BoardCellComponent` and `.yard-slot-btn` bind `[disabled]="!canSelect()"`. During `WAITING_FOR_ROLL`, `ROLLING`, `MOVING`, and computer turns, **0 out of 225 board cells** participate in the `Tab` order — focus moves directly from topbar controls to the active player's 3D dice button (`.dice-3d-stage:not([disabled])`).
2. **Always-Available Legal-Token Action Bar (`.move-choices`):** Whenever a human player enters `SELECTING_TOKEN` with **1 or more** legal moves (`legalMoveOptions().length >= 1`), dedicated `<button class="move-choice">` controls render in `.move-choices-slot` with rich screen-reader `aria-label` descriptions:
   - Yard release: `"Move Red Player Token 1: release from yard onto protected start square"`
   - Safe landing: `"Move Red Player Token 2: land on a protected safe square"`
   - Capture: `"Move Red Player Token 3: capture 1 opponent token and earn bonus roll"`
   - Home lane / Finish: `"Move Red Player Token 4: enter final Home triangle and finish token"`

## 2. Verified Live Browser Keyboard Workflow (`Workflow 20`)

In Chromium `158.0.8127.37`, Workflow 20 executed turn selection, match victory, initial focus entry onto `Play Again` inside `WinnerCelebrationComponent`, and match replay using pure `page.keyboard.press('Tab')` and `page.keyboard.press('Enter')` in `< 15` tab stops with `0` mouse clicks.
