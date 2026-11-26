# 07 — Game Engine & Animation Coordinator State Machine Specification

- **Section:** Phase 01 Section 6 (`Game Engine State Machine Verification`)
- **Authoritative Modules:** `src/app/core/engine/game-engine.ts`, `src/app/core/services/animation-coordinator.service.ts`, `src/app/app.ts`

---

## 1. Authoritative Gameplay Transition Graph

```mermaid
stateDiagram-v2
    [*] --> WAITING_FOR_ROLL : start(players) / valid WAITING_FOR_ROLL restore
    [*] --> SELECTING_TOKEN : valid SELECTING_TOKEN restore (>=1 legal move)
    [*] --> GAME_OVER : valid GAME_OVER restore

    WAITING_FOR_ROLL --> ROLLING : rollDice(playerId, origin) [valid origin & eligible player]
    WAITING_FOR_ROLL --> RESOLVING_TURN : evaluateRoll(dice) [3rd consecutive 6 OR 0 legal moves]
    WAITING_FOR_ROLL --> SELECTING_TOKEN : evaluateRoll(dice) [>=1 legal move & < maxConsecutiveSixes]

    ROLLING --> SELECTING_TOKEN : animateRoll settled/recovered -> evaluateRoll(dice) [>=1 legal move]
    ROLLING --> RESOLVING_TURN : animateRoll settled/recovered -> evaluateRoll(dice) [3rd 6 OR 0 legal moves]

    SELECTING_TOKEN --> MOVING : selectToken(token, origin) [valid origin, dice & legal token]
    SELECTING_TOKEN --> RESOLVING_TURN : engine.move(token, dice) [direct headless engine call]

    MOVING --> RESOLVING_TURN : animateTokenHops settled/recovered -> engine.move(token, dice)

    RESOLVING_TURN --> WAITING_FOR_ROLL : resolveTurn() [eligible bonus turn OR nextTurn() to next eligible player]
    RESOLVING_TURN --> GAME_OVER : resolveTurn() -> nextTurn() [ranking.length >= players.length - 1]

    GAME_OVER --> [*] : replayMatch() / restart()
```

---

## 2. Transition Contract Matrix

| # | Origin Phase | Destination Phase | Required Preconditions | Allowed Actions | State Mutations | Cancellation Behavior | Persistence Behavior | Failure Recovery Behavior |
|---:|---|---|---|---|---|---|---|---|
| **T1** | `(Uninitialized / Any)` | `WAITING_FOR_ROLL` | `2..4` valid players, unique IDs/colors, valid types, `1..40` char names | `engine.start(players)` | Initializes 4 yard tokens (`-1`) per player, `currentPlayerIndex = 0`, `dice = null`, `ranking = []`, `consecutiveSixes = 0` | `cancelAllAnimations()` increments `sessionEpoch` & `turnSequence`, cancels bot timers | Persists `WAITING_FOR_ROLL` (`dice: null`) | Invalid `players` throws before mutating prior session |
| **T2** | `WAITING_FOR_ROLL` | `ROLLING` | `screen === 'game'`, `!rolling`, `!animatingMove`, `activePlayer.id === playerId`, `activePlayer.type === origin`, `finished < 4`, `coordinator.canRequestRoll()` | `App.rollDice()` | `rolling = true`, `engine.phase = 'ROLLING'`, generates `result = diceService.roll()` once, `engine.dice = result`, `coordinator = DICE_ROLLING` | `cancelAll()` increments `sessionEpoch`; stale `rollDice` continuation exits without mutating new session | If saved mid-roll, `save()` normalizes transient `ROLLING` to `WAITING_FOR_ROLL` (`dice: null`) | `animateRoll` error settles die face to `result` via `settleFaceImmediately` and proceeds to `evaluateRoll(result)` without re-rolling |
| **T3** | `ROLLING` (or headless `WAITING_FOR_ROLL`) | `SELECTING_TOKEN` | `isEpochValid(epoch)`, `isValidDiceValue(result)`, `!wouldExceedConsecutiveSixes(result)`, `legalMoves(result).length >= 1` | `evaluateRoll(result)` via `resolveRoll()` | `rolling = false`, `validTokens = legalMoves(result)`, `engine.phase = 'SELECTING_TOKEN'`, `coordinator = MOVES_AVAILABLE`, `turnSequence++` | Cancels prior bot timer; schedules `'select'` bot timer if `activePlayer.type === 'computer'` | Persists `SELECTING_TOKEN` with authoritative `dice` and ` validTokens.length >= 1` | Invalid `result` throws `RangeError` without corrupting state |
| **T4** | `ROLLING` (or headless `WAITING_FOR_ROLL`) | `RESOLVING_TURN` | `wouldExceedConsecutiveSixes(result)` OR `legalMoves(result).length === 0` | `evaluateRoll(result)` | `validTokens = []`, `engine.phase = 'RESOLVING_TURN'`, invokes `resolveTurn(result, 0, false)` | Stale epoch aborts before `resolveRoll()` | Persists resulting `WAITING_FOR_ROLL` or `GAME_OVER` | Handled synchronously inside `evaluateRoll` |
| **T5** | `SELECTING_TOKEN` | `MOVING` | `screen === 'game'`, `!rolling`, `!animatingMove`, `player.type === origin`, `isValidDiceValue(dice)`, `validTokens.includes(token)`, `coordinator.canSelectToken()` | `App.selectToken(token, origin)` | `animatingMove = true`, `validTokens = []`, `engine.phase = 'MOVING'`, `coordinator = TOKEN_MOVING` | `cancelAll()` increments `sessionEpoch`; stale `selectToken` continuation exits before `engine.move()` | If saved mid-hop (`backHome` disabled in UI), `save()` normalizes transient `MOVING` to `WAITING_FOR_ROLL` | `animateTokenHops` error clears transient visuals and deterministically commits `engine.move(token, dice)` once |
| **T6** | `MOVING` (or headless `SELECTING_TOKEN`) | `RESOLVING_TURN` | `isEpochValid(epoch)`, `engine.dice === dice`, `legalMoves(dice).includes(token)` | `engine.move(token, dice)` (+ optional `animateCaptures`) | Updates `player.tokens[token]`, derives `player.finished`, resets captured opponents to `-1`, increments `player.captured`, appends `history`, ranks player if `finished === 4`, sets `phase = 'RESOLVING_TURN'` | If cancelled during `animateCaptures`, post-await `isEpochValid(epoch)` aborts before `resolveTurn()` or `save()` (`REC-011`) | Persisted after `resolveTurn()` completes | `animateCaptures` error clears capture overlay, preserves committed captures, and resolves turn once |
| **T7** | `RESOLVING_TURN` | `WAITING_FOR_ROLL` | `!isMatchComplete()`, active player `finished < 4`: either eligible bonus turn (`dice === 6` with `< maxConsecutiveSixes`, or `captures > 0`) OR bounded `nextTurn()` finds next eligible player | `engine.resolveTurn()` | Updates/resets `consecutiveSixes`, advances `currentPlayerIndex` (if no bonus), sets `dice = null`, `phase = 'WAITING_FOR_ROLL'`, `coordinator = IDLE` | Cancels stale bot timer; schedules next bot `'roll'` if active player is `'computer'` | Persists `WAITING_FOR_ROLL` (`dice: null`) | Bounded `nextTurn()` (`<= players.length` checks) prevents infinite loop; falls back to `GAME_OVER` if 0 eligible players |
| **T8** | `RESOLVING_TURN` | `GAME_OVER` | `ranking.length >= players.length - 1` OR `<= 1` eligible unfinished player remains | `engine.resolveTurn()` -> `nextTurn()` -> `finalizeGameOver()` | Appends final unfinished player to `ranking`, resets `consecutiveSixes = 0`, `dice = null`, `phase = 'GAME_OVER'`, cancels bot schedule | All gameplay actions (`rollDice`, `selectToken`, `scheduleComputerTurn`) are rejected in `GAME_OVER` | Persists `GAME_OVER` with complete `ranking` | Audio errors in victory fanfare isolated via `safePlaySound` |

---

## 3. Synchronization Invariants Between `GameEngine` and `AnimationCoordinatorService`

1. `engine.phase === 'WAITING_FOR_ROLL'` $\iff$ `coordinator.phase() === 'IDLE'` (and `rolling === false`, `animatingMove === false`).
2. `engine.phase === 'ROLLING'` $\iff$ `coordinator.phase() ∈ {'ROLL_REQUESTED', 'DICE_ROLLING', 'DICE_SETTLED'}` (`rolling === true`).
3. `engine.phase === 'SELECTING_TOKEN'` $\iff$ `coordinator.phase() === 'MOVES_AVAILABLE'` (`isValidDiceValue(engine.dice) === true`, `validTokens.length >= 1`).
4. `engine.phase === 'MOVING'` $\iff$ `coordinator.phase() ∈ {'TOKEN_SELECTED', 'TOKEN_MOVING'}` (`animatingMove === true`).
5. `engine.phase === 'GAME_OVER'` $\implies$ `coordinator.phase() === 'IDLE'`, `turnManager.hasPendingBotSchedule() === false`, `engine.dice === null`.
