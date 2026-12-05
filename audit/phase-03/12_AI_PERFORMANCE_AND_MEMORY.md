# 12 — AI Performance, Latency Bounds & Memory Stress Verification (`P03.11`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena — Phase 03 (Computer AI 2.0)
- **Raw Evidence Artifact:** `audit/phase-03/ai-performance-benchmark.json` (mirrored at `audit/phase-03/evidence/performance/ai-performance-benchmark.json` and `audit/phase-03/evidence/performance/ai-performance-stdout.txt`)
- **Automated Performance Spec:** `src/app/core/ai/services/ai-performance.spec.ts`
- **Benchmark Environment:** Node.js `v20.20.0`, Windows `x64`, `13th Gen Intel(R) Core(TM) i5-13420H` (`12` logical cores)

---

## 1. Stress Workload Coverage

All Phase 03 `P03.11` quantitative stress thresholds were executed against `500` diverse multi-player (`2P`, `3P`, `4P`) mid-game board states with active outer-track tokens, home-lane runners, finished tokens, and `>= 2` legal moves:

| Workload | Requirement | Executed | Result |
|---|---:|---:|---|
| Legal move & tactical board evaluations | `>= 100,000` | **`113,976`** (`3,131.6 ms`, `36,395 evals/s`) | **PASS** |
| Advanced AI decisions (`Hard` + `Expert`) | `>= 10,000` | **`10,000`** (`7,500` Hard + `2,500` Expert) | **PASS** |
| Baseline tier decisions (`Easy` + `Medium`) | Stress coverage | **`10,000`** (`5,000` Easy + `5,000` Medium) | **PASS** |
| Repeated AI init & cancellation cycles | `>= 100` | **`200 / 200`** cleanly cancelled (`activeSearchCount === 0`) | **PASS** |
| Low-budget fallback stress tests (`maxSimulatedNodes = 4`) | Deterministic legal fallback | **`200 / 200`** returned verified legal fallback move | **PASS** |
| Invalid AI decisions across all `20,000` decisions | `0` | **`0`** | **PASS** |
| Main-thread blocking decisions (`> 50 ms`) | `0` | **`0`** | **PASS** |
| Unbounded search growth / stale decisions accepted | `0` / `0` | **`0` / `0`** | **PASS** |

---

## 2. Decision Latency Percentiles by Difficulty Tier

Every difficulty tier cleared its Phase 03 `p95` latency target by **`58×` to `125×` headroom**, with zero `> 50 ms` frame-blocking spikes even at `max`:

| Difficulty Tier | Samples | `p50` (ms) | `p95` (ms) | `p99` (ms) | `Max` (ms) | `p95` Target | Headroom | Max Nodes Observed | Fallback Rate | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Easy** | `5,000` | `0.0110` | **`0.0342`** | `0.1311` | `1.4839` | `<= 2.00 ms` | **`58.5×`** | `4` | `0.00%` | **PASS** |
| **Medium** | `5,000` | `0.0948` | **`0.3323`** | `0.7672` | `3.4156` | `<= 10.00 ms` | **`30.1×`** | `4` | `0.00%` | **PASS** |
| **Hard** | `7,500` | `0.1157` | **`0.3980`** | `0.7846` | `4.5560` | `<= 50.00 ms` | **`125.6×`** | `8` | `0.00%` | **PASS** |
| **Expert** *(opt.)* | `2,500` | `0.8205` | **`2.4428`** | `4.2296` | `17.9744` | `<= 250.00 ms` | **`102.3×`** | `132` | `0.00%` | **PASS** |

---

## 3. Memory & Allocation Stability

| Memory Metric | Measured Value |
|---|---:|
| V8 Heap Used before `113,976` move evals + `20,000` decisions + `200` cancel cycles | `6,900,200 bytes` (`6.58 MiB`) |
| V8 Heap Used after full benchmark | `9,247,696 bytes` (`8.82 MiB`) |
| Net Heap Delta | **`+2,292.48 KiB` (`+2.24 MiB`)** |
| Total Benchmark Execution Duration | `8,073.8 ms` |

### Key Optimization Decisions That Achieved Sub-Millisecond Latency

1. **Zero-Allocation Fast Board Evaluation inside Rollouts (`RolloutPolicy.evaluateSinglePlayerFast` / `estimateFastTrackRisk`):** Replaced repeated `ThreatAnalyzer` object allocations inside depth-1/depth-2 rollouts with pure arithmetic track-distance scans over fixed 4-element token arrays.
2. **Boundary-Only Immutability Freezing:** Root `AIStateSnapshot` instances created by `createAIStateSnapshot()` are deeply frozen (`Object.freeze`) to enforce strict read-only guarantees against live `GameEngine` state, whereas short-lived internal search nodes cloned by `SimulationEngine` remain isolated copies without redundant V8 hidden-class freeze overhead.
3. **Contender Pruning & Quiescence Extension (`HardStrategy` & `ExpectimaxEngine`):** When a single move holds an overwhelming tactical lead (`immediateScore` gap `> 55`, e.g., an uncontested match win or unique capture), `HardStrategy` evaluates only the top contender instead of wasting lookahead nodes on strictly dominated moves.
4. **Lazy Chunk Code-Splitting (`lookahead-registry.ts`, `ai-decision-engine.ts`, `ai-decision.service.ts`):** Keeps `expectimax-engine.ts`, `expert.strategy.ts`, and `ai-search.worker.ts` out of the initial production bundle (`496.14 kB` raw, below the `500.00 kB` budget).
5. **Strict Search Budgets & Cancellation:** Every search loop checks `shouldCancel?.()`, `simulatedNodes >= budget.maxSimulatedNodes`, and `performance.now() - startTimeMs >= budget.maxTimeMs`, guaranteeing deterministic bounded termination and verified legal fallback moves (`200 / 200` tested).

---

## 4. Browser Runtime Responsiveness (`P03.12`)

Verified via headless Chrome `158.0.8127.37` (`audit/phase-03/evidence/tests/browser-e2e-verification.json`):
- **Page errors:** `0`
- **Reduced-motion Easy / Medium / Hard computer turns:** completed cleanly within `~1.26 s` end-to-end (including intentional human-readable `botSelectDelayMs` pacing + reload hydration).
- **4-player All-Computer offline execution:** `3` consecutive offline rolls and computer moves executed smoothly with zero UI lockups, and clicking **New Game** mid-AI-turn cancelled pending bot timers and opened Setup cleanly.
