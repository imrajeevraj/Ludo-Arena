# Android verification

The exact Debug APKs were exercised on the dedicated API 36 emulator with airplane mode enabled. The terminal workflow uses matches configured through the UI and deliberately seeded late-game checkpoints. Native durability, animation and orientation evidence is scoped to the observed operations.

- **personal.** passed. Completed emulator workflows at these player counts 4, 6, 8. [Runtime evidence](evidence/android/personal-expanded-runtime.json)
- **commercial.** passed. Completed emulator workflows at these player counts 4, 6, 8. [Runtime evidence](evidence/android/commercial-expanded-runtime.json)

The release APKs and AABs remain unsigned. Package identities, asset hashes and signature checks are recorded for 6 artifacts. [Artifact evidence](android-artifacts.json)
