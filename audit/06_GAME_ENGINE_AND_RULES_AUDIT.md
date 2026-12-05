# 06 — Game Engine and Rules Audit

- **Verification ID:** `VER-ENG-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:**
  - `src/app/core/engine/game-engine.ts` (`lines 1–180`)
  - `src/app/core/models/game.models.ts` (`lines 1–29`)
  - `src/app/core/services/game-engine.service.ts` (`lines 1–9`)
  - `src/app/core/services/turn-manager.service.ts` (`lines 1–41`)
  - `src/app/app.ts` (`lines 214–468, 580–681`)
  - `src/app/features/game/ludo-board.component.ts` (`lines 271–558`)
- **Evidence Files:** `audit/evidence/tests/board-geometry-verification.json`, `audit/evidence/tests/baseline-b-tests.txt`, `audit/evidence/simulations/match-simulations-70k.json`
- **Overall Engine Verdict:** `PARTIAL` — Core board geometry, clockwise pathing, safe-square protection, stacking, and basic captures work accurately, **but critical rule and state-integrity defects (`REC-002`, `REC-005`, `REC-015`, `REC-023`, `REC-024`) were confirmed.**

---

## 1. Board Geometry & Orientation Verification (`PASS`)

Exhaustive programmatic verification (`audit/evidence/tests/board-geometry-verification.json`) confirmed:

1. **52-Square Common Loop (`COMMON_PATH`, `game-engine.ts:3-9`):**
   - Contains **52 unique `[row, col]` coordinates** on the 15×15 grid (`uniqueCommonCoordinates = 52`).
   - Every consecutive transition `COMMON_PATH[i] -> COMMON_PATH[(i + 1) % 52]` has Chebyshev distance `1` (`nonAdjacentSteps = 0`): orthogonal steps have Manhattan distance `1`, and the four inner-arm corner turns (`[6,5]->[5,6]`, `[5,8]->[6,9]`, `[8,9]->[9,8]`, `[9,6]->[8,5]`) step cleanly across the diagonal arm junction without skipping any track cell.
2. **Quadrant Start Offsets & Home-Entry Transitions (`game-engine.ts:11, 37-51`):**

   | Color | `START_OFFSETS` | Pos `0` (Start) | Pos `50` | Pos `51` (Home Entry) | Pos `52` (Home Lane 1) | Pos `57` (Finished) |
   |---|---:|---|---|---|---|---|
   | `red` | `0` | `[6, 1]` | `[7, 0]` | `[6, 0]` *(Wait: see note below!)* | `[7, 1]` | `[7, 6]` |
   | `green` | `13` | `[1, 8]` | `[0, 7]` | `[0, 8]` | `[1, 7]` | `[6, 7]` |
   | `yellow` | `26` | `[8, 13]` | `[7, 14]` | `[8, 14]` | `[7, 13]` | `[7, 8]` |
   | `blue` | `39` | `[13, 6]` | `[14, 7]` | `[14, 6]` | `[13, 7]` | `[8, 7]` |

   - **Important Geometry Subtlety (Position `50 -> 51 -> 52`):**
     - Look closely at `COMMON_PATH` indices `50` (`[7,0]`) and `51` (`[6,0]`) for Red (and symmetrically `[0,7]->[0,8]` for Green, `[7,14]->[8,14]` for Yellow, `[14,7]->[14,6]` for Blue):
     - In traditional Ludo, a token enters its home column `[7,1]` directly from the middle end-cell `[7,0]` after **51** squares (`0..50`), making total track length 56 (`51` outer + `5` lane + `1` center = `56` or `57` depending on indexing).
     - In `GameEngine`, because a token traverses **all 52** `COMMON_PATH` squares (`0..51`) before entering `position 52`, Red steps `[7,0]` (pos 50, where the entry arrow is drawn!) -> `[6,0]` (pos 51, one cell past the middle row!) -> `[7,1]` (pos 52, diagonally back into the middle home lane, `step51To52Manhattan = 2`)!
     - While consistent across all 4 colors (preserving 100% symmetry in `4p_classic_medium` simulations), visually the token steps one square past the home-entry arrow (`[7,0]`) to `[6,0]` on step `51` before stepping diagonally into `[7,1]` on step `52`! This is a notable **previously unidentified geometry/visual nuance (`REC-032`)** between `entryArrowClass` (`ludo-board.component.ts:424-430`) and `position 51 -> 52`.
3. **4-Orientation Visual Rotation (`toDisplay` / `toDisplayCoord`, `PASS`):**
   - Anchoring Player 1 at bottom-left (`[13, 6]`) via `90° CCW` (`red`), `180°` (`green`), `90° CW` (`yellow`), and `0°` (`blue`) maps every player's start square, home lane, and all 4 star squares (`{[8,2], [2,6], [6,12], [12,8]}`) identically in both `App.toDisplayCoord` (`app.ts:580-592`) and `LudoBoardComponent.toDisplay` (`ludo-board.component.ts:354-366`). Note that `toDisplay` logic is duplicated across `App` and `LudoBoardComponent`.

---

## 2. Token State & Release Rules (`PARTIAL` — `REC-002` Confirmed)

- **Position Model:** `-1` = yard, `0..51` = common path, `52..56` = home lane, `57` = finished center.
- **Verified Working:**
  - Yard release (`position < 0`) requires `dice === 6` (`game-engine.ts:108`) and places the token at `position = 0` (`game-engine.ts:118`).
  - Exact home finish is enforced for positive dice (`position + dice <= 57`, `game-engine.ts:109`); tokens at `57` return `false` in `legalMoves` (`game-engine.ts:107`).
  - Out-of-range token indices (`< 0` or `>= 4`) are absent from `legalMoves`, so `move()` throws `'Illegal move'`.
- **Confirmed Defect (`REC-002` — Critical/High):**
  - `legalMoves(dice)` (`game-engine.ts:105-111`) does **not** validate that `dice` is an integer in `1..6`.
  - For a token on the board (e.g. `position = 10`):
    - `legalMoves(0)` returns `[0]` (zero-step no-op move mutates phase and history).
    - `legalMoves(-1)` returns `[0]` (moves token **backward**; at `position = 0`, `0 + (-1) = -1` sends the player's own token back into the yard!).
    - `legalMoves(47)` returns `[0]` (teleports directly to `57`).
    - `legalMoves(2.5)` returns `[0]`, mutates `player.tokens[0] = 12.5` at `game-engine.ts:120`, and then crashes with `TypeError` at `game-engine.ts:123` (`COMMON_PATH[12.5]` is `undefined`), leaving state corrupted mid-transaction!
  - `move(tokenIndex, dice)` (`game-engine.ts:113-143`) never verifies `dice === this.dice`, allowing a move to execute with a dice value different from the authoritative `engine.dice`.

---

## 3. Capture, Safe-Square & Stacking Rules (`PARTIAL` — `REC-017` Minor Disclosure Gap)

- **Opponent Captures:** Verified (`game-engine.ts:122-138`). Landing on `next < 52` outside `SAFE_SQUARES` resets **all** opponent tokens at that `[row, col]` to `-1` and increments `player.captured` by the number of captured tokens.
- **Capture Preview Consistency:** `previewCaptures` (`game-engine.ts:71-103`) uses identical coordinate and `SAFE_SQUARES` predicates as `move()`.
- **Friendly Stacking & Blockades:** Multiple friendly tokens (and multiple different colors on `SAFE_SQUARES`) can occupy the same square without blocking movement or protecting non-safe squares from multi-token capture (when an opponent lands on 2 stacked tokens on a normal square, **both** stacked tokens are captured simultaneously — intentional casual Ludo rule, no blockade barriers implemented).
- **Home-Lane Protection:** Tokens at `52..57` are excluded by `if (next < 52)` and `if (oppPos < 0 || oppPos >= 52) continue;`, preventing any home-lane captures.
- **Safe-Square Disclosure Gap (`REC-017`):** `SAFE_SQUARES` (`game-engine.ts:12`) protects **8** cells: 4 star cells (`2,6`, `6,12`, `12,8`, `8,2`) **plus** 4 colored start cells (`6,1`, `1,8`, `8,13`, `13,6`). However, `LudoBoardComponent.isStarCell` (`ludo-board.component.ts:415`), `cellLabel` (`line 515`), `App.selectToken`'s `isSafeStarCell` (`app.ts:371`), and the Rules dialog (`app.html:163`: *"Star squares are safe"*) only identify the 4 star cells, leaving protection on the 4 colored start squares undocumented to players.

---

## 4. Turn Lifecycle, Rankings & Rule Discrepancies (`FAIL` — `REC-005`, `REC-015`, `REC-023`, `REC-024`)

1. **Finished Player Receives Phantom Bonus Turn (`REC-005` — Critical/High):**
   - In `game-engine.ts:141`, finishing the 4th token (`player.finished === 4`) appends `player.id` to `this.ranking`.
   - Immediately afterward, `resolveTurn(dice, captures, _reachedHome)` (`lines 145-160`) checks `if (extra)` (`dice === 6 || captures > 0`) **before** checking whether `player.finished === 4` or `this.ranking.length >= this.players.length - 1`!
   - When a player's 4th token finishes from `position 51` by rolling `6`:
     - In a 2-player game (or 2nd-to-last player in 3P/4P), the match **fails to transition to `GAME_OVER`** and prompts the already-finished winner to roll again!
     - Across `70,000` simulated matches, this occurred **`10,761` times** (`audit/evidence/simulations/match-simulations-70k.json`).
2. **Bonus-Turn & Three-Sixes Discrepancies (`REC-015` — Medium):**
   - `GameEngine.resolveTurn(dice, captures, _reachedHome)` (`game-engine.ts:145`) ignores `_reachedHome`: finishing a token on rolls `1..5` does **not** grant a bonus turn (unlike standard Ludo King rules), yet `App.selectToken` (`app.ts:428-429`) passes `outcome.finished` and contains a branch `"Token reached home! Roll again, ..."` that is only ever reachable when `dice === 6`.
   - `App.resolveRoll` (`app.ts:298`) forfeits the 3rd consecutive `6` **before** token movement, whereas `GameEngine` alone allows `move()` on the 3rd `6` and only forfeits the bonus turn afterward in `resolveTurn` (`game-engine.ts:149`).
   - The in-app Rules modal (`app.html:160-166`) omits the three-consecutive-sixes rule entirely.
3. **Unvalidated Engine Initialization (`REC-023` — Medium):**
   - `GameEngine.start(players)` (`game-engine.ts:25-33`) accepts `[]` (0 players -> `undefined` crash), 1 player (`ranking.length >= 0` ends game on first turn), >4 players, duplicate `id`s, and duplicate `color`s without throwing.
4. **Mid-Match Rule Mutation Bugs (`REC-024` — Medium):**
   - `app.ts:298` checks `this.engine.consecutiveSixes === this.maxConsecutiveSixes - 1` using strict `===` instead of `>=`. If a player rolls 3 sixes under `"No three-sixes rule"` (`maxConsecutiveSixes = 0`) and re-enables `"Three sixes ends turn"` (`3`), rolling a 4th consecutive six bypasses forfeiture (`3 !== 2`).
   - Conversely, rolling `>= 7` consecutive sixes under `maxConsecutiveSixes = 0` saves `consecutiveSixes: 7`, which `isValidSave` (`app.ts:672`: `consecutiveSixes <= 6`) **rejects as corrupted on reload**, wiping the valid match!
