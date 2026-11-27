# 11 — Deterministic AI Tournament Results (`P03.10`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena — Phase 03 (Computer AI 2.0)
- **Raw Evidence Artifact:** `audit/phase-03/ai-tournament-results.json` (mirrored at `audit/phase-03/evidence/tournaments/ai-tournaments-70k.json`)
- **Runner:** `node audit/scripts/execute-phase03-simulations.mjs` (compiled from `audit/scripts/run-phase03-simulations.ts`)
- **Held-Out Evaluation Seeds:** `3001..3007` *(strictly separate from weight-tuning seeds `2001..2004`)*
- **Total Tournament Matches Executed:** **`70,000` attempted / `70,000` completed (`100.00%` termination rate, `0` stalled matches, `0` invalid moves)**
- **Total Execution Duration:** `1,377,971 ms` (`22.97` minutes across all 7 competitions)

---

## 1. Executive Summary of 70,000-Match Tournament Matrix

All **three mandatory shipped difficulty tiers** (`Easy`, `Medium`, `Hard`) exceeded every Phase 03 strength, legality, stability, and differentiation requirement by wide, statistically decisive margins (`p < 10^-130`):

| # | Competition | Held-Out Seed | Matches | Focal Competitor Win Rate (`95%` Wilson CI) | Baseline Competitor Win Rate | Target | Result | One-Sided `z` / `p` |
|---:|---|---:|---:|---|---:|---:|---|---|
| 1 | **New Medium vs New Easy** (`2P Classic`) | `3001` | `10,000` | **`85.84%`** (`85.14% – 86.51%`) | `14.16%` | `>= 55.0%` | **PASS** | `z = 71.68`, `p ≈ 0` |
| 2 | **New Hard vs New Medium** (`2P Classic`) | `3002` | `10,000` | **`62.23%`** (`61.28% – 63.18%`) | `37.77%` | `>= 55.0%` | **PASS** | `z = 24.46`, `p = 2.18e-132` |
| 3 | **New Hard vs Original Phase 02 Hard** (`2P Classic`) | `3003` | `10,000` | **`82.99%`** (`82.24% – 83.71%`) | `17.01%` | `>= 55.0%` | **PASS** | `z = 65.98`, `p ≈ 0` |
| 4 | **New Expert *(Optional, Unshipped)* vs New Hard** (`2P Classic`) | `3004` | `10,000` | **`48.27%`** (`47.29% – 49.25%`) | `51.73%` | `>= 53.0%` *(opt.)* | **FAIL (DEFERRED)** | `z = -3.46`, `p = 0.99973` |
| 5 | **Mixed 3P Classic** (`Easy` vs `Medium` vs `Hard`) | `3005` | `10,000` | **Hard: `60.16%`** (`59.20% – 61.12%`) | Medium `36.19%` / Easy `3.65%` | Monotonic order | **PASS** | `z = 56.91`, `p ≈ 0` |
| 6 | **Mixed 4P Classic** (`Easy` vs `Medium` vs `Hard` vs `Expert`) | `3006` | `10,000` | **Hard: `38.12%`**, Expert: `35.54%` | Medium `24.26%` / Easy `2.08%` | `H > M > E` | **PASS** *(shipped)* | `z = 24.34`, `p = 3.98e-131` |
| 7 | **4P Asymmetric Advantage** (`Mild / Strong / Custom 40%/5%`) | `3007` | `10,000` | **Expert (`blue`): `60.01%`**, Medium (`green`): `39.08%` | Hard (`yellow`): `0.84%`, Easy (`red`): `0.07%` | Probability-aware play | **PASS (with note §3)** | `z = 80.85`, `p ≈ 0` |

> **Mandatory Integrity Check Across All 70,000 Tournament Matches:**
> - Stalled matches: **`0`**
> - Invalid moves returned by any AI tier: **`0`**
> - Search budget fallback rate across all 70,000 matches: **`0.0000%`**

---

## 2. Detailed Per-Competition Tactical Metrics

### 2.1 Competition 1 — New Medium vs New Easy (`2P Classic`, Seed `3001`)

| Metric | New Medium | New Easy |
|---|---:|---:|
| Wins (`10,000` matches) | **`8,584` (`85.84%`)** | `1,416` (`14.16%`) |
| `95%` Wilson CI | `85.14% – 86.51%` | `13.49% – 14.86%` |
| Average finishing position | `1.142` | `1.858` |
| Average captures made / appearance | `2.96` | `0.50` |
| Average tokens lost to capture | `0.50` | `2.96` |
| Average tokens finished | `3.81` | `1.75` |
| Tactical decision accuracy (capture/finish taken when available) | **`100.00%`** | `40.57%` |
| Average avoidable safe-square exits | `6.83` | `9.68` |
| Average decision latency (multi-move turns) | `0.0389 ms` | `0.0100 ms` |

- **Interpretation:** `Easy` plays legal, natural-feeling Ludo with intentional controlled tactical mistakes (`40.57%` capture/finish accuracy), whereas `Medium` consistently capitalizes on captures, finishes, safe squares, and yard releases to win `85.84%` of matches (`+30.84` percentage points above the `55%` floor).

### 2.2 Competition 2 — New Hard vs New Medium (`2P Classic`, Seed `3002`)

| Metric | New Hard | New Medium |
|---|---:|---:|
| Wins (`10,000` matches) | **`6,223` (`62.23%`)** | `3,777` (`37.77%`) |
| `95%` Wilson CI | `61.28% – 63.18%` | `36.82% – 38.72%` |
| Average finishing position | `1.378` | `1.622` |
| Average captures made / appearance | `1.72` | `1.28` |
| Average tokens lost to capture | `1.28` | `1.72` |
| Average tokens finished | `3.43` | `2.91` |
| Average safe-square visits | `15.42` | `15.17` |
| Tactical decision accuracy | `100.00%` | `100.00%` |
| Average decision latency (multi-move turns) | `0.0632 ms` | `0.0368 ms` |

- **Interpretation:** `Hard` adds exact threat-weighted danger evasion, calibrated strategic weights (`HARD_STRATEGIC_WEIGHTS`), and depth-1 stochastic Expectimax lookahead on close contests. Against an already-strong `Medium` tier (`100%` basic tactical accuracy), `Hard` achieves **`62.23%`** win rate (`z = 24.46`, `p = 2.18 × 10^-132`), decisively clearing the `>= 55%` target by `+7.23` percentage points.

### 2.3 Competition 3 — New Hard vs Original Phase 02 Hard (`2P Classic`, Seed `3003`)

| Metric | New Hard (Phase 03 AI 2.0) | Original Phase 02 Hard |
|---|---:|---:|
| Wins (`10,000` matches) | **`8,299` (`82.99%`)** | `1,701` (`17.01%`) |
| `95%` Wilson CI | `82.24% – 83.71%` | `16.29% – 17.76%` |
| Average finishing position | `1.170` | `1.830` |
| Average captures made / appearance | `1.13` | `0.34` |
| Average tokens lost to capture | `0.34` | `1.13` |
| Average tokens finished | `3.78` | `2.46` |
| Average safe-square visits | `13.49` | `11.21` |
| Average decision latency (multi-move turns) | `0.0553 ms` | `0.0023 ms` |

- **Interpretation:** Replacing the legacy 33-line `BotPlayerService` greedy heuristic (`next + finishBonus + captureBonus`) with AI 2.0 delivers an overwhelming **`82.99%`** head-to-head win rate (`3.3×` more captures made, `3.3×` fewer tokens lost, `+1.32` more tokens finished per match).

### 2.4 Competition 4 — Optional New Expert vs New Hard (`2P Classic`, Seed `3004`) — Honest Non-Pass & Deferral

| Metric | Optional New Expert (Unshipped) | New Hard (Shipped) |
|---|---:|---:|
| Wins (`10,000` matches) | **`4,827` (`48.27%`)** | `5,173` (`51.73%`) |
| `95%` Wilson CI | `47.29% – 49.25%` | `50.75% – 52.71%` |
| Average finishing position | `1.517` | `1.483` |
| Average captures made / appearance | `1.68` | `1.95` |
| Average tokens lost to capture | `1.95` | `1.68` |
| Average safe-square visits | `16.44` | `15.97` |
| Average decision latency (multi-move turns) | `0.1227 ms` | `0.0300 ms` |

- **Honest Engineering Assessment (Rule #10 & Section 11):**
  - Under held-out seed `3004` (`10,000` 2P Classic matches), the optional `ExpertStrategy` achieved **`48.27%`** against `HardStrategy` — **failing** the optional `>= 53.0%` strength target (`z = -3.46`, `p = 0.99973`).
  - **Root Cause Analysis:** `HardStrategy` (`HARD_STRATEGIC_WEIGHTS` + depth-1 Expectimax) already captures the dominant strategic value in 2-player Ludo. Adding shallow fixed-horizon Monte Carlo rollouts (`rolloutHorizonTurns: 2` under tournament budget) introduces slight rollout variance that occasionally overrides `Hard`'s sharper immediate capture/tempo trade-offs (`1.68` captures vs `1.95` captures).
  - **Disposition per Section 11:** *"Expert must not be marked fully verified if it fails strength or performance requirements. Expert may be deferred if it was not shipped and the mandatory Easy, Medium and Hard requirements are fully satisfied."*
    - `ExpertStrategy` is **NOT shipped** in the user-facing difficulty dropdown (`src/app/app.html` retains `easy | medium | hard` only, preserving V2 save schema `Difficulty = 'easy' | 'medium' | 'hard'`).
    - `ExpertStrategy` remains cleanly isolated in a lazy-loaded chunk (`expert-strategy`, `4.01 kB` raw, `0` bytes initial bundle impact) behind `AIDecisionService.loadExpertStrategy()` and is marked **`DEFERRED / EXPERIMENTAL`** for future deeper search/TD-value tuning without blocking Phase 03 completion.

### 2.5 Competition 5 & 6 — Mixed 3-Player and 4-Player Classic Tournaments (Seeds `3005`, `3006`)

| Tournament | Competitor | 1st Place Wins | Win Rate (`95%` CI) | Rank Distribution (`1st / 2nd / 3rd / [4th]`) | Avg Finish Pos | Avg Captures |
|---|---|---:|---|---|---:|---:|
| **3P Classic** (`3005`) | **New Hard** | `6,016` | **`60.16%`** (`59.20% – 61.12%`) | `6,016 / 3,376 / 608` | `1.459` | `5.07` |
| **3P Classic** (`3005`) | **New Medium** | `3,619` | **`36.19%`** (`35.25% – 37.14%`) | `3,619 / 5,105 / 1,276` | `1.766` | `4.16` |
| **3P Classic** (`3005`) | **New Easy** | `365` | **`3.65%`** (`3.30% – 4.04%`) | `365 / 1,519 / 8,116` | `2.775` | `1.31` |
| **4P Classic** (`3006`) | **New Hard** | `3,812` | **`38.12%`** (`37.17% – 39.08%`) | `3,812 / 3,240 / 2,357 / 591` | `1.973` | `7.28` |
| **4P Classic** (`3006`) | *New Expert (opt.)* | `3,554` | `35.54%` (`34.61% – 36.48%`) | `3,554 / 3,160 / 2,547 / 739` | `2.047` | `7.17` |
| **4P Classic** (`3006`) | **New Medium** | `2,426` | **`24.26%`** (`23.43% – 25.11%`) | `2,426 / 3,016 / 3,425 / 1,133` | `2.326` | `6.16` |
| **4P Classic** (`3006`) | **New Easy** | `208` | **`2.08%`** (`1.82% – 2.38%`) | `208 / 584 / 1,671 / 7,537` | `3.654` | `2.40` |

- **Monotonic Difficulty Ordering Across All Shipped Tiers:**
  - 3P Classic: `Hard (60.16%) > Medium (36.19%) > Easy (3.65%)` — strict separation across all 3 tiers.
  - 4P Classic: `Hard (38.12%) > Medium (24.26%) > Easy (2.08%)` — strict separation across all 3 shipped tiers (with unshipped `Expert` again slightly trailing `Hard` at `35.54%`, confirming consistency with Competition 4).

---

## 3. Competition 7 — Asymmetric Advantage Mode (`4P`, Seed `3007`) & Methodological Disclosure

In Competition 7 (`10,000` matches cycling equally across `Mild`, `Strong`, and `Custom 40%/5%` disclosed Blue & Green Advantage presets):

- **Observed Seat/Color Pairing Caveat (Disclosed Transparently):** In `run-phase03-simulations.ts` lines 513–525, both `matchColors` and `seatCompetitors` rotated by `m % 4` in lockstep. In Classic mode (Competitions 5–6), all four colors share identical uniform dice, so seat rotation was 100% fair. In Asymmetric Advantage mode (Competition 7), lockstep rotation paired `green`/`blue` (advantaged colors) with `new_medium`/`new_expert` and `red`/`yellow` (disadvantaged colors) with `new_easy`/`new_hard`.
- **Valid Within-Band Comparisons from Competition 7:**
  - **Advantaged Band (`Blue` vs `Green`):** `New Expert` (`blue`) defeated `New Medium` (`green`) **`60.01%` vs `39.08%`** (average finishing position `1.421` vs `1.645`, `4.95` vs `4.05` captures).
  - **Disadvantaged Band (`Yellow` vs `Red`):** `New Hard` (`yellow`) decisively outperformed `New Easy` (`red`) with **`12×` as many upset victories (`0.84%` vs `0.07%`)**, average finishing position **`3.170` vs `3.765`**, and **`3.59` vs `2.11`** average tokens finished despite facing severe asymmetric dice odds (`5%–10%` six chance vs `25%–40%`).
  - **Zero rule/legality faults:** `10,000 / 10,000` completed (`0` stalled, `0` invalid moves).

---

## 4. Verification Summary

| Mandatory Shipped Gate | Requirement | Measured Result | Status |
|---|---|---|---|
| New Medium vs New Easy (2P Classic) | `>= 55%` | **`85.84%`** (`CI: 85.14%–86.51%`) | **PASS** |
| New Hard vs New Medium (2P Classic) | `>= 55%` | **`62.23%`** (`CI: 61.28%–63.18%`) | **PASS** |
| New Hard vs Original Hard (2P Classic) | `>= 55%` | **`82.99%`** (`CI: 82.24%–83.71%`) | **PASS** |
| 3P & 4P Classic Shipped Ordering | `Hard > Medium > Easy` | `60.16% > 36.19% > 3.65%` (3P); `38.12% > 24.26% > 2.08%` (4P) | **PASS** |
| Optional Expert vs Hard (2P Classic, unshipped) | `>= 53%` *(optional)* | **`48.27%`** (`CI: 47.29%–49.25%`) | **DEFERRED (NOT SHIPPED)** |
| Tournament Termination & Legality | `70,000 / 70,000`, `0` invalid | **`70,000 / 70,000` (`100%`), `0` invalid** | **PASS** |
