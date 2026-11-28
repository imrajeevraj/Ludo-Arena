# 06 — Advanced Match Setup Experience (`P05.4`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/app.html`, `src/app/app.ts`, `src/app/app.css`
- **Visual Evidence:** `audit/phase-05/evidence/after/05-setup-classic-players-light-1366x768.png`, `06-setup-custom-probability-1366x768.png`, `audit/phase-05/evidence/screenshots/dark-theme/setup-dark-1366x768.png`

---

## 1. Structured Single-Screen Match Creation Workflow

1. **Quick Duel Preset (`.preset-btn`):** Instant `Yellow (You) vs Red (AI)` 2-player setup.
2. **Table, AI & Rule Controls (`.setup-grid-row`):** Inline selectors for Player Count (`2`, `3`, `4`), AI Difficulty (`Easy`, `Medium`, `Hard` — keeping `Expert` unshipped per Constraint #10), and Consecutive-Sixes Rule (`3 Sixes Ends Turn` vs `No 3-Sixes Limit`).
3. **Illustrated Dice-Mode Cards (`.mode-grid`):**
   - **Classic (`mode-classic.svg`):** *"All players receive the same dice probabilities (16.67%)."*
   - **Blue & Green Advantage (`mode-advantage.svg`):** *"Blue & Green receive higher six-roll odds under selected preset."*
4. **Validated Custom Probability Configuration (`.advantage-settings`):**
   - Synchronized range sliders (`input[type="range"]`) and numeric inputs (`input[name="blueSix"]`, `input[name="redSix"]`) bounded to `1%–99%` via authoritative `DiceProbabilityService` validation (no duplicate UI math).
   - Dedicated `Reset (35% / 8%)` action (`resetCustomProbabilities()`).
   - Live disclosure of **all 6 faces' normalized probabilities**: both `6` (`activeBlueGreenSixPercent` / `activeRedYellowSixPercent`) and faces `1–5` (`activeBlueGreenOtherFacePercent` / `activeRedYellowOtherFacePercent`).
5. **Expressive Player Seat Cards (`.player-row`):**
   - Original color-coded SVG crest avatar (`avatar-red/green/yellow/blue.svg` with distinct shield/chevron/crown/compass silhouettes), trimmed `maxlength="40"` name input with automatic fallback, duplicate-preventing color selector (`isPlayerColorUsed`), and `Human` / `Computer` controller selector.
6. **Pre-Start Review Summary (`.setup-review-card`):** Displays total players, Human vs AI seat breakdown, dice mode, AI difficulty, sixes rule, and a non-intrusive notice whenever an existing saved match will prompt confirmation before replacement.
