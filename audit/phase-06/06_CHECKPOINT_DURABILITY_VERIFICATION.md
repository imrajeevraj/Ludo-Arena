# 06 — Authoritative Checkpoint Durability Verification (`P06.3 §3`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `App.rollDice()` (`src/app/app.ts`), `GameSessionFacade.recordPendingRoll()`, `NativeStorageAdapter.flushPendingWrites()`, `DurableCheckpointStore.java`
- **Verification:** `native-checkpoint-durability.spec.ts`, `DurableCheckpointStoreTest.java`, Android Emulator Workflow 15 (`am force-stop`)

---

## 1. Crash-Consistent Pending-Roll Transaction Sequence

On `ANDROID_NATIVE`, every dice roll executes the strict atomic checkpoint pipeline:
1. Validate turn & origin (`human` vs `computer`) and acquire `AnimationCoordinatorService` roll epoch.
2. Generate authoritative dice value (`1..6`) **once** via `DiceProbabilityService`.
3. Commit `pendingRoll: { playerId, dice }` via `sessionFacade.recordPendingRoll(...)`.
4. **Await `persistence.flushPendingWrites()`** — guaranteeing `DurableCheckpointStore.writeAtomic()` completes `FileDescriptor.sync()` (`fsync`), atomic `.tmp -> .json` rename, and synchronous `SharedPreferences.commit()` **before** visual 3D dice rotation begins.
5. Upon roll settlement, resolve legal moves, clear `pendingRoll`, and persist the `SELECTING_TOKEN` or next-turn checkpoint.

Abrupt OS process termination (`adb shell am force-stop com.smvmsoftware.ludoarena` or `SIGKILL`) mid-roll restores the exact `pendingRoll.dice` on relaunch with **`0` duplicate rolls and `0` reroll exploits**.
