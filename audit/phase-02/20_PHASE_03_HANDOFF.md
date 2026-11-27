# 20 — Phase 03 Handoff: Enterprise-Grade Computer AI 2.0 (`Section 15`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Completed Prerequisite Phases:** Phase 00 (Baseline Audit), Phase 01 (Core Engine Hardening), Phase 02 (Game State Management, Persistence & Migration)
- **Next Target Phase:** **Phase 03 — Computer AI 2.0 (Tactical Evaluation, Threat Modeling & Difficulty Differentiation)**

---

## 1. Existing Bot Architecture (`src/app/core/services/bot-player.service.ts`)

`BotPlayerService` (`33` lines) exposes a single synchronous method `chooseMove(engine: GameEngine, difficulty: Difficulty): number` orchestrated by `App.scheduleComputerTurn()` and `TurnManagerService` (`BotScheduleContext` with `sessionEpoch`, `turnId`, `expectedPlayerId`, `expectedPhase`).

### 1.1 Current Difficulty Behavior & Capture Scoring
- **`easy` (`line 12`):** Uniform random choice among `engine.legalMoves(dice)` using `Math.random()`.
- **`medium` (`lines 16–19`):** Greedy linear progress heuristic `score = next + (next === 57 ? 100 : 0)`.
- **`hard` (`lines 20–25`):** Adds `engine.previewCaptures(tokenIndex, dice, engine.currentPlayer).length * 60` (remediated in Phase 01 `REC-008` so safe-square opponents are never falsely scored as captures).

### 1.2 Verified Win-Rate Baseline (`4p_classic_ai_difficulty_matrix`, `10,000` Matches)
In the 4-player rotating-seat Classic benchmark (`Easy`, `Medium`, `Hard`, `Easy`), observed win rates are:
- **`Hard`:** `~29.6%`
- **`Medium`:** `~28.5%`
- **`Easy`:** `~20.9%`

Notice that **`Hard` beats `Medium` by only `~1.1` percentage points**, confirming that capture bonus alone produces minimal skill separation without defensive threat awareness or yard-release strategy.

---

## 2. Remaining Tactical Limitations Identified for Phase 03

1. **Zero Incoming Threat Prediction:** Neither `medium` nor `hard` checks whether `fromPosition` is currently in danger (`1..6` squares ahead of an opponent) or whether `nextPosition` steps directly in front of an opponent token.
2. **Safe-Square Blindness:** Stepping *off* a protected star/start square (`SAFE_SQUARES`) into an exposed square receives a positive `+dice` score, and landing *on* a safe square receives `0` defensive bonus.
3. **Undervalued Yard Release (`position === -1 -> 0`):** On a roll of `6`, releasing a new token from the yard yields `next = 0` (`score = 0`), losing to *any* already-released token (`next >= 6`) unless no other token can move — starving the bot of board presence.
4. **Greedy Front-Runner Fragility:** Always advancing the furthest token (`max(next)`) marches a lone lead token around the 52-square track with `40+` progress at stake while leaving `3` tokens trapped in the yard.
5. **Unseeded `Math.random()` in `easy` Mode:** `bot-player.service.ts:12` calls `Math.random()` directly rather than an injectable/optional deterministic RNG source.
6. **Zero Mode-Aware Probability Weighting:** When playing in disclosed Asymmetric Advantage mode (`mild`, `strong`, `custom`), opponent capture threat at distance `6` differs substantially between Blue/Green (`25%–99%`) and Red/Yellow (`1%–10%`).

---

## 3. Phase 03 Functional & Mathematical Requirements

### 3.1 Threat Prediction & Exposure Delta
For any board coordinate on `COMMON_PATH` (`0 <= pos < 52`) not in `SAFE_SQUARES`:
- Compute incoming single-roll capture probability $P_{\text{hit}}(\text{coord})$ across all active opponents:
  $$P_{\text{hit}}(\text{coord}) = 1 - \prod_{o \neq p} \left(1 - P_o(\text{land on coord})\right)$$
- Weight risk by **token progress at stake** ($\text{pos} + 1$), since losing a token at `pos = 49` forfeits `50` steps of progress whereas losing a token at `pos = 1` forfeits `2` steps.
- Score **Threat Escape** ($+w_{\text{escape}} \cdot \text{progress} \cdot P_{\text{hit}}(\text{before})$) and penalize **New Exposure** ($-w_{\text{expose}} \cdot \text{nextProgress} \cdot P_{\text{hit}}(\text{after})$).

### 3.2 Safe-Square & Home-Lane Strategy
- Reward landing on `SAFE_SQUARES` (`6,1`, `2,6`, `1,8`, `6,12`, `8,13`, `12,8`, `13,6`, `8,2`) especially when opponents trail within `1..6` squares.
- Reward crossing from vulnerable `COMMON_PATH` (`pos <= 51`) into invincible `HOME_PATHS` (`52 <= next <= 56`), eliminating `100%` of future capture risk on `50+` accumulated steps.
- Penalize vacating a safe square when the destination square has high $P_{\text{hit}}(\text{after})$.

### 3.3 Token Release & Board Presence Strategy
- On `dice === 6`, evaluate active board token count (`activeOnTrack`): when `activeOnTrack < 2`, assign a strong tactical release bonus so `Medium`/`Hard` bots deploy `2–3` active tokens for move flexibility rather than single-token rushing.

### 3.4 Home Finishing Priority
- Maintain high priority for exact `next === 57` completion (especially when `player.finished === 3`, which wins the match immediately), while also valuing staging tokens at `51..56` where exact rolls `1..6` finish cleanly.

### 3.5 Opponent Probability Modeling
- Pass active `DiceConfiguration` (read-only) into tactical threat calculation for `Hard` difficulty:
  - In **Classic (`fair`)** mode, every face `1..6` has exact probability $1/6$.
  - In **Advantage** modes, use the disclosed `blueGreen` / `redYellow` face probability table so `Hard` AI accurately models `6`-roll chase threats without **ever** influencing or peeking at future RNG outcomes (`Constraint #11`).

### 3.6 Multi-Factor Move Evaluation & 1-Ply Expectimax Feasibility
- Because Ludo has at most **`4` legal moves** per turn and **`6` dice outcomes** for the next player (`<= 24` leaf states per ply, `<= 144` states across 3 opponents), **exact 1-ply probabilistic lookahead (expectimax)** executes in **`< 0.15 ms`** per turn in pure TypeScript — orders of magnitude faster and lower-variance than noisy full-game Monte Carlo rollouts, while optionally supporting shallow 2-ply lookahead in `Hard` mode within a `< 2 ms` budget.

### 3.7 Clear Difficulty Tier Differentiation
- **`Easy`:** Deterministic-RNG-capable weighted-random / noisy basic mover (makes occasional human-like suboptimal choices, low capture/safety weight).
- **`Medium`:** Balanced tactical heuristic (yard deployment, capture execution, safe-square preference, basic 1-step threat avoidance).
- **`Hard`:** Full probabilistic 1-ply threat/evasion expectimax + progress-weighted risk + home-lane entry optimization + multi-capture prioritization.

### 3.8 Deterministic Bot Simulation Contract
- Support optional injected `randomSource: () => number` in `BotPlayerService` so `Easy` mode and tie-breaking are 100% reproducible under seeded headless tournaments.

---

## 4. Proposed Phase 03 Benchmarking & Acceptance Methodology

1. **Seeded Head-to-Head Tournament Matrix (`>= 40,000` Classic Matches with Seat Rotation):**
   - `10,000` matches: `Hard` vs `Medium` vs `Easy` vs `Easy` (4P rotating seats)
   - `10,000` matches: `Hard` vs `Easy` (2P rotating seats)
   - `10,000` matches: `Hard` vs `Medium` (2P rotating seats)
   - `10,000` matches: `Medium` vs `Easy` (2P rotating seats)
2. **Target Skill Hierarchy:** Statistically significant win-rate ordering `WinRate(Hard) > WinRate(Medium) > WinRate(Easy)` ($p < 0.001$), with `0` illegal moves, `0` stalled matches, `0` invariant violations, and `chooseMove()` latency `< 2.0 ms` p95.
