# 05 — Dice Probability Validation & Classic Fairness Integrity (`P01.5`)

- **Work Package:** `P01.5`
- **Addressed Defects:** `REC-006` (High — `RESOLVED`), `REC-012` (Low — `RESOLVED`), `REC-013` (Low — `RESOLVED`)
- **Modified Source Files:**
  - `src/app/core/services/dice.service.ts`
  - `src/app/app.ts`
  - `src/app/app.html`
  - `src/tests/regression/dice-validation/dice-validation.regression.spec.ts`

---

## 1. Root Cause Analysis

1. **Custom Probability UI/Engine Divergence (`REC-006`):**
   - `App.applyDicePreset()` silently returned when `blueSix <= 0 || blueSix >= 1 || redSix <= 0 || redSix >= 1`, leaving `diceService.config` on a stale preset (`35% / 8%`) while the Setup UI rendered the user's invalid numbers (`120% / 0%`). Passing `NaN` bypassed `<= 0 || >= 1` and threw an unhandled `RangeError`.
   - `DiceProbabilityService.setPreset()` shallow-copied preset objects (`{ ...this.presets[name] }`), leaving nested `blueGreen` and `redYellow` face maps shared by reference.
2. **Classic Fairness Leakage Under Optional `strategicBonus` (`REC-012`):**
   - `DiceProbabilityService.roll(color, strategicBonus)` reset `probabilities` to `fair` when `!this.config.advantage`, but then executed `if (strategicBonus?.length)` unconditionally using `this.config.smartBoost` (`26.58%` Blue/Green sixes vs `14.12%` Red/Yellow sixes when `advantage: false` and `smartBoost: 0.12`).
3. **Dormant Undisclosed `smartBoost` Preset Values (`REC-013`):**
   - `presets.mild` (`0.08`) and `presets.strong` (`0.12`) configured non-zero `smartBoost` modifiers that were unreachable in normal gameplay (`App.rollDice` never passes `strategicBonus`) and undisclosed in UI copy.

---

## 2. Implemented Remediation

1. **Deep-Cloned Presets & Validated Custom Percentages (`dice.service.ts:6-175`):**
   - Added `isValidCustomSixPercent(value)` enforcing finite numeric values in `[1, 99]`.
   - Added `cloneConfig()` so `this.config` and `setPreset()` always deep-clone nested `blueGreen` and `redYellow` maps.
   - Added `setCustomSixPercentages(blueGreenSixPct, redYellowSixPct, smartBoost = 0)` computing exact `(1 - p6) / 5` weights for faces `1..5` and verifying normalized probability totals equal `1.0` within `1e-9`.
2. **Single-Source-of-Truth UI Disclosure & `Start Game` Gate (`app.ts:192-265` & `app.html:70-82,105,114`):**
   - Non-finite or cleared custom inputs set `customProbabilityError` (`role="alert"`) and disable `Start Game` via `[disabled]="!canStartGame()"` (and reject direct `startGame()` calls).
   - Out-of-range finite numeric inputs entered into custom fields are clamped into integer `[1, 99]`, applied immediately to `diceService`, and accompanied by a visible `customProbabilityNotice` (`role="status"`) explaining the adjustment so UI state and `diceService.config` never diverge.
   - Bound Setup disclosure (`{{ activeBlueGreenSixPercent }}%` / `{{ activeRedYellowSixPercent }}%`) and in-game `BLUE & GREEN ADVANTAGE` badge (`diceService.config.advantage`) directly to `diceService.config`.
3. **Unconditional Classic Fairness Isolation & `smartBoost` Reconciliation (`dice.service.ts:16-39,94-119`):**
   - Set `smartBoost: 0` across all built-in presets (`fair`, `mild`, `strong`) and default `custom` (`REC-013`).
   - Isolated `!this.config.advantage || this.config.name === 'fair'` in `roll()` into an exclusive `if` branch that copies `presets.fair.blueGreen` (`1/6` per face) and bypasses `strategicBonus`, `smartBoost`, and color advantage unconditionally (`REC-012`).

---

## 3. Seeded `1,800,000`-Roll Statistical Verification

Executed `node audit/scripts/execute-phase01-simulations.mjs` (Mulberry32 seed `20261126`, `100,000` rolls per `(mode, color)` cell + `200,000` strategic-bonus isolation rolls = `1,800,000` rolls; family-wise $\alpha = 0.01$, Bonferroni threshold $\alpha = 0.000625$, $\text{df} = 5$):

| Mode | Color | Expected $P(6)$ | Observed $P(6)$ | Max $|\Delta P|$ | $\chi^2 (\text{df}=5)$ | $p$-value | Bonferroni Gate |
|---|---|---:|---:|---:|---:|---:|---|
| Classic | Red | `0.166667` | `0.167000` | `0.001493` | `3.1558` | `0.675984` | **PASS** |
| Classic | Green | `0.166667` | `0.166010` | `0.001787` | `4.1977` | `0.521315` | **PASS** |
| Classic | Yellow | `0.166667` | `0.165620` | `0.001207` | `1.9760` | `0.852452` | **PASS** |
| Classic | Blue | `0.166667` | `0.165750` | `0.001773` | `3.8299` | `0.574159` | **PASS** |
| Mild | Red | `0.100000` | `0.100350` | `0.001770` | `2.6581` | `0.752517` | **PASS** |
| Mild | Green | `0.250000` | `0.249430` | `0.001800` | `3.8548` | `0.570503` | **PASS** |
| Mild | Yellow | `0.100000` | `0.099860` | `0.001410` | `2.0754` | `0.838620` | **PASS** |
| Mild | Blue | `0.250000` | `0.249640` | `0.002010` | `4.5446` | `0.473939` | **PASS** |
| Strong | Red | `0.080000` | `0.079320` | `0.001920` | `3.2266` | `0.665099` | **PASS** |
| Strong | Green | `0.350000` | `0.350890` | `0.001240` | `2.4648` | `0.781788` | **PASS** |
| Strong | Yellow | `0.080000` | `0.080230` | `0.001430` | `2.4041` | `0.790866` | **PASS** |
| Strong | Blue | `0.350000` | `0.348900` | `0.001420` | `2.9999` | `0.699998` | **PASS** |
| Custom (40/5) | Red | `0.050000` | `0.049700` | `0.001450` | `1.5476` | `0.907512` | **PASS** |
| Custom (40/5) | Green | `0.400000` | `0.399900` | `0.001120` | `1.9765` | `0.852391` | **PASS** |
| Custom (40/5) | Yellow | `0.050000` | `0.050180` | `0.002640` | `5.6540` | `0.341366` | **PASS** |
| Custom (40/5) | Blue | `0.400000` | `0.399980` | `0.001590` | `3.6716` | `0.597599` | **PASS** |

- **Strategic Bonus Isolation (`200,000` rolls):**
  - `advantage: false` with forced `smartBoost: 0.12` and `strategicBonus: [6]`:
    - **Before (`Phase 00`):** Blue `0.26652`, Green `0.26584`, Red `0.14124`, Yellow `0.14328` (**FAIL** — asymmetric leak).
    - **After (`Phase 01`):** Red `0.16332`, Green `0.16740`, Yellow `0.16324`, Blue `0.16532` (**PASS** — uniform `1/6 = 0.16667`).
