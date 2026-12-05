# 12 — Phase 03 AI 2.0 & Phase 04 Animation Coordination (`P04.11`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 04
- **Implementation Files:** `src/app/app.ts`, `src/app/core/services/turn-manager.service.ts`, `src/app/core/services/animation-coordinator.service.ts`
- **Verification:** `src/tests/regression/animation-recovery/animation-ai-coordination.regression.spec.ts`, Chrome E2E Workflows 1, 2, 3, 4, 9, 12

---

## 1. Strict Pipeline Separation

Phase 04 preserves complete architectural isolation between the Phase 03 AI 2.0 decision engine (`src/app/core/ai/**`, **zero production files modified in Phase 04**) and the Phase 04 `AnimationScheduler`:

1. `DiceProbabilityService` generates the authoritative roll once (`pendingRoll` saved).
2. `DiceAnimationService` runs its 5-stage `rAF` timeline using presentation-only `createPresentationRng`.
3. Only after `DiceAnimationService` settles and `App.resolveRoll()` transitions to `SELECTING_TOKEN` does `TurnManagerService` schedule the bot thinking delay (`botSelectDelayMs`).
4. `AIDecisionService` evaluates an immutable frozen `AIStateSnapshot` (`0.034 / 0.332 / 0.398 ms` `p95` for `Easy / Medium / Hard`) without touching `DiceProbabilityService` RNG or active animation tracks.
5. `App.selectToken(decision.tokenIndex, 'computer')` validates all 11 session/revision/epoch/turn/player/phase/dice guards before launching `TokenAnimationService.animateTokenHops()`.
6. On restart, Save & Exit, or tab backgrounding, `TurnManagerService`, `AIDecisionService`, and `AnimationCoordinatorService` cancel atomically (`0` stale AI actions, `0` overlapping animations).
7. **Unshipped Expert Preservation:** `ExpertStrategy` remains unshipped in the UI (`app.html` keeps `easy | medium | hard` only) and isolated in lazy chunk `expert-strategy` (`4.01 kB`).
