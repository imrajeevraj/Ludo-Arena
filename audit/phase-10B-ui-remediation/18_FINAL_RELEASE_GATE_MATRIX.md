# Release gates

Public production status remains **NO-GO**. The current artifacts are debug-signed QA builds. The Phase 10B column records the current candidate checks and their scope. The Phase 09-R verdicts are retained.

| Gate | Phase 09-R | Phase 10B | Scope and evidence |
| --- | --- | --- | --- |
| G01 Baseline reconciliation | PASS | Rechecked | [Recovered source, APKs and rubric](01_BASELINE_RECOVERY.md) |
| G02 Historical regression suite | PASS | Rechecked | [Application tests and current runtime workflows](13_REGRESSION_TEST_RESULTS.md) |
| G03 Coverage thresholds | PASS | Rechecked | [Final measured coverage](evidence/unit-final.txt) |
| G04 Production builds | PASS | Rechecked | [Both optimized Web/PWA payloads and debug APKs](17_BUILD_MANIFEST.json) |
| G05 Bundle budgets | PASS | Rechecked | [Personal](evidence/build-final-personal.txt) and [Commercial](evidence/build-final-commercial.txt) production build budgets |
| G06 Browser qualification | PASS | Rechecked | [Current browser workflows](evidence/browser-workflows/browser-workflow-report.json) |
| G07 PWA qualification | PASS | Rechecked | [Standalone, offline and update rechecks](13_REGRESSION_TEST_RESULTS.md) |
| G08 Gameplay integrity | PASS | Rechecked | [Canonical paths and engine matches](06_TOKEN_PATH_AND_MOTION_VERIFICATION.md), [offline runtime matches](12_STRESS_AND_SOAK_RESULTS.md) |
| G09 AI qualification | PASS | Partial recheck | [Existing AI tests in the current suite](evidence/unit-final.txt). The earlier standalone AI benchmark remains the historical qualification. |
| G10 Persistence integrity | PASS | Rechecked | [Offline saves and current APK upgrades](12_STRESS_AND_SOAK_RESULTS.md) |
| G11 Career integrity | PASS | Rechecked | [Career tests and upgrade preservation](12_STRESS_AND_SOAK_RESULTS.md) |
| G12 Android performance | FAIL | FAIL | [Measured frame delivery exceeds 20 ms p95](14_BEFORE_AFTER_BENCHMARKS.md). |
| G13 Extended soak testing | FAIL | FAIL retained | The Phase 09-R eight-hour run timed out. [Phase 10B campaigns](12_STRESS_AND_SOAK_RESULTS.md) use shorter runs. |
| G14 Physical-device qualification | BLOCKED | BLOCKED | [Physical devices were unavailable](16_VERIFICATION_GAP_REGISTER.md). |
| G15 Human TalkBack qualification | BLOCKED | BLOCKED | [Human TalkBack testing remains open](11_ACCESSIBILITY_AND_THEME_AUDIT.md). |
| G16 Hardware feedback | BLOCKED | BLOCKED | [Software cues recorded without hardware measurement](09_AUDIO_VISUAL_SYNC_EVIDENCE.md). |
| G17 Edition isolation | PASS | Rechecked | [Distinct package IDs and fair-only Commercial payload](17_BUILD_MANIFEST.json) |
| G18 Security and privacy | PASS | Partial recheck | [CSP, Trusted Types and offline updates rechecked](13_REGRESSION_TEST_RESULTS.md). The earlier security and privacy audit remains the historical qualification. |
| G19 Production signing | BLOCKED | BLOCKED | [The APKs use a debug signature](17_BUILD_MANIFEST.json). |
| G20 Release artifact integrity | PASS | Rechecked | [APK signatures, alignment, SHA-256 and same Web/PWA payload](17_BUILD_MANIFEST.json) |
| G21 Remote release readiness | BLOCKED | BLOCKED retained | Remote production release controls remain open in the Phase 09-R decision. |

[Full Phase 09-R gate matrix](../phase-09-r/28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md) / [Phase 10B verification gaps](16_VERIFICATION_GAP_REGISTER.md)
