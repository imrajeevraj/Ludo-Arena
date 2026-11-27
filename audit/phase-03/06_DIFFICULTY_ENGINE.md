# 06 — Difficulty Engine Specification (`P03.6`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.6`
- **Source Files:**
  - `src/app/core/ai/strategies/easy.strategy.ts`
  - `src/app/core/ai/strategies/medium.strategy.ts`
  - `src/app/core/ai/strategies/hard.strategy.ts`
  - `src/app/core/ai/strategies/expert.strategy.ts`
  - `src/app/core/ai/models/ai-configuration.models.ts`

---

## 1. Difficulty Tier Capability Matrix

All four difficulty tiers operate exclusively on authoritative legal moves (`BoardAnalyzer.getLegalMoves(snapshot, dice)`), never alter dice probabilities, never peek at future live random numbers, and never mutate live game state.

| Capability / Feature | `Easy` (`EasyStrategy`) | `Medium` (`MediumStrategy`) | `Hard` (`HardStrategy`) | `Expert` (`ExpertStrategy`) |
|---|---|---|---|---|
| **Strategy Identifier** | `easy-random-legal` | `medium-tactical` | `hard-strategic-expectimax` | `expert-hybrid-expectimax-mc` |
| **Move Selection Policy** | Seeded isolated uniform random over legal moves | Single-ply multi-factor tactical heuristic (`MEDIUM_TACTICAL_WEIGHTS`) | Full strategic evaluator (`DEFAULT_STRATEGIC_WEIGHTS`) + 1-ply stochastic Expectimax | Full strategic evaluator + 2-ply Expectimax + Paired CRN Monte Carlo rollouts |
| **Exact Home & Match-Win Priority** | Accidental (`1/k`) | High (`+120` / `+2500`) | Maximum (`+150..249` / `+5000`) | Maximum (`+150..249` / `+5000` + terminal rollout) |
| **Legal Capture Execution** | Accidental (`1/k`) | Base (`+55` + `0.25 × oppPos`) | Progress & lead-weighted (`+95` + `1.65 × oppPos` + `+25` lead bonus) | Progress & lead-weighted + bonus-turn chain lookahead |
| **Protected Safe-Square Awareness (`REC-008`)** | N/A | Zero false capture bonus; `+14` safe shelter bonus | Zero false capture bonus; progress-scaled safe shelter (`+36`); co-occupied discount | Full safe shelter + multi-turn exit exposure lookahead |
| **Yard Token Deployment on `6`** | Accidental (`1/k`) | Moderate (`+22..+34`) | Context-sensitive (`+65..+110` for 1st/2nd active token) | Context-sensitive + future roll-utilization lookahead |
| **Probability-Aware Threat Prediction** | None | Basic (`+12` escape / `-14` exposure) | Full disclosed-distribution union threat (`+90` escape / `-85` progress-weighted exposure) | Full union threat + 2-ply opponent response simulation |
| **Home-Lane Entry & Over-Advance Control** | None | Basic (`+18` entry) | Strong (`+75` entry, `-14` penalty for creeping inside `52..56` when outer tokens exist) | Strong + exact finishing face probability staging |
| **Configured Search Budget (`maxTimeMs` / `maxNodes`)** | `8 ms` / `16` nodes | `15 ms` / `32` nodes | `60 ms` / `512` nodes (`1` ply) | `180 ms` / `4096` nodes (`2` plies + CRN rollouts) |
| **Target `p95` Computation Latency** | `<= 2 ms` | `<= 10 ms` | `<= 50 ms` | `<= 250 ms` |

---

## 2. Fairness & Information-Boundary Guarantees

1. **Zero Hidden Information Access:** Every difficulty tier receives the exact same public board state (`AIStateSnapshot`) and disclosed `DiceConfiguration` visible to human players in the UI.
2. **Zero RNG Manipulation:** `DiceProbabilityService.roll()` is invoked once by `App.rollDice()` before the AI is asked to select a token (`phase === 'SELECTING_TOKEN'`). The AI cannot re-roll or bias the dice outcome.
3. **Deterministic Reproducibility:** Given an identical `AIDecisionContext` (including `simulationSeed`), all four strategies produce 100% deterministic, repeatable decisions (`easy-strategy.spec.ts`, `medium-strategy.spec.ts`, `hard-strategy.spec.ts`, `expert-strategy.spec.ts`).
