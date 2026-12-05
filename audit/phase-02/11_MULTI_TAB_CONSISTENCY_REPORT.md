# 11 — Multi-Tab Consistency & Concurrency Report (`P02.8 §5`)

- **Work Package:** `P02.8 §5 — Multi-Tab Behavior`
- **Implemented Modules:**
  - `src/app/core/services/game-persistence.service.ts` (`saveValidatedSession` OCC checks)
  - `src/app/core/state/game-session.facade.ts` (`tabId`, `BroadcastChannel`, `storage` event listener, `handleExternalStorageCheck`, `takeOverSession`)
  - `src/app/app.ts` & `src/app/app.html` (`.conflict-banner`, `resolveMultiTabSync`, `resolveMultiTabTakeover`)
- **Verification Suites:**
  - `src/tests/regression/persistence/multi-tab-persistence.regression.spec.ts`
  - `audit/phase-02/persistence-benchmark.json` (`200` controlled stale-session race tests)

---

## 1. Multi-Tab Conflict Policy

Each running `GameSessionFacade` instance generates a unique `tabId` (`tab-${ts}-${csprng}`) and subscribes to:
1. `window.addEventListener('storage', ...)` for cross-tab `ludo-arena-save` and `ludo-arena-prefs` mutations.
2. `BroadcastChannel('ludo-arena-session-sync')` (with `.unref?.()` and `DestroyRef` cleanup) for immediate same-origin notification.

Before any non-forced checkpoint write (`!allowOverwriteExternal`), `GamePersistenceService.saveValidatedSession()` peeks raw durable storage (`peekDurableItem('ludo-arena-save')`) and enforces four optimistic concurrency rules:

| Cross-Tab Condition | Detection Rule | Action Taken |
|---|---|---|
| **Tab A advanced same match** | `remote.sessionId === local.sessionId` and (`remote.revision > expectedBaseRevision` or `remote.revision >= candidate.revision && remote.lastWriterTabId !== tabId`) | Blocks stale write (`REMOTE_REVISION_NEWER`); surfaces `.conflict-banner` with **Sync Latest** & **Save Here** |
| **Tab A discarded match** | `hadPriorDurableSaveForSession === true` and `durablePeek.value === null` | Blocks stale resurrection (`EXTERNAL_DISCARD`); surfaces `.conflict-banner` with **Save Here** takeover option |
| **Tab A started a different match** | `hadPriorDurableSaveForSession === true` and `remote.sessionId !== local.sessionId` | Blocks stale session overwrite (`EXTERNAL_SESSION_REPLACED`); offers **Sync Latest** or **Save Here** |
| **Tab A changed preferences** | `storage` / `BroadcastChannel` event on `ludo-arena-prefs` | `PreferencesService.syncFromExternalStorage()` updates theme/sound reactively without touching active match state |

---

## 2. Explicit User Recovery Controls & Tab Closure Behavior

- **Sync Latest (`resolveMultiTabSync()`):** Cancels local animations and atomically hydrates the newer durable snapshot from Tab A so play continues seamlessly from the latest turn.
- **Save Here / Take Over (`resolveMultiTabTakeover()` -> `takeOverSession()`):** Advances local base revision above `remote.revision` and writes with `allowOverwriteExternal: true` and `lastWriterTabId: this.tabId`, transferring active ownership cleanly (including after Tab A closes, since no lease lock permanently blocks takeover).

---

## 3. Documented Guarantees & Platform Limitations

- **Verified Guarantees:**
  - `0 / 200` stale session writes accepted in sequential cross-tab revision/discard/replace race tests.
  - `0` resurrected deleted saves when another tab discards a match.
  - Seamless reactive preference synchronization across tabs.
- **Explicit Honest Limitation (Per `P02.8 §5`):**
  - Browser `localStorage` is a synchronous key-value API without kernel-level or cross-process compare-and-swap (`CAS`) transactions (`getItem` followed by `setItem` is a two-step check-then-act sequence). While `BroadcastChannel` + pre-write `peekDurableItem` revision checks eliminate ordinary multi-tab stale overwrites and tab-switch races, sub-millisecond simultaneous `setItem` calls across two OS threads cannot be made hardware-atomic with `localStorage` alone without `navigator.locks` or IndexedDB transactions.
