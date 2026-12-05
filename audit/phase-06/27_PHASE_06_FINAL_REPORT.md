# Ludo Arena — Phase 06 Final Engineering Report

**CONDITIONAL.** Ludo Arena is installable and playable offline on the tested Android emulator. Internal Android testing can proceed. Physical qualification, frame pacing and production signing remain open.

- Implementation branch `feature/phase-06-native-android`
- Phase 05 baseline `48efc356c1dd2c325230bca47c23c28b415217d1`
- Verified implementation `18c140d649f033509e0304f4501bffda191526e8`

## Executive dashboard

| Metric | Phase 05 | Phase 06 |
|---|---:|---:|
| Estimated project completion | 91.95% | 95.20% |
| Known critical / active defects | 0 / 3 | 0 / 4 |
| Automated suites / passing tests / failures | 54 / 186 / 0 | 67 / 205 / 0 |
| Statements coverage | 94.87% | 94.86% |
| Branches coverage | 90.02% | 90.42% |
| Functions coverage | 94.78% | 94.79% |
| Lines coverage | 96.02% | 95.97% |
| Android host and native storage | Absent | Capacitor host and atomic checkpoint files |
| Debug APK / release APK / AAB | 0 / 0 / 0 | 1 / 1 / 1 |
| Physical devices / emulator images | 0 / 0 | 0 / 1 |
| Android workflow assertions | 0 | 30 of 30 |
| Initial web bundle / estimated transfer | 439.26 / 110.04 kB | 473.35 / 118.21 kB |

## Android build and artifacts

**Ludo Arena** by SMVM Software uses the provisional ID com.smvmsoftware.ludoarena and version 1.0.0-beta.1 (code 1). Capacitor 7.6.11 runs the Angular production assets at https://localhost. Minimum API 26, compile and target API 36, JDK 21, Gradle 8.13, Android Gradle Plugin 8.12.1. The release AAB needs an authorized upload signature.

| File | Bytes | Signing status | SHA-256 |
|---|---:|---|---|
| [LudoArena-1.0.0-beta.1-debug.apk](../../dist/android-artifacts/LudoArena-1.0.0-beta.1-debug.apk) | 4,394,496 | DEBUG_SIGNED | 47d4bea70b1bb12e11833f00d1a2e2f9461d3e596106edb3ec104ed04b3d5a99 |
| [LudoArena-1.0.0-beta.1-release-unsigned.apk](../../dist/android-artifacts/LudoArena-1.0.0-beta.1-release-unsigned.apk) | 3,357,760 | UNSIGNED_RELEASE_REQUIRES_PRODUCTION_KEYSTORE | 1a9bd0e234ba504c46985bc158eac097de69da7d8379b683db5eb583adb93e80 |
| [LudoArena-1.0.0-beta.1-release.aab](../../dist/android-artifacts/LudoArena-1.0.0-beta.1-release.aab) | 3,229,815 | UNSIGNED_AAB_REQUIRES_PLAY_UPLOAD_KEY | 5c00938791a8d17acb007a7d882ac0cb1a6d29a4741047b94955f532dc5b0614 |

## Device and performance dashboard

The sdk_gphone64_x86_64 Android 16 API 36.1 emulator ran Chrome/134.0.6998.135 at 60 Hz. Its profiles included 1080x2400 portrait, 2400x1080 landscape, 720x1600 compact and 2560x1600 tablet. The software-rendered run recorded 2601 ms cold start, 1207 ms warm start, 36.2 ms until the continued board appeared and 115.47 MiB PSS. Native bridge median/p95 was 100.1/127.1 ms for writes and 97.7/116.8 ms for reads.

Frame intervals p50/p95/p99 were 33.3/83.3/316.7 ms. 12.16% of intervals exceeded 34 ms. P06-PERF-01 remains open. The background application process used 1 CPU tick across 8.11 seconds. The captured logs contained 0 app crash and 0 ANR signatures. Cold and warm launches exceeded their 2,500 ms and 1,000 ms targets. A separate screen-recorded cold launch took 2,296 ms, and the clean-install airplane-mode launch took 4,399 ms. Physical battery drain and thermal behavior remain unmeasured.

The native storage initializer reported 472.6, 474.1 and 442.5 ms across three WebView reloads with a saved match (median 472.6 ms). These measurements cover preload and migration checks inside the running Android process. [Native hydration measurements](evidence/performance/native-hydration.json).

On a fixed four-player board, 100 decisions per difficulty took 0.1 ms (Easy), 2.7 ms (Medium) and 0.6 ms (Hard) at p95 in the Android WebView. The timer covers synchronous AI computation. [Decision samples](evidence/performance/ai-decisions.json).

## Verification and release decisions

The separate four-player match ran entirely in airplane mode with three human seats operated by the test harness and one Hard computer opponent. After Save & Exit and force-stop, it recovered the same session (revision 3 before termination, 4 after relaunch). Across 453 ordinary rolls, 359 moves and 10 captures, the completed game persisted the ranking 2, 4, 1, 3. A second force-stop and relaunch restored the winner screen. Replay created a new four-player session. [Four-player device result](evidence/emulator/four-player-offline.json).

The historical browser suite passed 27 workflows and all 20 viewport checks. The simulation runner completed 1.8 million dice rolls, 70,000 matches, 188,029 persistence round trips, 52,079 AI differential states and 50,000 animation paths. The emulator reached an offline winner, replayed, and retained save and preferences across a test upgrade. The scoped native interruption test observed the temporary file before triggering force-stop in three trials. Each read-back was intact. Five targeted process-death tests covered the waiting board, dice animation, token selection, token movement and capture. Two additional debugger-assisted terminations covered a live bot decision and Save & Exit. The recovered bot made one move, and each interrupted capture replay ended with one capture. Android edge-back swipes opened and dismissed the exit confirmation. Android instrumentation passed its checkpoint test. TalkBack bound on the emulator and exposed Home controls. Human speech and full physical workflows remain open.

| Release gate | Decision | Basis |
|---|---|---|
| Internal web development | GO | Browser and unit gates passed |
| Public web beta | CONDITIONAL | Existing Phase 05 beta scope and deferred security work |
| Internal Android testing | GO | Installable debug APK and emulator gameplay |
| Public APK distribution | NO-GO | Release signature and handset qualification outstanding |
| Google Play internal testing | NO-GO | Unsigned upload bundle |
| Google Play production | NO-GO | Signing, physical QA and publisher declarations outstanding |
| Production web | NO-GO | REC-028 and REC-031 remain open |
| Phase 07 development | CONDITIONAL | Handoff prepared, Android qualification open |

See [device qualification](19_ANDROID_DEVICE_MATRIX.md), [performance measurements](15_MOBILE_PERFORMANCE_BENCHMARK.md), [score allocation](26_UPDATED_COMPLETION_SCORECARD.md), [release requirements](24_GOOGLE_PLAY_READINESS.md) and the [Phase 07 handoff](28_PHASE_07_HANDOFF.md). Phase 07 implementation and store publication were outside this delivery.
