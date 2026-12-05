# 05 — Centralized Reactive Game Session State Architecture (`P02.4`)

- **Work Package:** `P02.4 — Centralized Reactive Game Session State`
- **Implemented Modules:**
  - `src/app/core/models/session.models.ts`
  - `src/app/core/state/game-session.store.ts`
  - `src/app/core/state/game-session.facade.ts`
- **Verification Suites:**
  - `src/app/core/state/game-session.store.spec.ts`
  - `src/app/core/state/game-session.facade.spec.ts`

---

## 1. Layered State Ownership Architecture

Phase 02 decomposes session management into five clean layers with zero circular dependencies and zero external state-management bloat (built natively on Angular 21 Signals):

```mermaid
flowchart TD
  UI["Presentation Layer: App Shell, Home, Setup, LudoBoard, Settings, WinnerCelebration"]
  AppLayer["Application Layer: GameSessionFacade, GameSessionStore, PreferencesService"]
  Domain["Domain Layer: GameEngine, DiceProbabilityService, BotPlayerService"]
  Infra["Infrastructure Layer: GamePersistenceService, GameSaveValidator, GameSaveMigrator, ResilientStorageAdapter"]
  Platform["Platform Layer: BrowserStorageAdapter / MemoryStorageAdapter / Future Android Adapter"]

  UI --> AppLayer
  AppLayer --> Domain
  AppLayer --> Infra
  Infra --> Platform
```

- **Authoritative Rule Engine Preserved:** `GameEngine` (`src/app/core/engine/game-engine.ts`) remains the single pure TypeScript implementation of Ludo board movement, captures, safe squares, turn rotation, consecutive-sixes forfeiture, and rankings. Neither `GameSessionStore` nor `GameSessionFacade` duplicates rule calculations.
- **No Divergent Mutable Engine Copies:** `GameSessionStore` owns reactive session lifecycle, revision metadata, and deeply frozen `MatchConfiguration`, deriving `GameEngineSnapshot` on demand from `GameEngineService` via `GameSessionFacade.captureEngineSnapshot()`.

---

## 2. Session Lifecycle vs. Engine Phase Separation

| `SessionLifecycle` (`GameSessionStore`) | Meaning | Permitted `GameEngine.phase` |
|---|---|---|
| `NONE` | Cold boot with no active session in memory | Uninitialized (`players = []`) |
| `CONFIGURING` | User is customizing a match in Setup (existing save untouched) | Previous or uninitialized |
| `ACTIVE` | Match is actively being played on the Game screen | `WAITING_FOR_ROLL`, `ROLLING`, `SELECTING_TOKEN`, `MOVING`, `RESOLVING_TURN` |
| `PAUSED` | Active match checkpointed via Save & Exit (`screen = 'home'`) | `WAITING_FOR_ROLL`, `SELECTING_TOKEN` |
| `COMPLETED` | Match reached terminal `GAME_OVER` ranking | `GAME_OVER` |
| `DISCARDED` | Saved match explicitly cleared/abandoned | Cleared |

---

## 3. Immutable `MatchConfiguration` & `PlayerDescriptor`

`MatchConfiguration` separates immutable player identity (`PlayerDescriptor`: `id`, `name`, `color`, `type`) and match rules (`gameMode`, `advantagePreset`, `difficulty`, `maxConsecutiveSixes`, `extraTurnOnCapture`, `customProbabilities`) from mutable token arrays (`tokens`, `finished`, `captured`) and from Setup-screen form inputs (`playerNames[]`, `selectedColors[]`, `types[]`). `cloneMatchConfiguration()` applies deep `Object.freeze(...)` across descriptors, arrays, custom probability records, and the root configuration object.
