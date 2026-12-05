# Phase 10C final engineering report

**Public production NO-GO.** Phase 10C records **77.60%** passing weight and **84.00%** verification coverage. The score changed by **+0.00 percentage points**. Failed weight is **6.40%**, and unverified weight is **16.00%**. The gap to the 98% target is **20.40 percentage points**. The equipment-constrained ceiling is 96.00%.

| Platform | 10B | 10C | Change pp | Coverage | Failed | Unverified |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop Web | 93 | 93 | 0 | 93 | 0 | 7 |
| Mobile Web | 93 | 93 | 0 | 93 | 0 | 7 |
| PWA | 83 | 86 | 3 | 86 | 0 | 14 |
| Android Personal | 62 | 59 | -3 | 75 | 16 | 25 |
| Android Commercial | 57 | 57 | 0 | 73 | 16 | 27 |
| Overall | 77.60 | 77.60 | 0.00 | 84.00 | 6.40 | 16.00 |

The native die now moves before the checkpoint is confirmed. Result presentation and legal moves remain guarded by the durable write. The accessible die label retains the settled face during rotation. The setup regression sweep runs all 21 configurations in separate mode-scoped tests.

| Run | Verdict | Total | Passed | Failed | Skipped | Seconds | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | FAIL | 307 | 306 | 1 | 0 | 130.6 | [Receipt](evidence/baseline/application-receipt.json) |
| candidate | PASS | 310 | 310 | 0 | 0 | 16.4 | [Receipt](evidence/candidate/application-receipt.json) |

| Edition | Run | Handler to feedback p95 ms | Handler to spin p95 ms | Input event to spin p95 ms | Spins before write acknowledgment |
| --- | --- | --- | --- | --- | --- |
| commercial | baseline | 117.4 | 665.1 | 1067.5 | 0/100 |
| personal | baseline | 151.1 | 772.5 | 1139.5 | 0/100 |
| commercial | candidate | 188.8 | 188.8 | 706.1 | 100/100 |
| personal | candidate | 124.5 | 124.5 | 670.2 | 100/100 |

The Android frame-time and longer soak gates remain open. Physical handset, speaker synchronization, vibration and TalkBack qualification still need independent evidence. The available release artifacts are local testing builds.

[Benchmarks](11_BEFORE_AFTER_BENCHMARKS.md) / [Stress and recovery](10_STRESS_AND_RECOVERY_RESULTS.md) / [Weighted scorecard](12_WEIGHTED_SCORECARD.md) / [Artifacts](13_ARTIFACT_MANIFEST.md) / [Release gates](14_FINAL_RELEASE_GATE_MATRIX.md)
