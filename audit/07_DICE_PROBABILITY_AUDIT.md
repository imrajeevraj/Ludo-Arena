# 07 — Dice Probability and Randomness Audit

- **Verification ID:** `VER-PRB-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:** `src/app/core/services/dice.service.ts`, `src/app/core/services/dice-animation.service.ts`, `src/app/core/models/game.models.ts`, `src/app/app.ts`
- **Evidence Files:**
  - `audit/evidence/probability/dice-probability-1.6M.json` (`1,800,000` simulated rolls)
  - `audit/evidence/simulations/match-simulations-70k.json` (`70,000` simulated full matches)
- **Overall Verdict:** `PARTIAL` — Core random sampling, CSPRNG usage (`crypto.getRandomValues`), Classic fairness, and Mild/Strong/Custom normalized distributions are **statistically verified across 1.6M+ rolls**, **but UI custom-input validation (`REC-006`) and `smartBoost` flag isolation (`REC-012`, `REC-013`) have confirmed defects.**

---

## 1. Randomness Architecture & Statistical Methodology

- **Production Randomness Source (`dice.service.ts:51-54`):** Uses `crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000` (uniform 32-bit unsigned integer mapped to $[0, 1)$ with $2^{-32}$ granularity, zero modulo bias across $[0, 2^{32})$), with fallback to `Math.random()` only if Web Crypto is unavailable, and `setRandomSource()` for deterministic seeded testing.
- **Seeded Test Methodology:**
  - PRNG: `Mulberry32`, deterministic seed `20261126`.
  - Sample size: $N = 100,000$ rolls per `(mode, color)` cell across `4 modes × 4 colors = 16 cells` = **`1,600,000` primary rolls**, plus `200,000` strategic-bonus audit rolls = **`1,800,000` total rolls**.
  - Statistical Test: Pearson Chi-Square goodness-of-fit ($\chi^2 = \sum_{i=1}^6 \frac{(O_i - E_i)^2}{E_i}$, $\text{df} = 5$) with exact analytical upper-tail $p$-value.
  - Multiple-Comparison Control: Family-wise error rate $\alpha_{\text{FWER}} = 0.01$ across $m = 16$ independent tests -> **Bonferroni threshold $\alpha_{\text{Bonf}} = 0.01 / 16 = 0.000625$** (also checked against unadjusted nominal $\alpha = 0.05$).

---

## 2. Goodness-of-Fit Results (`1,600,000` Primary Seeded Rolls)

**All 16 `(mode, color)` cells passed both the Bonferroni threshold ($p \ge 0.000625$) and the unadjusted nominal threshold ($p \ge 0.05$):**

| Mode | Color | Target $P(1..5)$ | Target $P(6)$ | Observed $\hat{P}(6)$ | Max $|\hat{P}_i - P_i|$ | Exp. Mean | Obs. Mean | Obs. SD | $\chi^2 (\text{df}=5)$ | $p$-value | Result |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Classic | Red | `0.166667` | `0.166667` | `0.167720` | `0.002477` | `3.500` | `3.49988` | `1.71342` | `9.6904` | `0.084497` | PASS |
| Classic | Green | `0.166667` | `0.166667` | `0.168620` | `0.001953` | `3.500` | `3.50471` | `1.70891` | `5.8051` | `0.325650` | PASS |
| Classic | Yellow | `0.166667` | `0.166667` | `0.164070` | `0.002597` | `3.500` | `3.49614` | `1.70368` | `6.8100` | `0.235162` | PASS |
| Classic | Blue | `0.166667` | `0.166667` | `0.166000` | `0.000843` | `3.500` | `3.50016` | `1.70677` | `0.7868` | `0.977868` | PASS |
| Mild | Red | `0.180000` | `0.100000` | `0.099710` | `0.001210` | `3.300` | `3.29637` | `1.61399` | `1.5835` | `0.903239` | PASS |
| Mild | Green | `0.150000` | `0.250000` | `0.251330` | `0.002900` | `3.750` | `3.74369` | `1.78989` | `10.1680` | `0.070612` | PASS |
| Mild | Yellow | `0.180000` | `0.100000` | `0.099430` | `0.000760` | `3.300` | `3.29772` | `1.61480` | `0.9168` | `0.968990` | PASS |
| Mild | Blue | `0.150000` | `0.250000` | `0.251370` | `0.001570` | `3.750` | `3.75724` | `1.78440` | `2.7480` | `0.738764` | PASS |
| Strong | Red | `0.184000` | `0.080000` | `0.080550` | `0.002530` | `3.240` | `3.24066` | `1.57970` | `6.8759` | `0.230035` | PASS |
| Strong | Green | `0.130000` | `0.350000` | `0.352600` | `0.002600` | `4.050` | `4.05707` | `1.83077` | `3.1913` | `0.670524` | PASS |
| Strong | Yellow | `0.184000` | `0.080000` | `0.079840` | `0.002370` | `3.240` | `3.24581` | `1.57934` | `4.6045` | `0.466024` | PASS |
| Strong | Blue | `0.130000` | `0.350000` | `0.347250` | `0.002750` | `4.050` | `4.04331` | `1.82681` | `5.4537` | `0.363048` | PASS |
| Custom (40/5) | Red | `0.190000` | `0.050000` | `0.050610` | `0.000610` | `3.150` | `3.15128` | `1.52789` | `1.1764` | `0.947125` | PASS |
| Custom (40/5) | Green | `0.120000` | `0.400000` | `0.400270` | `0.001130` | `4.200` | `4.20567` | `1.82987` | `2.9373` | `0.709651` | PASS |
| Custom (40/5) | Yellow | `0.190000` | `0.050000` | `0.050170` | `0.001110` | `3.150` | `3.15406` | `1.52573` | `1.5771` | `0.904003` | PASS |
| Custom (40/5) | Blue | `0.120000` | `0.400000` | `0.400000` | `0.000740` | `4.200` | `4.20199` | `1.83171` | `1.1488` | `0.949691` | PASS |

---

## 3. Full-Match Headless Simulation Results (`70,000` Matches)

Executed via `audit/scripts/run-phase00-simulations.ts` using the real `GameEngine`, `DiceProbabilityService`, and `BotPlayerService`, with cyclic starting-seat rotation (`m % 4`) to separate color probability effects from first-mover advantage (`maxTurns = 3,000`):

| Configuration (`10,000` matches each) | Completed / Stalled | Red Win % | Green Win % | Yellow Win % | Blue Win % | Seat 0..N Win % | Avg Rolls (p95) | Avg Captures | Six % | Avg Winner Turn |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| `4p_classic_medium` | `10,000 / 0` (`100%`) | `25.39%` | `25.42%` | `24.40%` | `24.79%` | `25.11 / 25.11 / 25.42 / 24.36` | `423.71` (`500`) | `5.63` | `16.648%` | `350.02` |
| `4p_mild_medium` | `10,000 / 0` (`100%`) | `1.09%` | `48.98%` | `1.16%` | `48.77%` | `25.38 / 25.92 / 24.81 / 23.89` | `423.24` (`502`) | `4.88` | `16.746%` | `308.62` |
| `4p_strong_medium` | `10,000 / 0` (`100%`) | `0.07%` | `50.31%` | `0.04%` | `49.58%` | `25.58 / 25.89 / 24.47 / 24.06` | `421.65` (`507`) | `4.22` | `19.021%` | `264.31` |
| `4p_custom_40_05_medium` | `10,000 / 0` (`100%`) | `0.00%` | `49.15%` | `0.00%` | `50.85%` | `26.09 / 25.86 / 23.91 / 24.14` | `463.31` (`575`) | `3.29` | `17.478%` | `245.42` |
| `2p_classic_medium` | `10,000 / 0` (`100%`) | `50.46%` | `49.54%` | `49.82%` | `50.18%` | `51.10 / 48.90` | `175.30` (`215`) | `0.85` | `16.660%` | `175.24` |
| `3p_classic_medium` | `10,000 / 0` (`100%`) | `33.76%` | `32.77%` | `33.35%` | `33.45%` | `33.72 / 33.85 / 32.43` | `293.15` (`350`) | `2.74` | `16.673%` | `260.96` |
| `4p_classic_ai_difficulty_matrix` | `10,000 / 0` (`100%`) | *Easy:* `16.30%` | *Med:* `31.89%` | *Hard:* `35.52%` | *(see P00.7)* | `25.57 / 24.90 / 24.97 / 24.56` | `461.42` (`555`) | `12.45` | `16.634%` | `373.91` |

**Key Empirical Insights:**
1. **Zero Stalled Matches & Zero Illegal Moves:** `70,000 / 70,000` matches terminated cleanly below the 3,000-roll ceiling (`maxRollsObserved = 767`), with `invalidMoveCount = 0`.
2. **First-Player Seat Effect:** In 2-player Classic mode, Seat 0 holds a modest natural Ludo first-turn edge (`51.10%` vs `48.90%`), while all 4 colors win equally (`49.54%–50.46%`) when starting seats are balanced.
3. **Magnitude of Disclosed Advantage Modes:** Because rolling `6` controls *both* yard release AND bonus rolls AND faster board traversal, even Mild Advantage (`25%` vs `10%` sixes) yields a **`97.75%` combined win rate** for Blue/Green (`48.98% + 48.77%`) vs `2.25%` for Red/Yellow in 4-player matches, and Strong Advantage (`35%` vs `8%`) yields **`99.89%`** combined Blue/Green wins (`11` Red/Yellow wins in `10,000` matches).

---

## 4. Custom Mode & `smartBoost` Findings (`REC-006`, `REC-012`, `REC-013`, `REC-016`)

1. **Custom Input Divergence (`REC-006` — CONFIRMED, High):**
   - `DiceProbabilityService.setCustom` (`dice.service.ts:19-27, 73-81`) properly validates positive finite weights and normalizes sums to `1.0`.
   - However, `App.applyDicePreset()` (`app.ts:186-193`) silently executes `if (blueSix <= 0 || blueSix >= 1 || redSix <= 0 || redSix >= 1) return;` without clamping or reporting an error when a user enters `0`, `-5`, `100`, `120`, or clears the input (`null`) in `app.html:72-73`.
   - Result: `app.html:76` displays the invalid number (e.g., `"Blue and Green: 120% chance of rolling 6"`) while `diceService.config` silently retains whatever preset was previously active! Furthermore, if `customBlueSix` is `NaN`, `NaN <= 0` and `NaN >= 1` both evaluate to `false`, throwing an uncaught `RangeError` inside `setCustom()`.
2. **Dormant `smartBoost` (`REC-013` — CONFIRMED, Low/Informational):**
   - `presets.mild` sets `smartBoost: 0.08` and `presets.strong` sets `smartBoost: 0.12` (`dice.service.ts:11-12`), and `roll(color, strategicBonus)` implements boost adjustments (`lines 39-50`).
   - However, `app.ts:263` calls `this.diceService.roll(activePlayer.color)` without `strategicBonus`; `smartBoost` is completely **dormant/unreachable** in application gameplay.
3. **Unguarded `strategicBonus` When `advantage: false` (`REC-012` — PARTIALLY_CONFIRMED, Low):**
   - When `setPreset('fair')` is called, `smartBoost` is `0`, so passing `strategicBonus = [6]` keeps observed $P(6)$ fair across 100,000 rolls (`red: 0.16292`, `green: 0.16876`, `yellow: 0.16772`, `blue: 0.16700`).
   - However, `dice.service.ts:38-50` does not gate `if (strategicBonus?.length)` on `this.config.advantage`. When `config.advantage` is `false` while `config.smartBoost = 0.12`, passing `strategicBonus = [6]` skewed observed $P(6)$ to **`25.59%` (Green) / `25.47%` (Blue)** vs **`13.82%` (Red) / `13.96%` (Yellow)** (`audit/evidence/probability/dice-probability-1.6M.json:754-759`).
