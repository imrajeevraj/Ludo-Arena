# 11 — Phase 01 Defect Reconciliation Register

- **Section:** Phase 01 Section 12 (`Defect Reconciliation Register`)
- **Machine-Readable Counterpart:** `audit/phase-01/defect-remediation-register.json` (plus non-destructive `phase01Remediation` annotations in `audit/defect-register.json`)

---

## 1. Remediation Summary Across All 32 Register Entries

| Classification | Phase 00 Baseline | Phase 01 After | Change |
|---|---:|---:|---:|
| **Critical active defects** | `4` | **`0`** | **`-4` (`100%` eliminated)** |
| **High active defects** | `9` | **`6`** | **`-3` (`100%` of Phase 01 High scope resolved)** |
| **Medium active defects** | `14` | **`8`** | **`-6` (`100%` of Phase 01 Medium scope resolved)** |
| **Low active defects** | `4` | **`2`** | **`-2` (`100%` of Phase 01 Low scope resolved)** |
| **Total active defects** | **`31`** | **`16`** | **`-15` active defects resolved** |
| **Design decisions (`REC-030`)** | `1` | **`1`** | Retained `57`-step scale per handoff |
| **Total register entries** | `32` | `32` | Complete historical continuity |

---

## 2. Detailed Phase 01 Defect Remediation Matrix

| Defect ID | Original Severity | Work Pkg | Before Result | After Result | Verification Status | Modified Files | Regression & Simulation Evidence | Remaining Risks / Limitations |
|---|---|---|---|---|---|---|---|---|
| **`REC-001`** | High | `P01.3` | `FAIL` (human clicks hijacked bot turns) | `PASS` (`0` human moves on bot turns; `0` `button.can-select` on bot turns) | **`RESOLVED`** | `game.models.ts`, `app.ts`, `ludo-board.component.ts` | `bot-authorization.regression.spec.ts` (`REC-001a`, `REC-001b`) | Local UI/controller integrity only (offline client-side app). |
| **`REC-002`** | **Critical** | `P01.1` | `FAIL` (`0`, `-1`, `57`, `2.5`, mismatched dice accepted) | `PASS` (`isValidDiceValue` + `dice === engine.dice` enforced atomically) | **`RESOLVED`** | `game.models.ts`, `game-engine.ts` | `dice-validation.regression.spec.ts` (`REC-002a`, `REC-002b`, `P01.1`) | None. |
| **`REC-003`** | **Critical** | `P01.4` | `FAIL` (dice/hop error froze `ROLLING`/`MOVING` forever) | `PASS` (deterministic face settlement & single-commit move recovery) | **`RESOLVED`** | `app.ts`, `dice-animation.service.ts`, `token-animation.service.ts` | `animation-recovery.regression.spec.ts` (`REC-003a`, `REC-003b`, `P01.4`) | `setTimeout` frame pacing (`REC-020`) remains Phase 04. |
| **`REC-005`** | **Critical** | `P01.2` | `FAIL` (`10,761` phantom turns; delayed 2P `GAME_OVER`) | `PASS` (`0` phantom turns in `70,000` matches; immediate `GAME_OVER`) | **`RESOLVED`** | `game-engine.ts`, `app.ts` | `player-ranking.regression.spec.ts` (`REC-005a`, `REC-005b`); `match-simulations-70k.json` | None. |
| **`REC-006`** | High | `P01.5` | `FAIL` (UI displayed `120%`/`0%` while `35%`/`8%` stayed active; `NaN` crashed) | `PASS` (finite validation, visible clamping notice, `canStartGame()` gate, single source of truth) | **`RESOLVED`** | `dice.service.ts`, `app.ts`, `app.html` | `dice-validation.regression.spec.ts` (`REC-006`, `P01.5`) | None. |
| **`REC-007`** | **Critical** | `P01.1` & `P01.6` | `FAIL` (`nextTurn` infinite loop; `SELECTING_TOKEN` deadlock; duplicate rankings) | `PASS` (bounded `<= players.length` scan + staged `validatePersistedGame()` cross-field invariants) | **`RESOLVED`** | `game-engine.ts`, `game-save-validator.ts`, `app.ts` | `persistence-integrity.regression.spec.ts` (`REC-007a/b/c`); `game-save-validator.spec.ts` | Corrupt saves are discarded cleanly (`persistence.clear()`); versioned schema migration belongs to Phase 02. |
| **`REC-008`** | Medium | `P01.3` | `FAIL` (`5,154` false safe-square `+60` AI choices) | `PASS` (`0` false safe-square AI choices across `70,000` matches) | **`RESOLVED`** | `bot-player.service.ts` | `bot-authorization.regression.spec.ts` (`REC-008`); `match-simulations-70k.json` | Multi-factor AI safety/evasion scoring remains Phase 03. |
| **`REC-011`** | High | `P01.4` | `FAIL` (`restart()` during capture resurrected deleted save) | `PASS` (post-`animateCaptures` `isEpochValid` guard aborts stale writes) | **`RESOLVED`** | `animation-coordinator.service.ts`, `app.ts` | `animation-recovery.regression.spec.ts` (`REC-011`, `P01.4`) | None. |
| **`REC-012`** | Low | `P01.5` | `FAIL` (`advantage: false` leaked `smartBoost` on `strategicBonus`) | `PASS` (`!config.advantage` unconditionally uses uniform `1/6`) | **`RESOLVED`** | `dice.service.ts` | `dice-validation.regression.spec.ts` (`REC-012`); `dice-probability-1.8M.json` | None. |
| **`REC-013`** | Low | `P01.5` | `CONFIRMED` (`mild`/`strong` had dormant `0.08`/`0.12` `smartBoost`) | `PASS` (`smartBoost: 0` across all built-in presets `fair`, `mild`, `strong`) | **`RESOLVED`** | `dice.service.ts` | `dice-validation.regression.spec.ts` (`REC-013`, `P01.5`) | Optional custom API parameter retained (`default 0`). |
| **`REC-015`** | Medium | `P01.2` | `FAIL` (rules omitted three-sixes; split controller/engine logic) | `PASS` (unified `evaluateRoll`/`resolveTurn` + updated `.rules-list` & announcements) | **`RESOLVED`** | `game-engine.ts`, `app.ts`, `app.html` | `turn-management.regression.spec.ts` (`REC-015`) | None. |
| **`REC-016`** | Medium | `P01.6` | `FAIL` (`customBlueSix: true` & `'25'` accepted via JS coercion) | `PASS` (`isValidCustomSixPercent` requires finite `typeof === 'number'`) | **`RESOLVED`** | `game-save-validator.ts`, `dice.service.ts`, `app.ts` | `persistence-integrity.regression.spec.ts` (`REC-016`) | None. |
| **`REC-022`** | Medium | `P01.3` | `PARTIAL` (bot timer lacked epoch/turn context binding) | `PASS` (`BotScheduleContext` + monotonic `scheduleToken` enforced) | **`RESOLVED`** | `turn-manager.service.ts`, `app.ts` | `bot-authorization.regression.spec.ts` (`P01.3 / REC-022`) | None. |
| **`REC-023`** | Medium | `P01.1` | `FAIL` (`start([])`, duplicate IDs/colors, blank names accepted) | `PASS` (atomic `GameEngine.start()` validation + `App.startGame()` name sanitization) | **`RESOLVED`** | `game-engine.ts`, `app.ts` | `player-ranking.regression.spec.ts` (`REC-023`) | None. |
| **`REC-024`** | Medium | `P01.2` & `P01.6` | `FAIL` (`===` bypassed mid-turn 3-sixes; `>6` streaks failed restore) | `PASS` (`>= maxConsecutiveSixes - 1` + `0..1000` streak save validation) | **`RESOLVED`** | `game-engine.ts`, `game-save-validator.ts`, `app.ts`, `app.html` | `turn-management.regression.spec.ts` (`REC-024a`, `REC-024b`) | None. |
| **`REC-030`** | Low | `P01.1` | `DESIGN_DECISION_REQUIRED` (`pos 50 -> 51 -> 52` vs visual arrow at `pos 50`) | Retained `57` finished scale for backward test & v1 save compatibility | **`DESIGN_DECISION_REQUIRED`** | Documented in `01_ENGINE_INPUT_AND_LOOP_HARDENING.md` | `game-engine.spec.ts`, `board-geometry-verification.json` | Visual entry-arrow alignment deferred to Phase 05 UI pass. |

---

## 3. Deferred Backlog Summary (`16` Remaining Active Defects)

- **Phase 02 (Persistence & Session Architecture — `5` defects):** `REC-004` (High), `REC-009` (High), `REC-010` (Medium), `REC-014` (High), `REC-018` (High).
- **Phase 04 (Animation Performance — `2` defects):** `REC-020` (Medium), `REC-026` (Medium).
- **Phase 05 (UI/UX, Responsive, Accessibility & PWA Assets — `6` defects):** `REC-017` (Low), `REC-019` (Medium), `REC-021` (High), `REC-025` (Medium), `REC-027` (Medium), `REC-029` (Low).
- **Phase 06 (Native Android / Capacitor — `1` defect):** `REC-032` (High).
- **Phase 08 (Security & CSP Hardening — `1` defect):** `REC-028` (Medium).
- **Phase 09 (Release Governance & Cross-Shell Tooling — `1` defect):** `REC-031` (Medium).
