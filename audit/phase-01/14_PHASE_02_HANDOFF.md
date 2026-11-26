# 14 — Phase 02 Implementation Handoff (`Persistence, Session Store & Storage Resilience`)

- **Completed Phase:** Phase 01 — Core Engine Hardening (`feature/phase-01-core-engine-hardening`, `75.00%` verified completion, `0` Critical defects)
- **Next Assigned Phase:** Phase 02 — Persistence Modernization, Continue/Replay Flows & Storage Resilience *(Do NOT start without explicit user authorization)*
- **Target Acceptance Gate:** Convert the remaining **5 RED tests** in `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018`) to **GREEN**, bringing the complete unfiltered test suite to **100% PASS**.

---

## 1. Prioritized Phase 02 Engineering Backlog

| Priority | Backlog Item | Linked Defect(s) | Primary Target Files | Architectural Specification | Acceptance Gate |
|---:|---|---|---|---|---|
| **P2.1** | **Storage Failure Abstraction & In-Memory Fallback** | **`REC-018`** (High) | `src/app/core/services/game-persistence.service.ts`, `src/app/app.ts` | Centralize **all** `localStorage` reads/writes/deletes (`ludo-arena-save`, `ludo-arena-prefs` / theme / muted) behind a safe `StorageAdapter` in `GamePersistenceService` catching `SecurityError` and `QuotaExceededError`, falling back seamlessly to an in-memory `Map<string, string>` when Web Storage is blocked (private iframes, strict browser privacy modes, locked WebViews). | `persistence-integrity.regression.spec.ts` (`REC-018`) |
| **P2.2** | **Preferences vs Match-Storage Separation** | **`REC-014`** (High) | `src/app/core/services/game-persistence.service.ts`, `src/app/app.ts`, `src/app/app.html` | Split user preferences (`darkTheme`, `muted`, default `difficulty`, default `maxConsecutiveSixes`) into `ludo-arena-prefs` (`version: 1`). Restrict `saveMatch()` (`ludo-arena-save`) strictly to active or completed matches (`engine.players.length >= 2` while in an active match lifecycle) so changing settings on Home or clicking `←` Back on Setup never overwrites or corrupts a saved match. | `persistence-integrity.regression.spec.ts` (`REC-014`) |
| **P2.3** | **Complete Continue / Resume Game Flow on Home** | **`REC-004`** (High) | `src/app/app.ts`, `src/app/app.html`, `src/app/app.css` | Expose `hasResumableMatch(): boolean` (validated via `validatePersistedGame()`) and `resumeSavedMatch(): void` extracted from `ngOnInit()`. Render a prominent **Continue Saved Match** control on the Home screen whenever a valid non-`GAME_OVER` save exists so players can Save & Exit (`backHome()`) and resume without reloading the browser, and prompt/clear cleanly when starting a brand-new setup. | `persistence-integrity.regression.spec.ts` (`REC-004`) |
| **P2.4** | **Centralized Session Config & Replay Preservation** | **`REC-009`** (High) | `src/app/app.ts` (or dedicated `GameSessionService`) | Synchronize `playerCount`, `selectedColors`, `playerNames`, and `types` from `state.players` during `hydrateSavedGame()` / `resumeSavedMatch()` (or persist an explicit `matchSetupConfig` descriptor) so clicking **Play Again** (`replayMatch()`) after restoring a customized 2P/3P/Bot match preserves exact player count, names, colors, types, dice mode, and difficulty. | `persistence-integrity.regression.spec.ts` (`REC-009`) |
| **P2.5** | **Bounded Roll & Turn History Management** | **`REC-010`** (Medium) | `src/app/core/services/dice.service.ts`, `src/app/core/engine/game-engine.ts`, `src/app/app.ts` | Add `diceService.resetHistory()` invoked on `startGame()` / `replayMatch()`, and enforce ring-buffer caps (e.g. `MAX_HISTORY_ENTRIES = 250`) on both `DiceProbabilityService.history` and `GameEngine.history` so prolonged sessions keep serialized LocalStorage payloads `< 20 KiB` (`< 0.2 ms` p95 save latency). | `persistence-integrity.regression.spec.ts` (`REC-010`) |
| **P2.6** | **Versioned Schema Migration (`v1 -> v2`)** | Architecture | `src/app/core/engine/game-save-validator.ts`, `game-persistence.service.ts` | Introduce explicit `version: 2` match schema with deterministic `migrateV1ToV2()` upcaster so existing `v1` saves upgrade transparently without data loss, plus schema fuzzing unit tests raising `game-save-validator.ts` line coverage above `95%`. | New `game-save-migration.spec.ts` |

---

## 2. Phase 02 Entry Preconditions (Already Satisfied by Phase 01)

1. `validatePersistedGame()` (`src/app/core/engine/game-save-validator.ts`) already enforces all cross-field engine invariants (`REC-007`, `REC-016`, `REC-024b`) and can be called directly by `hasResumableMatch()` and `resumeSavedMatch()`.
2. `cancelAllAnimations()` and `sessionEpoch` / `turnSequence` isolation (`P01.3` & `P01.4`) already guarantee clean teardown when switching between `game`, `home`, and `setup`.
3. Once all 5 Phase 02 persistence tests turn GREEN, remove `--exclude="src/tests/regression/persistence/persistence-integrity.regression.spec.ts"` from `.github/workflows/ci.yml` so 100% of unit, regression, and simulation suites run in a single blocking CI step.
