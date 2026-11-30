# Checkpoint durability

App.rollDice generates one authoritative result. GameSessionFacade records it before the animation and Android waits for the native write queue. The application can settle that same result in memory when storage fails. The storage warning communicates the loss of restart protection.

The Angular test native-checkpoint-durability.spec.ts pauses the animation clock, checks the stored pending roll, rebuilds the application against that disk image and verifies the exact die and legal actions. DurableCheckpointStoreTest checks atomic replacement and reads with a truncated temporary file present.

Emulator workflow 15 seeds a known pending checkpoint, force-stops the process and verifies restoration. The seeded run covers recovery after a completed write. It cannot measure the instant of a kernel write or establish power-loss guarantees.

A separate on-device stress probe observed an app-private temporary file during a 512 KiB bridge write, requested force-stop and read back the resulting file after relaunch. All three trials contained a complete value. The observation and termination are separate OS operations, so the precise syscall at death is unknown. See evidence/storage/process-interruption.json.
