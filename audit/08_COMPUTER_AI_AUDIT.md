# 08 — Computer AI Audit

- **Verification ID:** `VER-AI-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:**
  - `src/app/core/services/bot-player.service.ts` (`lines 1–38`)
  - `src/app/core/services/turn-manager.service.ts` (`lines 1–41`)
  - `src/app/app.ts` (`lines 242–256, 335–344, 449–467, 565–572`)
  - `src/app/features/game/ludo-board.component.ts` (`lines 104, 136, 232, 490–500`)
- **Evidence Files:** `audit/evidence/simulations/match-simulations-70k.json`, `audit/evidence/tests/baseline-b-tests.txt`
- **Overall Verdict:** `PARTIAL` — All three difficulty levels select exclusively legal moves, never stall when no moves exist, and show measurable win-rate separation (`16.30%` Easy vs `31.89%` Medium vs `35.52%` Hard), **but human turn hijacking (`REC-001`), false safe-square capture scoring (`REC-008`), and post-capture stale epoch scheduling (`REC-011`/`REC-022`) are confirmed.**

---

## 1. Tactical Capabilities by Difficulty Level

`BotPlayerService.chooseMove(engine, difficulty)` (`bot-player.service.ts:7-37`) is a single-ply greedy heuristic evaluator (not minimax/expectimax):

### 1.1 Easy (`lines 11`)
- Picks uniformly at random among `engine.legalMoves(dice ?? 1)` via `Math.floor(Math.random() * moves.length)` (note: uses unseeded `Math.random()` rather than `DiceProbabilityService`'s injectable random source).
- Returns `-1` cleanly when `moves.length === 0`.
- Never selects finished (`57`) or illegal tokens (provided `engine.dice` is a valid `1..6` integer).

### 1.2 Medium (`lines 13-18, 31-36`)
- Scores each legal token move by `score = next + (next === 57 ? 100 : 0)`, where `next = position < 0 ? 0 : position + dice`.
- **Behavioral profile:**
  - Strongly prioritizes exact home completion (`57 -> score 157`).
  - Always advances its **furthest-ahead** token (`lead-runner` strategy), leaving yard tokens (`next = 0`, `score = 0`) un-released whenever any board token can legally advance (`next >= 1`).
  - Measurably outperforms Easy in 4-player Classic simulations: **`31.89%` win rate vs `16.30%` for Easy** (nearly **2.0×** Easy's win rate across `10,000` matches).

### 1.3 Hard (`lines 19-30`)
- Adds `+60` on top of Medium's progression score for each opponent player having at least one token at `destination` when `next < 52`.
- **Confirmed Defect (`REC-008` — Medium/High):**
  - `bot-player.service.ts:19-30` **omits `!SAFE_SQUARES.has(`${destination[0]},${destination[1]}`)`**!
  - Whenever an opponent token sits on any of the 8 protected safe squares (4 star squares + 4 colored start squares), Hard AI awards a phantom `+60` capture bonus even though `GameEngine.move()` will capture **0** tokens!
  - Across `10,000` matches in `4p_classic_ai_difficulty_matrix`, Hard AI chose a suboptimal safe-square move over Medium's progression choice **`5,154` times** (`0.52` mistakes per match)!
  - Despite `REC-008`, real captures on unprotected squares still lift Hard AI to **`35.52%` win rate** vs `31.89%` Medium and `16.30%` Easy, and raise match captures from `5.63` to `12.45` per match.
- **Tactical Limitations Recorded Honestly:**
  - Neither Medium nor Hard evaluates **yard-release priority** (releasing a 2nd/3rd token on a `6` scores `0`, losing to advancing an existing token from `10 -> 16`), **safe-square landing bonuses**, **home-lane safety entry (`>= 52`)**, **danger/exposure to trailing opponents**, or **stacked multi-token capture count** (`opponent.tokens.some(...)` awards `+60` once per opponent rather than `60 × tokensCaptured`).

---

## 2. AI Turn Lifecycle & Human Isolation Audit

| Lifecycle Aspect | Source Evidence | Status | Finding |
|---|---|---|---|
| Bot roll scheduling | `app.ts:453-458`, `turn-manager.service.ts:26-33` | PASS | Schedules `rollDice(id, true)` after `480ms`; guards `screen === 'game'`, `phase === 'WAITING_FOR_ROLL'`, and `type === 'computer'` |
| Human blocked from rolling bot die | `app.ts:248`, `ludo-board.component.ts:533` | PASS | Both controller (`!fromComputer`) and UI (`canRoll` checks `player.type === 'human'`) block human roll clicks |
| **Human blocked from selecting bot token (`REC-001`)** | `app.ts:335-344`, `ludo-board.component.ts:104,136,490-500` | **FAIL (`CONFIRMED`)** | **`App.selectToken(token)` has NO `fromComputer` guard and NO `currentPlayer.type === 'human'` check!** During the `420ms` `botSelectDelayMs` window, `<app-board-cell>` (`selectableTokens`) and `.yard-slot-btn` (`isCurrentToken`) remain **clickable (`can-select`)**! Clicking a computer's legal token cancels the bot timer (`line 343`) and forces the computer to execute the human-chosen move! |
| Cancellation on restart / exit | `app.ts:565-572` | PARTIAL (`REC-011` / `REC-022`) | `cancelAllAnimations()` calls `turnManager.cancelBotSchedule()`, **except** when `restart()` occurs mid-`animateCaptures` (`app.ts:399-446`), where missing epoch validation re-invokes `scheduleComputerTurn()` on the aborted session |
| Save & restore during computer turn | `app.ts:122-133` | PASS (when legal moves exist) | `ngOnInit` restores `validTokens` and calls `scheduleComputerTurn()`, resuming computer roll or token selection |
| All-computer matches | `app.html:93-96`, `app.ts:449-467` | PASS | Verified functional; 4 computer players complete full matches autonomously |
