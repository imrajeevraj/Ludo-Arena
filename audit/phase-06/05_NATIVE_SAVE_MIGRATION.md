# 05 — Native Save & Preferences Migration (`P06.3 §4`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `NativeStorageAdapter.migrateFromLegacyWebViewStorage()` (`src/app/core/platform/storage/native-storage.adapter.ts`), `migratePersistedGame()` (`src/app/core/persistence/game-save-migrator.ts`)
- **Verification:** `native-migration.spec.ts`, `game-save-migrator.spec.ts` (`100.00%` line & branch coverage)

---

## 1. Six-Step Verified Migration Pipeline

When Ludo Arena boots natively on Android prior to `NATIVE_WEBVIEW_MIGRATION_MARKER` (`ludo-arena-native-migrated-v1`):
1. Safely reads legacy keys (`ludo-arena-save`, `ludo-arena-prefs`, `ludo-arena-theme`, `ludo-arena-muted`) from the Android WebView's `localStorage` only when native storage does not already hold an authoritative entry.
2. Validates saves with `migratePersistedGame` and checks the preference, theme and mute domains before migration. Malformed legacy values stay available for recovery.
3. Deterministically upgrades `PersistedGameV1 -> PersistedGameV2` where needed (preserving unsupported future schema versions non-destructively).
4. Writes the validated payload to native `DurableCheckpoint` (synced temporary file followed by atomic replacement).
5. Reads back the persisted native payload and verifies byte-for-byte equality.
6. Removes the legacy WebView `localStorage` key **only after** read-back verification succeeds (interrupted writes preserve the legacy WebView copy intact for automatic retry on next launch).

## 2. Explicit Scope Boundary (Browser vs. Installed APK)

Per `P06.3 §4`, an external browser's (e.g., Chrome or desktop PWA) `localStorage` lives in a separate OS sandbox from the installed `com.smvmsoftware.ludoarena` Android WebView. Installing the APK does **not** claim to import saves from external browser apps; migration applies strictly to legacy data inside the app's own WebView storage and across native APK upgrades (`versionCode 1 -> 2`).
