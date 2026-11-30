# 08 — Native Hardware Back Button & Gesture Navigation (`P06.5`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Implementation:** `AndroidBackNavigationService` (`src/app/core/platform/navigation/android-back-navigation.service.ts`), `AndroidManifest.xml`, `App`
- **Verification:** `android-back-navigation.spec.ts`, Android Emulator Workflows 20 & 21 (`adb shell input keyevent KEYCODE_BACK`)

---

## 1. Deterministic Back-Stack Policy

| Active Surface / State | Executed Action | Outcome Code |
|---|---|---|
| Rules or Settings dialog open | Dismisses top modal (`closeModal()`) | `CLOSED_DIALOG` |
| Confirmation dialog open (`Replace Save`, `Discard`, `Restart`, `Save & Exit`) | Cancels confirmation without mutating session | `CANCELLED_CONFIRMATION` |
| Active match (`game`, mid-roll or mid-hop animation) | Queues request until turn settles, then opens Save & Exit confirmation (`0` torn transactions) | `QUEUED_DURING_ANIMATION` |
| Active match (`game`, idle turn) | Opens explicit **Save & Exit to Home?** confirmation dialog (never silently discards match) | `OPENED_SAVE_EXIT_CONFIRM` |
| Winner celebration / `GAME_OVER` | Preserves completed match summary for replay and returns to Home | `RETURNED_HOME_FROM_WINNER` |
| Match Setup (`setup`) | Non-destructively returns to Home (preserving any existing saved match) | `RETURNED_HOME_FROM_SETUP` |
| Home screen (`home`) | Invokes native `App.exitApp()` | `EXITED_APP` |

Two 420 ms swipes from the left display edge used Android gesture navigation on the emulator. The first opened the Save & Exit confirmation. The second dismissed it and returned to the board. Predictive transition frames and physical touch ergonomics remain unmeasured. [Device gesture result](evidence/emulator/edge-back.json).
