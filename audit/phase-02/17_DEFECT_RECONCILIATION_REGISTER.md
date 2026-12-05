# 17 — Phase 02 Defect Reconciliation Register (`Section 10`)

- **Section:** Phase 02 Section 10 (`Defect Reconciliation Requirements`)
- **Machine-Readable Counterparts:**
  - `audit/phase-02/defect-remediation-register.json`
  - `audit/defect-register.json` (updated non-destructively with `phase02Remediation` and `phase02Summary` while preserving all historical Phase 00 and Phase 01 fields)

---

## 1. Cumulative Defect Progression Across All 32 Register Entries

| Severity / Classification | Phase 00 Baseline | Phase 01 After | Phase 02 After | Phase 02 Delta |
|---|---:|---:|---:|---:|
| **Critical active defects** | `4` | `0` | **`0`** | `0` (`100%` eliminated in Phase 01) |
| **High active defects** | `9` | `6` | **`2`** | **`-4` (`REC-004`, `REC-009`, `REC-014`, `REC-018` `RESOLVED`)** |
| **Medium active defects** | `14` | `8` | **`7`** | **`-1` (`REC-010` `RESOLVED`)** |
| **Low active defects** | `4` | `2` | **`2`** | `0` (`REC-017`, `REC-029` assigned to Phase 05) |
| **Total active defects** | **`31`** | **`16`** | **`11`** | **`-5` (`100%` of Phase 02 defect backlog closed)** |
| **Design decisions (`REC-030`)** | `1` | `1` | **`1`** | Preserved `57`-step scale |
| **Total register entries** | `32` | `32` | **`32`** | `20` `RESOLVED`, `11` `DEFERRED` (Phases 04–09), `1` `DESIGN_DECISION_REQUIRED` |

---

## 2. Mandatory Phase 02 Defect Closure Table (`Section 10`)

| Defect ID | Original Severity | Work Package | Original Root Cause | Implementation Changes & Modified Files | Regression Test Identifiers | Before Result | After Result | Runtime & Simulation Evidence | Remaining Limitations | Final Status |
|---|---|---|---|---|---|---|---|---|---|---|
| **`REC-004`** | **High** | `P02.3` | Restore logic existed only inside `App.ngOnInit()`; `backHome()` navigated to Home where no `Continue Game` CTA existed. | Added `hasResumableMatch()`, `resumableSummary()`, `resumeSavedMatch()` / `continueGame()`, `.resume-card` on Home with live match summary, non-destructive Setup navigation, and `.confirm-modal` replacement confirmation (`game-session.store.ts`, `game-session.facade.ts`, `game-persistence.service.ts`, `app.ts`, `app.html`, `app.css`). | `persistence-integrity.regression.spec.ts` (`REC-004`); `session-lifecycle.regression.spec.ts`; `checkpoint-recovery.regression.spec.ts` | `FAIL` (`homeText` lacked Continue/Resume control) | **`PASS`** (`Continue Game` + summary rendered; resumes without reload) | Browser E2E `Workflows 1, 3, 4` (`01-home-continue-game-card.png`, `02-setup-replace-save-confirm-modal.png`); `10,000`-match / `113,755`-checkpoint round-trip simulation | None. | **`RESOLVED`** |
| **`REC-009`** | **High** | `P02.4` & `P02.5` | `ngOnInit()` hydrated `engine.players` without storing a match configuration, and `replayMatch()` called `startGame()` using 4-player all-human setup defaults. | Introduced deeply frozen `MatchConfiguration` (`PlayerDescriptor[]`, `gameMode`, `advantagePreset`, `difficulty`, `maxConsecutiveSixes`, `customProbabilities`) in `GameSessionStore` and `GameSessionFacade.replaySession()`, assigning a new `sessionId` and resetting all progress (`session.models.ts`, `game-session.store.ts`, `game-session.facade.ts`, `app.ts`). | `persistence-integrity.regression.spec.ts` (`REC-009`); `session-lifecycle.regression.spec.ts` | `FAIL` (restored 2P match replayed as 4P default match) | **`PASS`** (exact players, names, colors, types, mode, custom %, difficulty, and six-limit preserved) | Browser E2E `Workflow 2` (`03-completed-custom-match-celebration.png`); `100`-cycle replay stress benchmark | None. | **`RESOLVED`** |
| **`REC-010`** | **Medium** | `P02.6` | `DiceProbabilityService.history` was never cleared across matches and `GameEngine.history` grew without bound in memory and `localStorage`. | Created `BoundedRingBuffer<T>(250)` (`MAX_DICE_HISTORY = 250`, `MAX_TURN_HISTORY = 250`), wired `resetHistory()` on new match, replay, and discard, and added independent saturating `AggregateMatchStats` (`ring-buffer.ts`, `game-engine.ts`, `dice.service.ts`, `game-session.facade.ts`). | `persistence-integrity.regression.spec.ts` (`REC-010`); `storage-adapter.spec.ts`; `game-session.facade.spec.ts` | `FAIL` (`diceService.history.length` remained `2` after `startGame()`; payload grew to `1.54 MiB` at `25k` turns) | **`PASS`** (`history` cleared on start/replay; capped at `250` entries; payload plateaus at `17,841 B` through `10,000` turns) | `persistence-benchmark.json` (`0 -> 250 -> 1,000 -> 10,000` turns); `1.8M` dice & `70k` match simulations | Long-term cross-match player career progression remains Phase 07 scope. | **`RESOLVED`** |
| **`REC-014`** | **High** | `P02.2` | Global preferences and match saves shared `save()`, causing Home/Setup settings changes to write invalid `players: []` snapshots to `ludo-arena-save`. | Created `PreferencesService` (`ludo-arena-prefs`, `version: 1`) with idempotent legacy migration from `ludo-arena-theme`/`ludo-arena-muted`, decoupled Settings modal bindings, and enforced the 6-point Valid Session Write Guard in `GameSessionFacade.saveCheckpoint()` (`preferences.models.ts`, `preferences.service.ts`, `game-session.facade.ts`, `app.ts`, `app.html`). | `persistence-integrity.regression.spec.ts` (`REC-014`); `preferences.service.spec.ts`; `game-session.facade.spec.ts` | `FAIL` (`save()` on Home wrote empty `players` into `ludo-arena-save`) | **`PASS`** (`ludo-arena-prefs` isolated; `saveCheckpoint()` rejects `NONE`/`CONFIGURING`/`DISCARDED` writes) | `preferences.service.spec.ts`; `multi-tab-persistence.regression.spec.ts` (cross-tab preference sync) | None. | **`RESOLVED`** |
| **`REC-018`** | **High** | `P02.1` | Direct unguarded `localStorage` calls in `App.ngOnInit`, `toggleTheme`, `toggleSound`, and `GamePersistenceService` threw uncaught `SecurityError` / `QuotaExceededError`. | Implemented `StorageAdapter`, `BrowserStorageAdapter` (guarding property getter + methods), `MemoryStorageAdapter`, and `ResilientStorageAdapter` with reactive `StorageHealth`, deletion tombstones, authoritative memory masking, revision-aware reconciliation, and `.storage-warning-banner` (`storage.models.ts`, `storage-adapter.ts`, `browser-storage.adapter.ts`, `memory-storage.adapter.ts`, `resilient-storage.adapter.ts`, `game-persistence.service.ts`, `app.ts`, `app.html`). | `persistence-integrity.regression.spec.ts` (`REC-018`); `storage-adapter.spec.ts`; `resilient-storage.adapter.spec.ts`; `session-lifecycle.regression.spec.ts` | `FAIL` (`DOMException: SecurityError` crashed `App.ngOnInit`) | **`PASS`** (`0` crashes; automatic `memory-only` fallback with warning banner and in-session `Continue Game`) | Browser E2E `Workflow 3` (`04-memory-only-storage-warning-gameplay.png`, `05-memory-only-home-continue.png`); `200`-cycle fault/recovery stress test (`0` resurrected saves) | Memory-only snapshots live for the current browser tab session only (accurately disclosed to the user). | **`RESOLVED`** |

---

## 3. Additional Phase 02 Architectural Deliverables (No Fabricated Defect IDs)

Per Section 10 (*"Record schema migration as an additional architectural deliverable. Do not invent a historical defect identifier for the migration requirement"*):

1. **Deterministic V1 -> V2 Save Schema & Migration Engine (`P02.7`):**
   - `PersistedGameV2` schema + `validatePersistedGameV2` (`src/app/core/persistence/game-save-validator.ts`)
   - Pure deterministic FNV-1a `migratePersistedGame` (`src/app/core/persistence/game-save-migrator.ts`)
   - Non-destructive `UNSUPPORTED_VERSION` preservation and `STORAGE_FAILED` V1 durable retention (`src/app/core/services/game-persistence.service.ts`)
   - Verified across `20` unit/migration scenarios, `1,000` benchmark iterations (`p95 = 0.2582 ms`), and Browser E2E `Workflow 4`.
2. **Interrupted-Roll `pendingRoll` Checkpoint & Multi-Tab Concurrency (`P02.8`):**
   - Immediate `pendingRoll` checkpointing on authoritative dice roll generation prevents mid-animation reload reroll exploitation (`checkpoint-recovery.regression.spec.ts`).
   - Optimistic `revision` & `lastWriterTabId` checks + `BroadcastChannel` / `storage` event listeners block stale cross-tab writes (`0 / 200` stale writes accepted) and offer explicit **Sync Latest** or **Save Here** recovery (`multi-tab-persistence.regression.spec.ts`).

---

## 4. Remaining Active Backlog (`11` Deferred Defects Assigned to Phases 04–09)

- **Phase 04 (Advanced Animation Engine — `2` Medium):** `REC-020` (`requestAnimationFrame` scheduling), `REC-026` (`LudoBoardComponent` cell token lookup memoization).
- **Phase 05 (UI/UX, Responsive Layout, Accessibility & PWA Assets — `1` High, `3` Medium, `2` Low):** `REC-021` (High — landscape `844x390` & `768px`-height overflow), `REC-019` (Medium — modal focus trap & `Escape`), `REC-025` (Medium — raster & maskable PWA PNG icons), `REC-027` (Medium — light-mode muted contrast `4.27:1` & `<24px` compact cells), `REC-017` (Low — start-square safe indicator disclosure), `REC-029` (Low — player pod captured/finished badges).
- **Phase 06 (Native Android Application — `1` High):** `REC-032` (Capacitor Android project & mobile OS bridges).
- **Phase 08 (Production Security & CSP — `1` Medium):** `REC-028` (`inlineCritical` / `security.autoCsp` & CLI transitive dev advisories).
- **Phase 09 (Release Governance & Tooling — `1` Medium):** `REC-031` (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`, semantic release tagging).
