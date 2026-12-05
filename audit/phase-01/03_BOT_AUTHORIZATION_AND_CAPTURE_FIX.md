# 03 — Bot Authorization & Safe-Square Capture Fix (`P01.3`)

- **Work Package:** `P01.3`
- **Addressed Defects:** `REC-001` (High — `RESOLVED`), `REC-008` (Medium — `RESOLVED`), `REC-022` (Medium — `RESOLVED`)
- **Modified Source Files:**
  - `src/app/core/models/game.models.ts` (`ActionOrigin`)
  - `src/app/app.ts` (`rollDice`, `selectToken`, `scheduleComputerTurn`, `isBotContextValid`)
  - `src/app/features/game/ludo-board.component.ts` (`selectableTokens`, `isCurrentToken`)
  - `src/app/core/services/turn-manager.service.ts` (`BotScheduleContext`, `scheduleBotAction`, `cancelBotSchedule`)
  - `src/app/core/services/bot-player.service.ts` (`chooseMove`)
  - `src/tests/regression/bot-authorization/bot-authorization.regression.spec.ts`

---

## 1. Root Cause Analysis

1. **Human Hijacking of Computer Token Selection (`REC-001`):**
   - `App.selectToken(token)` had no `ActionOrigin` parameter or `player.type` check, and `LudoBoardComponent.selectableTokens()` / `isCurrentToken()` left board cells and yard buttons enabled (`button.can-select`) during the `420 ms` computer thinking delay. Clicking any highlighted computer token cancelled the bot timer and moved the human's chosen token on the computer's behalf.
2. **Unbound Bot Timer Context (`REC-022`):**
   - `TurnManagerService.scheduleBotAction()` scheduled bare callbacks without binding `sessionEpoch`, `turnId`, `expectedPlayerId`, or `expectedPhase`. Combined with `REC-011`, a stale continuation could re-arm a bot timer across session boundaries.
3. **Hard AI Safe-Square False Capture Bonus (`REC-008`):**
   - `BotPlayerService.chooseMove()` re-implemented destination collision checks manually and omitted `SAFE_SQUARES.has(...)`, awarding `+60` capture bonus for landing on opponents standing on protected safe squares (`5,154` erroneous choices across `10,000` matches in Phase 00).

---

## 2. Implemented Remediation

1. **Bi-Directional `ActionOrigin` Enforcement (`app.ts:269-292,402-432`):**
   - Typed `ActionOrigin = 'human' | 'computer'`.
   - Public UI bindings (`(rollRequest)="rollDice($event)"` and `(tokenSelect)="selectToken($event)"`) default to `'human'`.
   - Both `rollDice()` and `selectToken()` enforce `activePlayer.type === origin`, active session (`screen === 'game'`), player eligibility (`finished < 4` and unranked), phase validity, and legal move membership in the controller. Human-origin calls cannot act on computer turns, and computer-origin calls cannot act on human turns.
2. **Board Interaction Guards (`ludo-board.component.ts:490-509`):**
   - `selectableTokens()` and `isCurrentToken()` require `currentPlayer.type === 'human' && engine().phase === 'SELECTING_TOKEN'`, ensuring `0` `button.can-select` elements render during computer turns while preserving active pod indicators and hop/capture animations.
3. **Session & Turn-Bound Bot Scheduling (`turn-manager.service.ts:4-63` & `app.ts:575-645`):**
   - Added monotonic `scheduleToken` cancellation in `TurnManagerService` plus `BotScheduleContext` (`sessionEpoch`, `turnId`, `expectedPlayerId`, `expectedPhase`) validated immediately prior to callback execution.
   - Cancelled pending bot timers on `restart()`, `startGame()`, `replayMatch()`, `backHome()`, `setup()`, `ngOnDestroy()`, and `GAME_OVER`.
4. **Authoritative Capture Scoring in Hard AI (`bot-player.service.ts:7-32`):**
   - Replaced duplicated coordinate collision loops with `engine.previewCaptures(tokenIndex, dice, engine.currentPlayer)`, awarding `legalCaptures.length * 60` strictly when a legal capture will occur (excluding all 8 `SAFE_SQUARES`, friendly tokens, home-lane tokens, and finished tokens).

---

## 3. Quantitative & Regression Verification

- **Regression Suites:**
  - `bot-authorization.regression.spec.ts` (`4/4` passing: `REC-001a`, `REC-001b`, `REC-008`, `P01.3 / REC-022` stale bot timer & cross-origin rejection).
- **70,000-Match Simulation Verification (`audit/phase-01/evidence/simulations/match-simulations-70k.json`):**
  - **Before (`Phase 00`):** `5,154` false safe-square AI choices in `4p_classic_ai_difficulty_matrix`.
  - **After (`Phase 01`):** **`0` false safe-square AI choices** and **`0` illegal moves** across all `70,000` simulated matches.
