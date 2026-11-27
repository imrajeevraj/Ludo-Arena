# 02 — Storage Failure Recovery & Fallback Consistency (`P02.1` / `REC-018`)

- **Defect Closed:** `REC-018` (*High — Unhandled storage `SecurityError` crashes initialization*)
- **Verification Suites:**
  - `src/app/core/persistence/storage-adapter.spec.ts`
  - `src/app/core/persistence/resilient-storage.adapter.spec.ts`
  - `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-018`)
  - `src/tests/regression/persistence/session-lifecycle.regression.spec.ts`
  - `audit/scripts/run-phase02-browser-e2e.mjs` (`Workflow 3`)

---

## 1. Root Cause & Failure Modes Remediated

At baseline and in Phase 01 (where `REC-018` remained explicitly deferred to Phase 02), `App.ngOnInit()` executed `localStorage.getItem('ludo-arena-theme')` outside `try/catch`, throwing an uncaught `SecurityError` that aborted root component initialization whenever browser storage was restricted. Direct calls in `toggleTheme()`, `toggleSound()`, `restart()`, and `replayMatch()` were similarly unprotected.

Phase 02 remediates all 11 failure scenarios specified in `P02.1 §2` & `§6`:

| Failure Scenario | Adapter Handling | Resulting `StorageMode` | Gameplay Impact |
|---|---|---|---|
| `window.localStorage` undefined | `resolveStorage()` returns `STORAGE_UNAVAILABLE` | `memory-only` | App boots cleanly; full session playable |
| `window.localStorage` getter throws `SecurityError` | Caught in `resolveStorage()` | `memory-only` | App boots cleanly; warning banner shown |
| `getItem()` throws `SecurityError` | Caught in `BrowserStorageAdapter.getItem()` | `memory-only` | Reads fall back to `MemoryStorageAdapter` |
| `setItem()` throws `QuotaExceededError` | Caught in `BrowserStorageAdapter.setItem()`; `memoryAuthoritative = true` | `memory-only` | Latest turn retained in memory; stale durable save masked |
| `removeItem()` throws | Caught; `deletedTombstone = true` recorded | `memory-only` | Discarded match cannot resurrect on subsequent reads |
| `JSON.stringify` circular/serialization error | Caught in `GamePersistenceService.save()` -> `SERIALIZATION_ERROR` | Preserves current health | Returns structured failure without crashing |
| Primary + fallback both reject oversized write | Returns `ok: false`, `durable: false` | `unavailable` | Non-blocking warning announced; turn continues |

---

## 2. Anti-Stale & Anti-Resurrection Invariants (`P02.1 §4`)

1. **Authoritative Memory Masking (`memoryAuthoritative = true`):**
   - Suppose revision `1` was saved durably, and revision `2` fails with `QuotaExceededError` on `localStorage.setItem` while `localStorage.getItem` still succeeds.
   - `ResilientStorageAdapter` marks `'ludo-arena-save'` as `memoryAuthoritative = true`. Subsequent `getItem('ludo-arena-save')` calls read revision `2` from `MemoryStorageAdapter` (`durable: false`) rather than returning stale durable revision `1`.
2. **Deletion Tombstones (`deletedTombstone = true`):**
   - If `clear()` / `removeItem('ludo-arena-save')` fails on durable storage, `ResilientStorageAdapter` records `deletedTombstone = true` and deletes the fallback entry.
   - Subsequent `getItem('ludo-arena-save')` calls retry `primary.removeItem(key)` opportunistically and unconditionally return `value: null`, guaranteeing **zero resurrected deleted saves** (`0 / 200` in fault-recovery stress testing).
3. **Revision-Aware Recovery Reconciliation:**
   - When durable storage recovers, `tryReconcileToPrimary()` inspects durable metadata (`sessionId`, `revision`) before flushing `memVal`:
     - If durable storage holds the same `sessionId` at a **higher** `revision` (written by another tab after storage recovered), `ResilientStorageAdapter` adopts the newer durable snapshot (`ADOPTED_NEWER_DURABLE`).
     - Otherwise, it flushes the authoritative memory snapshot to durable storage (`FLUSHED_TO_DURABLE`) and restores `StorageHealth` to `{ mode: 'persistent', durable: true }`.

---

## 3. Honest Durability Communication (`P02.1 §5`)

- Whenever `!storageHealth().durable`, `App` renders a concise non-blocking status banner (`.storage-warning-banner`):
  > *"Device storage is unavailable. You can continue playing, but your game may be lost when you close this app."*
- On Save & Exit (`App.backHome()`), `"Game saved."` is announced **only** when `pauseRes.ok && pauseRes.durable === true`. In `memory-only` mode, `backHome()` announces `STORAGE_UNAVAILABLE_WARNING` and tags the Home screen summary card with `(Session memory only)`.
