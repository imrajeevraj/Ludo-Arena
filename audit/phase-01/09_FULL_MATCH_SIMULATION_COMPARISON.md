# 09 — Full-Match Simulation Comparison (`70,000` Matches Before vs After)

- **Section:** Phase 01 Section 8 (`Full Match Simulation Re-Verification`)
- **Before Harness & Evidence:** `audit/scripts/run-phase00-simulations.ts` → `audit/evidence/simulations/match-simulations-70k.json`
- **After Harness & Evidence:** `audit/scripts/run-phase01-simulations.ts` → `audit/phase-01/evidence/simulations/match-simulations-70k.json`
- **PRNG & Seeds:** Deterministic Mulberry32, identical seeds `1001..1007` (`10,000` matches per configuration = `70,000` matches)

---

## 1. Aggregate `70,000`-Match Before vs After Summary

Continuous engine invariant assertions (`verifyEngineInvariants`) were executed after initialization and after **every single turn** across all `70,000` matches (`~27,573,800` individual turn transitions):

| Metric | Phase 00 Baseline (`efbc038`) | Phase 01 Verified (`feature/phase-01-core-engine-hardening`) | Required Target | Gate Verdict |
|---|---:|---:|---:|---|
| Attempted matches | `70,000` | **`70,000`** | `70,000` | **PASS** |
| Completed matches (`GAME_OVER`) | `70,000` | **`70,000`** | `70,000` | **PASS** |
| Stalled matches (`>= 3,000` turns) | `0` | **`0`** | `0` | **PASS** |
| Illegal moves chosen | `0` | **`0`** | `0` | **PASS** |
| **Phantom turns (`REC-005`)** | **`10,761`** | **`0`** | **`0`** | **PASS (`-100%`)** |
| **False safe-square AI choices (`REC-008`)** | **`5,154`** | **`0`** | **`0`** | **PASS (`-100%`)** |
| Duplicate rankings | `0` *(runtime)* | **`0`** | `0` | **PASS** |
| Invalid token positions | `0` | **`0`** | `0` | **PASS** |
| Invalid accepted dice | `0` | **`0`** | `0` | **PASS** |
| Engine invariant violations | `0` *(excl. REC-005)* | **`0`** *(strict continuous)* | `0` | **PASS** |

> [!NOTE]
> **Harness Methodology Note:** Both harnesses use identical Mulberry32 seeds (`1001..1007`), identical seat/color rotations, and identical player counts. The Phase 01 harness invokes `engine.evaluateRoll(rolled)` (reflecting the unified controller/engine contract) and instruments per-turn invariant checks (`duplicateRankings`, `invalidTokenPositions`, `invalidAcceptedDice`, `finished === tokens@57`, active-player eligibility, and complete terminal rankings). In the separate 500-cycle micro-benchmark (`Section 4` of the script), `e.evaluateRoll(r)` was added prior to `e.move()` to honor `P01.1`'s authoritative `engine.dice` invariant.

---

## 2. Per-Configuration Breakdown (`10,000` Matches Each)

| Config ID | Seed | Players & Mode | Avg Rolls (Before → After) | Avg Captures (Before → After) | Phantom Turns (Before → After) | Safe-Square AI Mistakes (Before → After) | Color / Difficulty Win Rates (After) |
|---|---:|---|---|---|---|---|---|
| `4p_classic_medium` | `1001` | 4P Classic, Medium | `423.71 → 423.37` | `5.63 → 5.62` | `1,622 → 0` | `0 → 0` | R `24.61%`, G `25.46%`, Y `24.17%`, B `25.76%` |
| `4p_mild_medium` | `1002` | 4P Mild (25%/10%), Medium | `423.24 → 422.31` | `4.88 → 4.82` | `1,779 → 0` | `0 → 0` | R `1.04%`, G `49.39%`, Y `1.26%`, B `48.31%` |
| `4p_strong_medium` | `1003` | 4P Strong (35%/8%), Medium | `421.65 → 420.98` | `4.22 → 4.19` | `2,107 → 0` | `0 → 0` | R `0.02%`, G `50.68%`, Y `0.06%`, B `49.24%` |
| `4p_custom_40_05_medium` | `1004` | 4P Custom (40%/5%), Medium | `463.31 → 463.79` | `3.29 → 3.28` | `2,149 → 0` | `0 → 0` | R `0.00%`, G `50.39%`, Y `0.00%`, B `49.61%` |
| `2p_classic_medium` | `1005` | 2P Classic, Medium | `175.30 → 175.42` | `0.85 → 0.85` | `585 → 0` | `0 → 0` | R `50.40%`, G `50.08%`, Y `50.22%`, B `49.30%` |
| `3p_classic_medium` | `1006` | 3P Classic, Medium | `293.15 → 293.06` | `2.74 → 2.72` | `1,159 → 0` | `0 → 0` | R `34.16%`, G `32.60%`, Y `33.03%`, B `33.55%` |
| `4p_classic_ai_difficulty_matrix` | `1007` | 4P Classic (`E/M/H/E` rotating) | `461.42 → 458.45` | `12.45 → 11.92` | `1,360 → 0` | `5,154 → 0` | Easy `17.87%`, Medium `32.52%`, Hard `31.75%` |

### Key Analytical Observations

1. **Classic Fairness Preserved:** Across `4p_classic_medium`, `3p_classic_medium`, and `2p_classic_medium`, win rates remain tightly centered around uniform theoretical expectations (`~25%`, `~33.33%`, `~50%`) with zero artificial outcome steering.
2. **Elimination of `10,761` Phantom Turns:** Eliminating post-completion bonus rolls slightly tightened average match length in 4-player modes (`~0.3` to `~3.0` fewer rolls per match) because winners and 2nd-place finishers never consume wasted rolls after finishing their 4th token.
3. **AI Difficulty Matrix Insight (Feeding Phase 03):** Removing the `+60` false safe-square bonus (`5,154 → 0`) eliminated every illegal capture expectation in Hard AI. Notice that in a 4-player free-for-all without safety/evasion scoring, aggressively chasing unprotected common-path captures (`+60`) exposes Hard AI's advanced tokens to counter-capture (`31.75%` win share vs Medium's pure race-to-home `32.52%`, both decisively outperforming Easy's `17.87%`). Multi-factor threat/evasion/home-entry scoring remains properly scoped to **Phase 03**.
