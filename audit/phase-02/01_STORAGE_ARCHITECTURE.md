# 01 — Platform-Independent Storage Architecture (`P02.1`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Work Package:** `P02.1 — Fault-Tolerant Storage Architecture`
- **Primary Defect Addressed:** `REC-018` (*Unhandled storage `SecurityError` crashes initialization*)
- **Implemented Modules:**
  - `src/app/core/models/storage.models.ts`
  - `src/app/core/persistence/storage-adapter.ts`
  - `src/app/core/persistence/browser-storage.adapter.ts`
  - `src/app/core/persistence/memory-storage.adapter.ts`
  - `src/app/core/persistence/resilient-storage.adapter.ts`

---

## 1. Architectural Separation & Zero Direct Storage Coupling

Prior to Phase 02, `src/app/app.ts` accessed `localStorage.getItem('ludo-arena-theme')`, `localStorage.getItem('ludo-arena-muted')`, and `localStorage.setItem(...)` directly outside protected boundaries, while `GamePersistenceService` called `localStorage.getItem` / `setItem` / `removeItem` directly without fallback or durability metadata.

Phase 02 eliminates **100% of direct browser storage calls** from `App`, gameplay components, and domain services:

```mermaid
flowchart TD
  App["App Shell & Presentation Components"] --> Facade["GameSessionFacade & PreferencesService"]
  Facade --> Persistence["GamePersistenceService"]
  Facade --> Resilient["ResilientStorageAdapter (Reactive StorageHealth)"]
  Persistence --> Resilient
  Resilient -->|"Primary DI Token (PRIMARY_STORAGE_ADAPTER)"| Browser["BrowserStorageAdapter (Protected Web Storage)"]
  Resilient -->|"Automatic Session Fallback"| Memory["MemoryStorageAdapter (Bounded Session Map)"]
  Resilient -.->|"Phase 06 Provider Override"| Android["Future Android / Capacitor Native Storage"]
```

---

## 2. Platform-Independent Storage Contract

Defined in `src/app/core/models/storage.models.ts` and exposed for Angular DI via `PRIMARY_STORAGE_ADAPTER` in `src/app/core/persistence/storage-adapter.ts`:

- **`StorageMode`:** `'persistent' | 'memory-only' | 'unavailable'`
- **`StorageErrorCode`:** `'SECURITY_ERROR' | 'QUOTA_EXCEEDED' | 'STORAGE_UNAVAILABLE' | 'READ_FAILED' | 'WRITE_FAILED' | 'REMOVE_FAILED' | 'SERIALIZATION_ERROR'`
- **`StorageOperationResult<T>`:** Discriminated union explicitly carrying `ok`, `durable: boolean`, and `mode: StorageMode` on every read, write, and delete operation so callers can never mistake volatile memory retention for durable persistence.
- **`StorageHealth`:** Reactive Angular Signal (`ResilientStorageAdapter.health`) reporting `mode`, `durable`, `lastErrorCode`, and `lastSuccessfulWriteAt` without leaking raw browser exception messages or stack traces into the UI.

---

## 3. Adapter Implementations

### 3.1 `BrowserStorageAdapter` (`src/app/core/persistence/browser-storage.adapter.ts`)
- Wraps **property lookup itself** (`globalThis.localStorage`) inside `resolveStorage()` `try/catch` because sandboxed iframes, disabled third-party storage policies, and strict WebView privacy settings throw `DOMException('SecurityError')` on the `window.localStorage` getter before any method is invoked.
- Classifies DOM exceptions (`SecurityError` / code `18`, `QuotaExceededError` / `NS_ERROR_DOM_QUOTA_REACHED` / codes `22` & `1014`, missing Web Storage, and generic I/O failures) into typed `StorageErrorCode` values.
- Never assumes read availability implies write availability.

### 3.2 `MemoryStorageAdapter` (`src/app/core/persistence/memory-storage.adapter.ts`)
- Session-local `Map<string, string>` bounded by `DEFAULT_MEMORY_MAX_KEYS = 32` (FIFO key eviction when capacity is reached) and `DEFAULT_MEMORY_MAX_VALUE_CHARS = 524,288` (`512 KiB` character cap per entry).
- Unconditionally sets `durable: false` and `mode: 'memory-only'` on every result.

### 3.3 `ResilientStorageAdapter` (`src/app/core/persistence/resilient-storage.adapter.ts`)
- Coordinates `PRIMARY_STORAGE_ADAPTER` and `MemoryStorageAdapter` behind a single injectable service.
- Tracks per-key authority metadata (`memoryAuthoritative` and `deletedTombstone`) to prevent stale durable snapshots or failed removals from corrupting or resurrecting session state.
- Exposes `peekDurableItem(key)` strictly for cross-tab optimistic revision inspection when durable storage is accessible.

---

## 4. Android & Capacitor Readiness (`Phase 06`)

Because `GameEngine`, `DiceProbabilityService`, `BotPlayerService`, `GameSessionStore`, `GameSessionFacade`, `PreferencesService`, and `GamePersistenceService` depend only on `StorageAdapter` / `ResilientStorageAdapter` (with `PRIMARY_STORAGE_ADAPTER` injected via Angular DI), Phase 06 native Android packaging can supply a native adapter without modifying game rules, state validators, migrators, or session orchestration.
