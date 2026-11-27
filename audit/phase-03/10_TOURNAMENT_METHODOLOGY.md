# 10 — Deterministic AI Tournament Methodology (`P03.10`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.10`
- **Harness File:** `audit/scripts/run-phase03-simulations.ts`
- **Evidence File:** `audit/phase-03/ai-tournament-results.json`

---

## 1. Experimental Design & Fairness Controls

To measure true strategic decision strength without confounding bias:

1. **Strict Separation of Tuning vs. Held-Out Evaluation Seeds:**
   - Weight calibration (`DEFAULT_STRATEGIC_WEIGHTS` and `MEDIUM_TACTICAL_WEIGHTS`) was designed against independent tuning seeds (`2001..2004`).
   - Final evaluation tournaments (`70,000` matches across 7 competitions) were executed on held-out evaluation seeds **`3001..3007`**.
2. **Decoupled Dice PRNG and Bot Tie-Breaking PRNG:**
   - Each tournament competition initializes two independent Mulberry32 streams:
     - `diceRng = createMulberry32(heldOutSeed)` drives `DiceProbabilityService.roll()`.
     - `botRng = createMulberry32(heldOutSeed ^ 0x5a5a5a5a)` provides `simulationSeed` to `AIDecisionService`.
   - Consequently, AI lookahead simulations never shift or consume the dice RNG stream.
3. **Balanced Seat and Color Rotation:**
   - **Two-Player Tournaments (`10,000` matches each):** Rotate across all 8 directed color pairings (`[red, yellow]`, `[yellow, red]`, `[green, blue]`, `[blue, green]`, `[red, green]`, `[green, red]`, `[yellow, blue]`, `[blue, yellow]`) and alternate starting seats (`Seat 0` vs `Seat 1`) on every match (`5,000` matches as first mover, `5,000` matches as second mover).
   - **Three-Player & Four-Player Tournaments (`10,000` matches each):** Cyclically rotate starting colors (`ALL_COLORS[(m + idx) % 4]`) and rotate competitor seat assignments (`competitorsBySeat[(seatIdx + m) % N]`) so every AI tier plays every seat and color an equal number of times (`2,500` appearances per seat in 4P; `3,333–3,334` appearances per seat in 3P).
4. **Statistical Confidence Intervals & Hypothesis Testing:**
   - Every win rate is reported with its exact **95% Wilson score confidence interval** and a one-sided binomial z-test against the null hypothesis of equal skill ($p_0 = 1/N$).

---

## 2. Seven-Competition Tournament Matrix (`70,000` Matches)

| Competition ID | Players | Dice Mode | Competitors (Rotated Across Seats) | Sample Size | Held-Out Seed | Target Benchmark |
|---|---:|---|---|---:|---:|---|
| `2p_classic_medium_vs_easy` | `2P` | Classic (`1/6`) | `New Medium` vs `New Easy` | `10,000` | `3001` | `WinRate(Medium) >= 55.0%` |
| `2p_classic_hard_vs_medium` | `2P` | Classic (`1/6`) | `New Hard` vs `New Medium` | `10,000` | `3002` | `WinRate(Hard) >= 55.0%` |
| `2p_classic_hard_vs_original_hard` | `2P` | Classic (`1/6`) | `New Hard` vs `Original Hard (Phase 02)` | `10,000` | `3003` | `WinRate(New Hard) >= 55.0%` |
| `2p_classic_expert_vs_hard` | `2P` | Classic (`1/6`) | `New Expert` vs `New Hard` | `10,000` | `3004` | `WinRate(Expert) >= 53.0%` |
| `3p_classic_mixed_difficulty` | `3P` | Classic (`1/6`) | `New Easy` vs `New Medium` vs `New Hard` | `10,000` | `3005` | `Hard > Medium > Easy` (`p < 0.001`) |
| `4p_classic_mixed_all_tiers` | `4P` | Classic (`1/6`) | `New Easy` vs `New Medium` vs `New Hard` vs `New Expert` | `10,000` | `3006` | `Expert > Hard > Medium > Easy` |
| `4p_asymmetric_advantage_mixed` | `4P` | Mild / Strong / Custom | `New Easy` vs `New Medium` vs `New Hard` vs `New Expert` | `10,000` | `3007` | Disclosed asymmetric mode verification |
