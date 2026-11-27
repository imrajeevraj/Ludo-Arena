# 07 — Expert Search Engine & Strategic Lookahead (`P03.7`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.7`
- **Source Files:**
  - `src/app/core/ai/simulation/expectimax-engine.ts`
  - `src/app/core/ai/simulation/monte-carlo-engine.ts`
  - `src/app/core/ai/simulation/rollout-policy.ts`
  - `src/app/core/ai/strategies/expert.strategy.ts`
  - `src/app/core/ai/strategies/expert-strategy.spec.ts`

---

## 1. Hybrid Stochastic Search Architecture

Because Ludo is a stochastic multiplayer board game with chance nodes (`d \in \{1..6\}`) and bonus-turn sequences (`6` or capture), deterministic minimax is mathematically invalid. Phase 03 implements a two-stage hybrid lookahead architecture:

```text
Authoritative Legal Moves (1..4)
        │
        ▼
Immediate Multi-Factor Tactical Evaluation (MoveEvaluator)
        │
        ▼
Candidate Prioritization (sorted by ImmediateScore)
        │
        ├──► Stage 1: Multi-Ply Stochastic Expectimax (ExpectimaxEngine)
        │      - Enumerates all 6 dice faces weighted by disclosed P_color(d)
        │      - Evaluates MAX nodes on root player bonus/next turns
        │      - Evaluates OPPONENT RESPONSE nodes via SimulatedOpponentPolicy
        │
        └──► Stage 2: Paired Common-Random-Numbers Rollouts (MonteCarloEngine)
               - Uses shared scenarioSeed(r) across all candidates
               - Simulates multi-turn horizon using isolated Mulberry32 PRNG
               - Evaluates terminal / horizon positional utility V(s, rootPlayerId)
```

---

## 2. Mathematical Formulation of Expectimax Chance & Decision Nodes

For a candidate move $m \in \text{LegalMoves}(s_0, d_0)$ applied by root player $p_{\text{root}}$:

1. **Root Transition:**
   $$s_1 = \text{SimulationEngine.applyMoveAndResolveTurn}(s_0, m, d_0)$$
2. **Terminal or Horizon Leaf ($d_{\text{rem}} = 0$ or $s.\text{phase} = \text{GAME\_OVER}$):**
   $$V_{\text{leaf}}(s) = V_{\text{board}}(s, p_{\text{root}}) + 0.45 \cdot V_{\text{nextOpp}}(s, p_{\text{root}})$$
3. **Chance Node ($d_{\text{rem}} > 0$):**
   Let $p_{\text{act}} = s.\text{players}[s.\text{currentPlayerIndex}]$. Across all 6 dice faces $d \in \{1, 2, 3, 4, 5, 6\}$:
   $$\text{Expectimax}(s, d_{\text{rem}}) = \sum_{d=1}^6 P_{p_{\text{act}}.\text{color}}(d) \cdot \text{EvalOutcome}(s, d, d_{\text{rem}})$$
   where:
   - If $\text{evaluateRoll}(s, d) \notin \text{SELECTING\_TOKEN}$ (forfeited third six or no legal moves), $\text{EvalOutcome}$ recurses on the post-turn state at depth $d_{\text{rem}} - 1$.
   - If $p_{\text{act}}.\text{id} = p_{\text{root}}$ (**Max Node** — e.g. bonus turn earned via `6` or capture):
     $$\text{EvalOutcome}(s, d, d_{\text{rem}}) = \max_{m' \in \text{Legal}(s', d)} \text{Expectimax}(\text{step}(s', m', d), d_{\text{rem}} - 1)$$
   - If $p_{\text{act}}.\text{id} \neq p_{\text{root}}$ (**Opponent Response Node**):
     Let $m_{\text{opp}} = \pi_{\text{opp}}(s', d)$ be the move chosen by the opponent's policy (`tactical` in `Hard`, `threat_aware` in `Expert`). Notice that opponents maximize *their own* tactical score rather than colluding unnaturally against $p_{\text{root}}$:
     $$\text{EvalOutcome}(s, d, d_{\text{rem}}) = \text{Expectimax}(\text{step}(s', m_{\text{opp}}, d), d_{\text{rem}} - 1)$$

---

## 3. Variance Reduction via Paired Common Random Numbers (CRN)

In `MonteCarloEngine.evaluateCandidateRollouts()`, rollout index $r \in \{0, \dots, R-1\}$ derives a deterministic scenario seed:

$$\text{scenarioSeed}(r) = \left(\text{baseSeed} + (r + 1) \times \text{0x9e3779b9}\right) \bmod 2^{32}$$

Because every candidate move $m_0, m_1, \dots$ is evaluated against the **exact same sequence of scenario seeds** $\{\text{scenarioSeed}(0), \dots, \text{scenarioSeed}(R-1)\}$, dice luck variance cancels out across candidates, preventing a suboptimal move from being selected due to a lucky random rollout stream.

---

## 4. Strict Search-Budget Enforcement & Deterministic Legal Fallback

Both `ExpectimaxEngine` and `MonteCarloEngine` check three termination guards before expanding each node:
1. `shouldCancel?.() === true` (session cancelled, restarted, or superseded).
2. `simulatedNodes >= budget.maxSimulatedNodes`.
3. `performance.now() - startTimeMs >= budget.maxTimeMs`.

When any guard triggers, search halts immediately, sets `fallbackUsed = true` with `fallbackReason: 'SEARCH_BUDGET_EXCEEDED' | 'SEARCH_CANCELLED'`, and returns the highest-scoring verified legal candidate evaluated so far.
