# 01 — AI Architecture Specification & Decision Contracts (`P03.1`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.1`
- **Verification Status:** `VERIFIED`

---

## 1. Architectural Overview

Phase 03 replaces the original 33-line single-ply greedy heuristic in `src/app/core/services/bot-player.service.ts` with a modular, layered, side-effect-free decision engine under `src/app/core/ai/`.

```mermaid
flowchart TD
  App["App Controller (app.ts)"] --> TurnMgr["TurnManagerService (BotScheduleContext)"]
  TurnMgr --> BotSvc["BotPlayerService (Backward-Compatible Facade)"]
  BotSvc --> AIDecSvc["AIDecisionService (Session & Worker Lifecycle)"]
  AIDecSvc --> Snap["createAIStateSnapshot() (Deeply Frozen Snapshot)"]
  AIDecSvc --> Engine["AIDecisionEngine (Validation & Budget Guard)"]
  Engine --> Easy["EasyStrategy (Seeded Isolated Random Legal)"]
  Engine --> Med["MediumStrategy (Single-Ply Multi-Factor Tactical)"]
  Engine --> Hard["HardStrategy (Full Tactical + 1-Ply Expectimax)"]
  Engine --> Exp["ExpertStrategy (2-Ply Expectimax + Paired CRN Monte Carlo)"]
  Med --> Gen["MoveGenerator & BoardAnalyzer"]
  Hard --> Gen
  Exp --> Gen
  Gen --> Threat["ThreatAnalyzer & ProbabilityAnalyzer"]
  Hard --> ExpEng["ExpectimaxEngine & SimulationEngine"]
  Exp --> ExpEng
  Exp --> MCEng["MonteCarloEngine & RolloutPolicy"]
```

### 1.1 Module Layout (`src/app/core/ai/`)

| Layer | File Path | Responsibility |
|---|---|---|
| **Models & Contracts** | `src/app/core/ai/models/ai.models.ts` | `AIDifficulty`, `AIPlayerSnapshot`, `AIStateSnapshot`, `AIDecisionContext`, `AIDecision`, `AISearchWorkerRequest`, `AISearchWorkerResponse` |
| **Models & Contracts** | `src/app/core/ai/models/move-evaluation.models.ts` | `ThreatLevel`, `OpponentThreatDetail`, `PositionThreatAssessment`, `TacticalCaptureTarget`, `TacticalMoveCandidate`, `MoveEvaluationBreakdown` |
| **Models & Contracts** | `src/app/core/ai/models/ai-configuration.models.ts` | `MoveEvaluationWeights`, `AISearchBudget`, `SimulatedOpponentPolicy`, `DEFAULT_STRATEGIC_WEIGHTS`, `MEDIUM_TACTICAL_WEIGHTS`, `DEFAULT_SEARCH_BUDGETS` |
| **Core AI Engine** | `src/app/core/ai/engine/ai-state-snapshot.ts` | Deeply frozen snapshot construction (`createAIStateSnapshot`), isolated Mulberry32 PRNG (`createIsolatedSeededRng`), and deterministic turn seed hashing (`deriveDeterministicTurnSeed`) |
| **Core AI Engine** | `src/app/core/ai/engine/board-analyzer.ts` | Canonical coordinate lookup tables (`PRECOMPUTED_COORDS`, `PRECOMPUTED_SAFE_FLAGS`), legal move enumeration, capture previews, player board summaries, and `TacticalMoveCandidate` construction |
| **Core AI Engine** | `src/app/core/ai/engine/probability-analyzer.ts` | Disclosed Classic (`1/6`) and Asymmetric Advantage (`blueGreen` / `redYellow`) face probability lookup, deduplicated union face probability, and isolated sampling |
| **Core AI Engine** | `src/app/core/ai/engine/threat-analyzer.ts` | Single-roll union capture availability, 2-step bonus-roll (`6 + d`) compound reach probability, turn-order weighted exposure, and `SAFE \| LOW_RISK \| MODERATE_RISK \| HIGH_RISK` classification |
| **Core AI Engine** | `src/app/core/ai/engine/move-generator.ts` | Candidate move generation over authoritative legal moves |
| **Core AI Engine** | `src/app/core/ai/engine/move-evaluator.ts` | Explainable 12-component multi-factor tactical move evaluator |
| **Core AI Engine** | `src/app/core/ai/engine/ai-decision-engine.ts` | Stateless decision coordinator with input validation, prototype-pollution rejection, budget sanitization, strategy dispatch, and legal-move fallback guard |
| **Strategies** | `src/app/core/ai/strategies/easy.strategy.ts` | `EasyStrategy` (`easy-random-legal`) |
| **Strategies** | `src/app/core/ai/strategies/medium.strategy.ts` | `MediumStrategy` (`medium-tactical`) |
| **Strategies** | `src/app/core/ai/strategies/hard.strategy.ts` | `HardStrategy` (`hard-strategic-expectimax`) |
| **Strategies** | `src/app/core/ai/strategies/expert.strategy.ts` | `ExpertStrategy` (`expert-hybrid-expectimax-mc`) |
| **Simulation & Search** | `src/app/core/ai/simulation/simulation-engine.ts` | Pure, immutable Ludo rule transition engine verified against `GameEngine` (`0` mismatches across `52,079` states) |
| **Simulation & Search** | `src/app/core/ai/simulation/rollout-policy.ts` | Static board utility $V(s, p)$, next-turn opportunity evaluator, and 4 configurable opponent response policies (`random`, `legacy_heuristic`, `tactical`, `threat_aware`) |
| **Simulation & Search** | `src/app/core/ai/simulation/expectimax-engine.ts` | Bounded stochastic Expectimax search over chance nodes (`1..6`), bonus-turn chains, and opponent responses |
| **Simulation & Search** | `src/app/core/ai/simulation/monte-carlo-engine.ts` | Paired Common-Random-Numbers (CRN) Monte Carlo horizon rollout evaluator |
| **Services & Worker** | `src/app/core/ai/services/ai-decision.service.ts` | Session-bound context factory, synchronous & worker-backed execution, cancellation token management, and pre-commit live-session validator |
| **Services & Worker** | `src/app/core/ai/workers/ai-search.worker.ts` | Pure serializable worker protocol handler (`handleAISearchWorkerMessage`, `bindAISearchWorkerScope`) |

---

## 2. Strongly Typed Decision Contracts

### 2.1 Decision Input (`AIDecisionContext`)

Every AI decision receives an immutable `AIDecisionContext`:
- `snapshot: AIStateSnapshot` — deeply frozen copy of players, token positions, active player index, phase, dice, consecutive sixes, ranking, and rules.
- `currentPlayerId`, `currentPlayerIndex`, `currentPlayerColor` — active computer player identity.
- `dice: ValidDiceValue` — authoritative rolled dice value (`1..6`).
- `legalMoves: readonly number[]` — authoritative legal token indices (`0..3`), re-verified inside `AIDecisionEngine.decide()`.
- `difficulty: AIDifficulty` — `'easy' | 'medium' | 'hard' | 'expert'`.
- `diceConfig: Readonly<DiceConfiguration>` — read-only copy of the active disclosed probability distribution.
- `searchBudget: Readonly<AISearchBudget>` — bounded `maxTimeMs`, `maxSimulatedNodes`, `maxDepthPly`, `maxRolloutsPerCandidate`, and `rolloutHorizonTurns`.
- `simulationSeed: number` — independent deterministic 32-bit seed for isolated simulation PRNGs.
- `sessionId: string`, `turnId: number`, `expectedRevision: number`, `sessionEpoch: number` — Phase 01 and Phase 02 concurrency guards.

### 2.2 Decision Output (`AIDecision`)

`AIDecisionEngine.decide()` returns an immutable `AIDecision`:
- `tokenIndex: number` — verified legal token index (`0..3`), or `-1` when no legal moves exist.
- `strategy: string` — identifier of the strategy that produced the decision.
- `score: number` — final composite score (`immediateScore + lookaheadScore`).
- `evaluatedMoves: number` — number of legal candidates evaluated.
- `simulatedNodes: number` — total search nodes expanded during evaluation.
- `computationTimeMs: number` — measured pure decision computation latency in milliseconds.
- `fallbackUsed: boolean` & `fallbackReason?: string` — explicit telemetry when search budget, cancellation, or input guards trigger a deterministic legal fallback.
- `breakdown?: MoveEvaluationBreakdown` & `allCandidates?: readonly MoveEvaluationBreakdown[]` — full per-factor explainability diagnostics.
