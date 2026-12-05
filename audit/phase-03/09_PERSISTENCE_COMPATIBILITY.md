# 09 — Configuration & Persistence Compatibility (`P03.9`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.9`
- **Source Files:**
  - `src/app/core/models/game.models.ts`
  - `src/app/core/ai/models/ai.models.ts`
  - `src/app/core/persistence/game-save-validator.ts`
  - `src/app/core/persistence/game-save-migrator.ts`
  - `src/tests/regression/ai/ai-persistence-compatibility.regression.spec.ts`

---

## 1. Schema & Persistence Boundary Compatibility Policy

In accordance with Non-Negotiable Rules 1, 14, 15, and 16 (*"Preserve all 117 existing passing tests; Preserve existing valid save files; Never silently invalidate Version 1 or Version 2 saves"*):

1. **Preserved V1 & V2 Persisted Schema Contract (`Difficulty = 'easy' | 'medium' | 'hard'`):**
   - `PersistedGameV1`, `PersistedGameV2`, and `UserPreferences` (`ludo-arena-prefs` v1) preserve their exact Phase 02 validation schema (`difficulty: 'easy' | 'medium' | 'hard'`), keeping all Phase 01 and Phase 02 validator and migrator tests (`game-save-v2-validator.spec.ts`, `game-save-migrator.spec.ts`, `preferences.service.spec.ts`) 100% unmodified and passing.
2. **Extended AI Engine Difficulty Contract (`AIDifficulty = Difficulty | 'expert'`):**
   - `AIDecisionEngine`, `AIDecisionService`, and `BotPlayerService` support `'easy' | 'medium' | 'hard' | 'expert'` (`VALID_AI_DIFFICULTIES`).
   - Any unrecognized runtime difficulty string is safely normalized to `'medium'` with explicit diagnostic telemetry (`fallbackUsed: true, fallbackReason: 'INVALID_DIFFICULTY_DEFAULTED_TO_MEDIUM'`).
3. **Zero Transient AI State in Storage:**
   - Search trees, candidate breakdowns, worker request IDs, and in-flight promises are never serialized into `ludo-arena-save` or `ludo-arena-prefs`.

---

## 2. Mid-Turn Closure, Restoration & Replay Verification

When an application closure, reload, or Save & Exit occurs during a computer turn:

| Interrupted Computer Phase | Persisted Checkpoint State | Restoration & AI Resumption Behavior | Verified Test |
|---|---|---|---|
| `WAITING_FOR_ROLL` (before roll) | `phase: 'WAITING_FOR_ROLL', dice: null, pendingRoll: null` | `enterHydratedSession()` restores active computer player and calls `scheduleComputerTurn()`, scheduling a fresh roll after `botRollDelayMs`. | `session-lifecycle.regression.spec.ts` |
| `ROLLING` (mid-3D dice animation) | `phase: 'WAITING_FOR_ROLL', dice: null, pendingRoll: { playerId, dice }` | `enterHydratedSession()` resolves `pendingRoll.dice` deterministically without re-rolling, transitions to `SELECTING_TOKEN`, and schedules computer token selection. | `checkpoint-recovery.regression.spec.ts` |
| `SELECTING_TOKEN` (during bot thinking delay) | `phase: 'SELECTING_TOKEN', dice: 1..6` | `enterHydratedSession()` restores `validTokens = engine.legalMoves(dice)` and schedules `AIDecisionService.decideSync()`, executing the computer's move once without duplicate timers. | `ai-persistence-compatibility.regression.spec.ts` |
| `GAME_OVER` (match completed) | `phase: 'GAME_OVER', ranking: [...]` | Displays `WinnerCelebrationComponent`; clicking **Play Again** (`replayMatch()`) clones the frozen `MatchConfiguration` (preserving configured AI difficulty, player types, and custom probabilities). | `ai-persistence-compatibility.regression.spec.ts` |
