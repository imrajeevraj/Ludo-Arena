# 04 — Native Storage Implementation & Async Ordering (`P06.3`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implemented Files:**
  - Native Java: `DurableCheckpointStore.java`, `DurableCheckpointPlugin.java` (`android/app/src/main/java/com/smvmsoftware/ludoarena/`)
  - TypeScript: `NativeStorageAdapter` (`src/app/core/platform/storage/native-storage.adapter.ts`), `PlatformBootstrapService`, `ResilientStorageAdapter`
- **Verification:** `DurableCheckpointStoreTest.java` (Gradle JUnit), `native-storage-adapter.spec.ts`, `native-storage-ordering.spec.ts`, `native-checkpoint-durability.spec.ts`

---

## 1. Hybrid Preloaded Mirror + Serialized `fsync` Native Backend

1. **Startup Initialization Barrier (`provideAppInitializer`):** `PlatformBootstrapService.initializeApplication()` awaits `NativeStorageAdapter.initialize()` **before** Angular instantiates `App`, preloading `ludo-arena-prefs` and `ludo-arena-save` so preference and match restoration never race.
2. **Crash-Consistent Native Backend (`DurableCheckpointPlugin`):**
   - Standard `@capacitor/preferences` uses asynchronous `SharedPreferences.Editor.apply()`. To guarantee true process-death durability without SQLite bloat, `DurableCheckpointStore.java` writes UTF-8 payloads to `<key>.tmp`, invokes `FileOutputStream.getFD().sync()` (`fsync`), atomically renames `<key>.tmp -> <key>.json` (`ATOMIC_MOVE`), and commits synchronously (`SharedPreferences.Editor.commit()`) to `CapacitorStorage` (falling back seamlessly to `@capacitor/preferences` if unavailable).
3. **Revision-Aware FIFO Write Queue & Honest Durability Accounting:**
   - Rejects stale out-of-order writes (`candidate.revision < current.revision` for the same `sessionId`).
   - Distinguishes queued writes (`hasPendingWrites()`) from confirmed native writes (`flushPendingWrites()`).
   - If an async native write or removal rejects, `NativeStorageAdapter` marks `nativeHealthy = false` and notifies `ResilientStorageAdapter.notifyAsyncPrimaryFailure()`, immediately downgrading `storageHealth()` to `durable: false, mode: 'memory-only'` with anti-resurrection tombstones.
