# 08 — AI Scheduling, Session Integration & Worker Resilience (`P03.8`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Computer AI 2.0
- **Work Package:** `P03.8`
- **Source Files:**
  - `src/app/core/ai/services/ai-decision.service.ts`
  - `src/app/core/ai/workers/ai-search.worker.ts`
  - `src/app/core/services/bot-player.service.ts`
  - `src/app/core/services/turn-manager.service.ts`
  - `src/app/app.ts`
  - `src/tests/regression/ai/ai-session-isolation.regression.spec.ts`

---

## 1. End-to-End Computer Decision Lifecycle

```mermaid
sequenceDiagram
  participant App as App (app.ts)
  participant TM as TurnManagerService
  participant AISvc as AIDecisionService
  participant Engine as AIDecisionEngine
  participant Coord as AnimationCoordinatorService
  participant Game as GameEngine

  App->>TM: scheduleBotAction('select', BotScheduleContext)
  Note over TM: Waits botSelectDelayMs (420ms) bound to scheduleToken
  TM->>App: Verify isBotContextValid(ctx)
  App->>AISvc: createDecisionContext(engine, difficulty, {sessionId, turnId, expectedRevision, sessionEpoch})
  AISvc-->>App: Immutable AIDecisionContext (frozen AIStateSnapshot)
  App->>AISvc: decideSync(decisionContext)
  AISvc->>Engine: decide(context, shouldCancel)
  Engine-->>AISvc: AIDecision (verified legal tokenIndex)
  App->>App: Re-verify isBotContextValid(ctx)
  App->>AISvc: validateDecisionForLiveSession(decision, context, liveTarget)
  App->>App: selectToken(decision.tokenIndex, 'computer')
  App->>Coord: beginTokenSelection() -> animateTokenHops()
  App->>Game: move(tokenIndex, dice) -> resolveTurn()
```

---

## 2. Combined Phase 01 & Phase 02 Concurrency Guards

Before a computer decision is computed and again before `selectToken(decision.tokenIndex, 'computer')` is invoked, `App.isBotContextValid()` and `AIDecisionService.validateDecisionForLiveSession()` enforce **11 mandatory concurrency invariants**:

1. `app.screen === 'game'`
2. `!app.rolling && !app.animatingMove`
3. `sessionStore.sessionId() === context.sessionId` (Phase 02 session identity guard)
4. `sessionStore.revision() === context.expectedRevision` (Phase 02 optimistic concurrency revision guard)
5. `coordinator.isEpochValid(context.sessionEpoch)` (Phase 01 animation epoch guard)
6. `app.turnSequence === context.turnId` (Phase 01 turn sequence guard)
7. `engine.currentPlayer?.id === context.currentPlayerId` (Phase 01 active player guard)
8. `engine.currentPlayer?.type === 'computer'` (Phase 01 `ActionOrigin` authorization guard)
9. `engine.currentPlayer.finished < 4 && !engine.ranking.includes(activePlayer.id)` (Phase 01 `REC-005` eligibility guard)
10. `engine.phase === 'SELECTING_TOKEN' && engine.dice === context.dice` (Phase 01 phase & authoritative dice guard)
11. `engine.legalMoves(context.dice, activePlayer).includes(decision.tokenIndex)` (Authoritative legal-move membership guard)

---

## 3. Cancellation Across All Session Lifecycle Transitions

`App.cancelAllAnimations()` invokes both `this.turnManager.cancelBotSchedule()` and `this.botPlayer.aiDecisionService.cancelActiveSearch('ANIMATIONS_CANCELLED')` on every lifecycle transition:
- New match started (`startGame()`)
- Game restarted (`restart()`, `openSetupPreservingActiveMatch()`)
- Replay started (`replayMatch()`)
- Saved match discarded (`discardSavedMatch()`)
- Save & Exit to Home (`backHome()`)
- Session restored (`resumeSavedMatch()`, `enterHydratedSession()`)
- Multi-tab conflict sync (`resolveMultiTabSync()`)
- Tab hidden / backgrounded (`handleBackgroundCheckpoint()`)
- Component or service destroyed (`ngOnDestroy()`)

---

## 4. Worker Protocol & Deterministic Fallback (`AISearchWorker`)

`src/app/core/ai/workers/ai-search.worker.ts` implements a pure serializable message contract (`AISearchWorkerRequest` / `AISearchWorkerResponse`):
- Rejects non-object messages, invalid request IDs, and any payload containing prototype-pollution keys (`hasDangerousPrototypeKeys`).
- Handles `{ type: 'CANCEL_SEARCH', requestId }` by updating `cancelledUpToRequestId` so any older request exits its search loop immediately.
- In `AIDecisionService.decideAsync()`, if a worker port is unavailable, throws an error, or exceeds `maxTimeMs + 100ms`, the worker is disposed cleanly and `AIDecisionService` falls back deterministically to bounded synchronous evaluation.
