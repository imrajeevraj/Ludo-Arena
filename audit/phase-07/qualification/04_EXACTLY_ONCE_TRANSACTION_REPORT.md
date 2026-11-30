# Exactly-once completion

The archive reads one validated durable terminal checkpoint after queued board writes flush. It requires the observed session ID and a revision at least as recent as the callback. The durable result supplies the actual ranking and configuration. Replay, discard and takeover have guards around unfinished archival.

The browser commits the ledger within one strict-durability IndexedDB read-write transaction. Two tabs serialize at the object store. Android serializes the ledger read and update and uses the existing temporary file, fsync and atomic rename. Rewards reach the UI after the archive acknowledgement. A lost acknowledgement can be retried because the receipt and rewards share the ledger payload.

The eleven synthetic fault points exercise unpublished mutations through storage acknowledgement. Real browser trials cover concurrent tabs, reload and a fault injected into an IndexedDB write. They verify transaction abort and one successful retry. Real emulator trials use a blocked temporary path and force-stop after a durable board checkpoint and again after ledger commit. Process termination and device power loss are distinct durability conditions.

[Idempotency results](match-idempotency-results.json) · [Platform qualification](11_WEB_ANDROID_QUALIFICATION.md)
