# Native storage

Angular preloads the two logical domains into a synchronous memory mirror during application initialization. Writes enter a serialized bridge queue. A queued write returns durable=false. Read-back from that key remains pending until its latest operation settles. Save & Exit shows a pending label and refreshes the summary after that queue settles.

DurableCheckpointStore syncs a temporary file in the application directory and atomically replaces its sibling checkpoint. The Java bridge reads legacy SharedPreferences only when the file is absent. Deletion clears the old preference before removing the authoritative file. This ordering protects against resurrection if Android kills the process between those two operations.

An asynchronous rejection informs ResilientStorageAdapter. It retains memory authority and removal tombstones for the current process. Persistence after a storage failure depends on recovery of the backend. The files contain plaintext locally. Android OS backup eligibility is documented in report 14.

See native-storage-verification.json and the JVM tests under android/app/src/test/java/com/smvmsoftware/ludoarena.

Replacing or clearing a native save retires its session ID in the current process. Older revisions, divergent writes at the same revision and callbacks carrying a retired ID return STALE_WRITE. The resilient adapter propagates conflicts before changing the memory fallback.
