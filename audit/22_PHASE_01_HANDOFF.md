# 22 — Phase 01 Implementation Handoff

- **Source Branch:** `audit/phase-00-baseline` (branched from `efbc038009f891fa463a60f184ae7afaa676abb5`)
- **Target Branch for Phase 01:** `phase-01/core-engine-hardening`
- **Primary Goal:** Eliminate all Critical and High core-engine, dice-integrity, bot-authorization, and animation-concurrency defects so gameplay cannot be deadlocked, hijacked, or corrupted during active turns.

---

## 1. Prioritized Phase 01 Implementation Backlog

Execute in the following dependency-ordered sequence:

| Order | Defect ID(s) | Priority | Affected Modules | Required Engineering Change | Acceptance Gate Test(s) |
|---:|---|---|---|---|---|
| **1.1** | `REC-030` *(Decision)* | Pre-Work | `src/app/core/engine/game-engine.ts`, `ludo-board.component.ts` | Confirm with product whether `COMMON_PATH` traversal before home lane stays `52` squares (`0..51`, keeping `57` as finished and adjusting arrow visual if desired) or changes to `51` squares (`0..50`). Default recommendation: **retain `57` position scale in Phase 01** to preserve existing tests and v1 save compatibility. | `src/app/core/engine/game-engine.spec.ts` |
| **1.2** | `REC-002`, `REC-023` | **P0 (Critical)** | `src/app/core/engine/game-engine.ts` (`start`, `legalMoves`, `getStepPositions`, `move`, `rollNoMove`, `nextTurn`) | 1. Add `private isValidDice(d: number): boolean` (`Number.isInteger(d) && d >= 1 && d <= 6`); return `[]` in `legalMoves`/`getStepPositions` and throw in `move`/`rollNoMove` if invalid.<br>2. In `move(tokenIndex, dice)`, enforce `if (this.dice === null \|\| dice !== this.dice) throw new Error('Dice mismatch');`.<br>3. In `start(players)`, enforce `2 <= players.length <= 4`, unique integer IDs, unique `PlayerColor`s, and trimmed non-empty names.<br>4. Bound `nextTurn()`'s `do ... while` loop to at most `this.players.length` iterations (`REC-007` safety net). | `dice-validation.regression.spec.ts` (`REC-002a`, `REC-002b`), `player-ranking.regression.spec.ts` (`REC-023`) |
| **1.3** | `REC-005`, `REC-015`, `REC-024a` | **P0 (Critical)** | `src/app/core/engine/game-engine.ts` (`resolveTurn`), `src/app/app.ts` (`resolveRoll`, `selectToken`), `src/app/app.html` (`rules-list`) | 1. At top of `resolveTurn()`: if `this.currentPlayer.finished === 4 \|\| this.ranking.length >= this.players.length - 1`, set `this.consecutiveSixes = 0`, call `this.nextTurn()`, and `return`.<br>2. Change `app.ts:298` from `=== this.maxConsecutiveSixes - 1` to `>= this.maxConsecutiveSixes - 1`.<br>3. Align `App` announcement (`lines 426-436`) with `GameEngine.resolveTurn` and add the three-sixes rule bullet to `.rules-list` in `app.html:160-166`. Disable `⚙` Settings button while `rolling \|\| animatingMove`. | `player-ranking.regression.spec.ts` (`REC-005a`, `REC-005b`), `turn-management.regression.spec.ts` (`REC-015`, `REC-024a`) |
| **1.4** | `REC-001`, `REC-008`, `REC-022` | **P0 (High)** | `src/app/app.ts` (`selectToken`, `scheduleComputerTurn`), `src/app/features/game/ludo-board.component.ts` (`selectableTokens`, `isCurrentToken`), `src/app/core/services/turn-manager.service.ts`, `src/app/core/services/bot-player.service.ts` | 1. Add `fromComputer = false` to `App.selectToken(token, fromComputer = false)` and reject `if (this.engine.currentPlayer.type !== 'human' && !fromComputer) return;`; pass `true` in `scheduleComputerTurn()`.<br>2. Guard `LudoBoardComponent.selectableTokens` and `isCurrentToken` with `currentPlayer.type === 'human'`.<br>3. Bind `TurnManagerService.scheduleBotAction` to `coordinator.sessionEpoch`.<br>4. Fix `BotPlayerService` (`hard`) to score captures via `engine.previewCaptures(tokenIndex, dice ?? 1).length * 60` (`REC-008` quick win). | `bot-authorization.regression.spec.ts` (`REC-001a`, `REC-001b`, `REC-008`) |
| **1.5** | `REC-003`, `REC-011` | **P0 (Critical)** | `src/app/app.ts` (`rollDice`, `selectToken`), `src/app/core/services/animation-coordinator.service.ts` | 1. In `rollDice()` catch: if `epoch` is still current, either immediately commit `this.resolveRoll(result, epoch)` (degrading gracefully like reduced-motion) or reset `this.engine.phase = 'WAITING_FOR_ROLL'` and `this.engine.dice = null`.<br>2. In `selectToken()`: wrap `animateTokenHops` in `try/catch` (allowing authoritative `engine.move` to proceed if `epoch` is valid, or restoring `SELECTING_TOKEN` cleanly), wrap `animateCaptures` in `try/catch`, guarantee `this.animatingMove = false` in `finally`, and check `if (!this.coordinator.completeTurn(epoch)) return;` **after** `animateCaptures` before calling `resolveTurn()`, `save()`, or `scheduleComputerTurn()`. | `animation-recovery.regression.spec.ts` (`REC-003a`, `REC-003b`, `REC-011`) |
| **1.6** | `REC-006`, `REC-012`, `REC-013` | **P1 (High)** | `src/app/core/services/dice.service.ts`, `src/app/app.ts` (`applyDicePreset`), `src/app/app.html` (`custom-probabilities`) | 1. Clamp or validate `customBlueSix` / `customRedSix` to integer `[1, 99]` (`Number.isFinite` check, fallback/clamp so UI disclosure always equals `Math.round(diceService.config.blueGreen[6] * 100)`).<br>2. Gate `strategicBonus` in `DiceProbabilityService.roll()` with `if (this.config.advantage && this.config.smartBoost > 0 && strategicBonus?.length)` and zero out dormant `smartBoost` presets unless explicitly disclosed. | `dice-validation.regression.spec.ts` (`REC-006`, `REC-012`, `REC-013`) |

---

## 2. Phase 01 Exit Gates

Phase 01 may merge only when **all** of the following commands exit `0`:

1. `npx tsc --noEmit -p tsconfig.app.json`
2. `npx tsc --noEmit -p tsconfig.spec.json`
3. `npx ng test --watch=false --exclude="src/tests/regression/persistence/**/*.spec.ts"` *(Note: `REC-024b` in `turn-management` belongs to `isValidSave` — either include its 1-line `maxConsecutiveSixes === 0` fix in Phase 01 so all 5 non-persistence regression suites are 100% GREEN, or gate `persistence-integrity.regression.spec.ts` in Phase 02!)*
4. `node audit/scripts/execute-simulations.mjs` confirming:
   - `all16DistributionsPassBonferroni === true`
   - `rec005PhantomTurns === 0` across all `70,000` matches
   - `rec008SafeSquareMistakes === 0` across `10,000` AI matches
   - `stalledMatches === 0` and `invalidMoveCount === 0`
5. `npx ng build --configuration production` within initial bundle budget (`< 500 kB`).
