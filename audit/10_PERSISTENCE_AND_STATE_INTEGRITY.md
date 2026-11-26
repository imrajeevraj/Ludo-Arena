# 10 — Persistence and State Integrity Audit

- **Verification ID:** `VER-PER-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Inspected Files:**
  - `src/app/core/services/game-persistence.service.ts` (`lines 1–24`)
  - `src/app/core/services/game-persistence.service.spec.ts` (`lines 1–23`)
  - `src/app/app.ts` (`lines 19–35, 82–139, 469–515, 552–563, 613–681`)
- **Evidence Files:** `audit/evidence/tests/baseline-b-tests.txt`, `audit/evidence/performance/engine-and-persistence-benchmarks.json`
- **Overall Verdict:** `FAIL` — Basic `localStorage` JSON serialization and reload-based restoration work, **but 8 persistence and state-integrity defects (`REC-004`, `REC-007`, `REC-009`, `REC-010`, `REC-014`, `REC-016`, `REC-018`, `REC-024b`) were confirmed and reproduced.**

---

## 1. Persistence Feature Matrix

| Capability | Status | Evidence & Finding |
|---|---|---|
| Save schema versioning (`version: 1`) | PASS | Checked in `app.ts:644` (`state?.version === 1`) |
| Malformed JSON syntax handling | PASS | `GamePersistenceService.load()` throws; `app.ts:88-93` catches, logs warning, and calls `persistence.clear()` (provided `localStorage` itself is accessible) |
| Resume after full browser reload | PASS | `ngOnInit` (`app.ts:96-133`) restores directly into `screen = 'game'` and re-arms bot turns |
| **Resume without page reload (`REC-004`)** | **FAIL (`CONFIRMED`)** | `backHome()` saves and switches to `screen = 'home'`, **where no Continue/Resume button exists** (`app.html:18-22`). Starting any flow from Home overwrites the saved match |
| **Replay customized restored match (`REC-009`)** | **FAIL (`CONFIRMED`)** | `ngOnInit` (`app.ts:98-115`) restores `engine.players` **without syncing `playerCount`, `playerNames`, `selectedColors`, or `types`**. Clicking `Play Again` (`replayMatch() -> startGame()`) wipes the customized match and starts a 4-player all-human default game! |
| Theme & sound preference persistence | PARTIAL (`REC-018`) | Stored in `ludo-arena-theme` and `ludo-arena-muted`, **but unguarded against `SecurityError` / `QuotaExceededError`** (`app.ts:83-84, 554, 561`) |
| **Settings persistence from Home (`REC-014`)** | **FAIL (`CONFIRMED`)** | Changing `difficulty` or `maxConsecutiveSixes` in Home Settings calls `save()` (`app.html:176,182`), writing an **invalid `players: []` game save** to `ludo-arena-save` that fails `isValidSave` on reload — so preferences changed on Home are **lost on reload** AND overwrite/resurrect stale `engine` state! Same bug occurs on Setup `←` (`backHome()` calls `save()`, `app.ts:512`) |
| **`consecutiveSixes > 6` under No-Limit rule (`REC-024b`)** | **FAIL (`CONFIRMED`)** | `isValidSave` (`app.ts:672`) hardcodes `consecutiveSixes <= 6` even when `maxConsecutiveSixes === 0`, silently discarding valid saves after 7 consecutive sixes |

---

## 2. Malformed Snapshot & Invariant Testing (`REC-007` & `REC-016`)

| Malformed Snapshot Scenario | Validated in `isValidSave`? | Runtime Outcome |
|---|---|---|
| Duplicate player IDs / duplicate colors | YES (`app.ts:638`) | Safely rejected |
| Invalid `player.type`, `<2` or `>4` players | YES (`app.ts:617, 626`) | Safely rejected |
| Out-of-range (`<-1`, `>57`) or fractional token positions | YES (`app.ts:630`) | Safely rejected |
| Unknown player IDs in `ranking` | YES (`app.ts:652`) | Safely rejected |
| Invalid `currentPlayerIndex`, `phase`, or `dice` range | YES (`app.ts:646-665`) | Safely rejected |
| **`player.finished` disagrees with tokens at `57`** | **NO** | **Accepted (`REC-007a`)** — `tokens: [57,57,57,57], finished: 0` creates an unwinnable match; `finished: 4` on all players causes an **infinite synchronous `while` loop** in `engine.nextTurn()` (`game-engine.ts:169-171`) that freezes the browser tab! |
| **`SELECTING_TOKEN` phase with zero legal moves for `dice`** | **NO** | **Accepted (`REC-007b`)** — Restores into `SELECTING_TOKEN` with `validTokens = []`, causing a **100% permanent gameplay deadlock** |
| **Duplicate IDs in `ranking` (e.g. `[1, 1, 1]`)** | **NO** | **Accepted (`REC-007c`)** — Prematurely triggers `GAME_OVER` with corrupt duplicate rankings |
| **Completed player (`finished === 4`) marked active** | **NO** | **Accepted (`REC-007c`)** — Grants playable turn to finished player |
| **`GAME_OVER` phase with empty `ranking: []`** | **NO** | **Accepted** — Renders `"Player wins!"` with empty podium |
| **Non-numeric `customBlueSix: true` or `"25"` (`REC-016`)** | **NO** | **Accepted** — Missing `typeof === 'number'` check (`true > 0 && true < 100` evaluates to `true` via JS coercion!) |
| **Oversized `history` array (e.g. 25,000+ entries)** | **NO** | **Accepted (`REC-010`)** — No array bound check |

---

## 3. Storage Failure & Unbounded History Measurements (`REC-010`, `REC-018`)

### 3.1 Storage Restrictions & Multi-Tab Behavior
- **LocalStorage Disabled (`REC-018`):** `app.ts:83` (`localStorage.getItem('ludo-arena-theme')`) throws an uncaught `DOMException (SecurityError)` during `ngOnInit()`, aborting root component initialization before `try / catch` at line 87 is ever reached. Similarly, `restart()` (`line 499`) and `replayMatch()` (`line 506`) call `this.persistence.clear()` without `try / catch`.
- **Quota Exceeded:** `app.ts:470-494` catches `QuotaExceededError` during `save()` and updates `this.announcement = 'The game could not be saved on this device.'` (working).
- **Multiple Open Tabs:** No `window.addEventListener('storage', ...)` listener exists; two open tabs overwrite `ludo-arena-save` with last-writer-wins semantics.

### 3.2 Serialized Save Size & Latency Scaling (`audit/evidence/performance/engine-and-persistence-benchmarks.json`)
`save()` is invoked **twice per turn** (once in `resolveRoll` and once after `selectToken`), serializing the entire `engine.history` array every time:

| `engine.history` Entries | Serialized Payload Size | `JSON.stringify + JSON.parse` p50 | `JSON.stringify + JSON.parse` p95 | Target (`< 50 ms` p95) |
|---:|---:|---:|---:|---|
| `0` (Fresh match) | `729 B` (`0.71 KiB`) | `0.0064 ms` | `0.0069 ms` | PASS |
| `100` (Short 2P match) | `7,028 B` (`6.86 KiB`) | `0.0575 ms` | `0.1106 ms` | PASS |
| `300` (Typical 4P match) | `19,628 B` (`19.17 KiB`) | `0.1559 ms` | `0.1617 ms` | PASS |
| `1,000` (Extended match) | `63,728 B` (`62.23 KiB`) | `0.5024 ms` | `0.7740 ms` | PASS |
| `5,000` ( Tampered / marathon) | `315,728 B` (`308.33 KiB`) | `2.6065 ms` | `4.0052 ms` | PASS |
| `25,000` (Unbounded stress) | `1,575,728 B` (`1,538.80 KiB`) | `13.2261 ms` | `20.5322 ms` (`62.10 ms` max) | Degrades (`max > 50 ms`, approaches 5 MB LocalStorage quota) |

Additionally, `DiceProbabilityService.history` (`dice.service.ts:15, 64`) accumulated **`25,000` entries** across 500 match resets in our stress test because it is never cleared on `startGame()` or `restart()`.
