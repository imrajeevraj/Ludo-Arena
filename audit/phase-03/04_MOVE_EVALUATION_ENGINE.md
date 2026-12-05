# 04 — Multi-Factor Move Evaluation Engine (`P03.4`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.4`
- **Source Files:**
  - `src/app/core/ai/engine/move-evaluator.ts`
  - `src/app/core/ai/models/ai-configuration.models.ts`
  - `src/app/core/ai/models/move-evaluation.models.ts`
  - `src/app/core/ai/engine/move-evaluator.spec.ts`

---

## 1. Score Formulation

`MoveEvaluator` computes an explainable, decomposing score (`MoveEvaluationBreakdown`) for each candidate legal move:

$$
\begin{aligned}
\text{ImmediateScore}(m) &= V_{\text{win}}(m) + V_{\text{finish}}(m) + V_{\text{capture}}(m) + V_{\text{escape}}(m) \\
&\quad + V_{\text{release}}(m) + V_{\text{safe}}(m) + V_{\text{homeEntry}}(m) + V_{\text{mobility}}(m) \\
&\quad + V_{\text{progress}}(m) + V_{\text{followUp}}(m) - C_{\text{exposure}}(m) - C_{\text{opportunity}}(m)
\end{aligned}
$$

When lookahead search (`Hard` or `Expert`) is active, the total candidate score combines immediate tactical value with future expected state value:

$$\text{TotalScore}(m) = \text{ImmediateScore}(m) + \text{LookaheadScore}(m)$$

---

## 2. Calibrated Weight Profiles (`DEFAULT_STRATEGIC_WEIGHTS` vs `MEDIUM_TACTICAL_WEIGHTS`)

| Scoring Factor | Initial Prompt Baseline | `MEDIUM_TACTICAL_WEIGHTS` (`Medium`) | `DEFAULT_STRATEGIC_WEIGHTS` (`Hard` / `Expert`) | Context-Sensitive Scaling Rule |
|---|---:|---:|---:|---|
| `matchWinningMove` | Terminal | `2500` | `5000` | Applied when `finishesToken && player.finished === 3` |
| `finishToken` | `+120` | `120` | `150` | Scaled by `1 + finishedCount * 0.22` |
| `captureOpponentBase` | `+85` | `55` | `95` | Base score per captured opponent token |
| `captureProgressMultiplier` | — | `0.25` | `1.65` | Multiplied by `(target.position + 1)` so capturing an opponent at `pos = 49` is prioritized over `pos = 2` |
| `captureLeadingOpponentBonus` | — | `0` | `25` | Extra priority when capturing the leading opponent (`1 + opponentFinished * 0.35`) |
| `escapeImmediateDanger` | `+65` | `12` | `90` | Scaled by $\max(0, P_{\text{before}} - P_{\text{after}}) \cdot (0.5 + \frac{\text{fromPos}+1}{26})$ |
| `releaseNewTokenBase` | `+40` | `22` | `65` | Scaled by active outer-track token count (`0`, `1`, `2`, `3` deployed tokens) |
| `releaseEarlyGameBonus` | — | `12` | `45` | Added when `activeCommonPathCount <= 1` to prevent single-runner starvation |
| `reachProtectedSquare` | `+35` | `14` | `36` | Scaled by track progress `0.65 + 0.60 * (toPos / 52)`; discounted if co-occupied by opponent (`REC-008`) |
| `enterHomeLane` | `+30` | `18` | `75` | Scaled by `1 + 0.55 * P_{\text{before}}` for permanently locking in `52+` steps |
| `improveMobility` | `+15` | `6` | `16` | Rewards deploying movable tokens and staging at high-probability finishing distances |
| `homeLaneOverAdvancePenalty` | — | `0` | `14` | Penalizes creeping inside `52..56` when outer-track tokens can move |
| `advancePerStep` | `+3/step` | `2.5` | `3.0` | Base linear step progress plus stage advancement multiplier (`lateTrackProgressMultiplier`) |
| `followUpOpportunity` | `+15` | `5` | `18` | Rewards bonus turns (`6`/capture), exact finish setup (`51..56`), and offensive hunting (`1..6` behind prey) |
| `captureExposurePenalty` | `-60 × risk` | `14` | `85` | Scaled by $P_{\text{after}} \cdot (0.55 + \frac{\text{toPos}+1}{24})$ |
| `vacateSafeIntoDangerPenalty` | — | `6` | `35` | Extra penalty when leaving a protected safe square into $P_{\text{after}} > 0$ |
| `friendlyStackExposurePenalty` | — | `0` | `12` | Penalizes stacking multiple friendly tokens on an unprotected common-path square |
| `wasteTacticalOpportunityPenalty` | `-25` | `8` | `25` | Applied when passing up a peer move that captures, finishes, or escapes `>= 30%` danger |

---

## 3. Deterministic Tie-Breaking Policy

`MediumStrategy.isBetterBreakdown(a, b)` enforces a strict, color-neutral deterministic tie-breaking hierarchy:
1. Higher `totalScore` (`|a.totalScore - b.totalScore| > 1e-6`).
2. Higher destination progress `toPosition` (`a.toPosition > b.toPosition`).
3. Lower canonical `tokenIndex` (`a.tokenIndex < b.tokenIndex`).
