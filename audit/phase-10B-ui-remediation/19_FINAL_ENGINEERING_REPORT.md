# Phase 10B engineering report

**Public production NO-GO.** The score is **77.60%** on **84.00%** verification coverage. The score increased by **6.00 percentage points**. Of this increase, 0.60 points passed after a failure was reproduced on the retained build, 0.00 points came from requalification of historical failures, and 5.40 points came from newly verified behavior. The failed weight is 6.40% and unverified weight is 16.00%. The 98% goal remains open. The most optimistic ceiling with the available measurement equipment is 96.00%.

| Platform | 10A | 10B | Change pp | Coverage | Remaining gap | Failed | Unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Desktop Web | 93 | 93 | +0 | 93 | 7 | 0 | 7 |
| Mobile Web | 93 | 93 | +0 | 93 | 7 | 0 | 7 |
| PWA | 70 | 83 | +13 | 86 | 17 | 3 | 14 |
| Android Personal | 52 | 62 | +10 | 75 | 38 | 13 | 25 |
| Android Commercial | 50 | 57 | +7 | 73 | 43 | 16 | 27 |
| Overall | 71.60 | 77.60 | +6.00 | 84.00 | 22.40 | 6.40 | 16.00 |

The first visible dice press can occur while the native checkpoint is outstanding. The spin and authoritative face continue through the durable commit guard. The tumble cue uses one reproducible sweep. Forward motion retains the engine path including Home entry.

307 application tests passed in the final suite. The independent simulation ran 700 completed engine matches. Standalone path receipts cover 168 successful track and Home fixtures. Native checks covered all seven player counts in both orientations on the API 36 test emulator. Manual focus and contrast coverage is incomplete. Speaker synchronization, hardware vibration and TalkBack remain unverified. [Final application test receipt](evidence/unit-final.txt)

| Platform | Run | Samples | First visual feedback p95 ms | First spin p95 ms | Receipt |
| --- | --- | --- | --- | --- | --- |
| Android Personal | baseline | 6 | 99.9 | 140.3 | native-input-personal-baseline.json |
| Android Personal | final | 6 | 27.8 | 189.8 | native-input-personal-final.json |
| Android Commercial | baseline | 6 | 98.4 | 144.8 | native-input-commercial-baseline.json |
| Android Commercial | final | 6 | 87.2 | 205.4 | native-input-commercial-final.json |
| PWA Personal | baseline | 12 | 73.4 | Unverified | pwa-baseline-personal.json |
| PWA Personal | final | 12 | 50.6 | Unverified | pwa-final-personal.json |
| PWA Personal | standalone | 12 | 66.0 | Unverified | pwa-standalone-personal.json |
| PWA Personal | gain | 12 | 61.3 | Unverified | pwa-gain-personal.json |
| PWA Personal | Pooled candidate | 36 | 61.3 | Unverified | All current trusted-input runs |
| PWA Commercial | baseline | 12 | 72.4 | Unverified | pwa-baseline-commercial.json |
| PWA Commercial | final | 12 | 51.4 | Unverified | pwa-final-commercial.json |
| PWA Commercial | standalone | 12 | 63.4 | Unverified | pwa-standalone-commercial.json |
| PWA Commercial | gain | 12 | 57.3 | Unverified | pwa-gain-commercial.json |
| PWA Commercial | Pooled candidate | 36 | 57.3 | Unverified | All current trusted-input runs |

| Environment | Samples | Internal p95 ms | Missing | Duplicate | Peak | Full-scale samples |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop Web | 50 | 0.4 | 0 | 0 | 0.642 | 0 |
| Mobile Web | 50 | 0.3 | 0 | 0 | 0.661 | 0 |

Runtime source commit `b15c7b547a49d8c9b6870643f38b1343ab53aa97`.

| Edition | Bytes | SHA-256 | Path |
| --- | --- | --- | --- |
| personal | 4528503 | 0e3ffc285e7515ab48f0ba01541b2770fe8a94f3869be2091cf9a27a645806d2 | dist/phase-10B/android/Ludo-Arena-Personal-Refined.apk |
| commercial | 4528007 | 92e82e0c12f2c9523d9664c92f1b3c4aac9ec586e6e68c9c9caed657b2d23da0 | dist/phase-10B/android/Ludo-Arena-Commercial-Refined.apk |

[Android frame percentiles and compositor timings](14_BEFORE_AFTER_BENCHMARKS.md) / [Evidence ledger](15_WEIGHTED_SCORECARD.md) / [Stress and upgrades](12_STRESS_AND_SOAK_RESULTS.md) / [Release gates](18_FINAL_RELEASE_GATE_MATRIX.md)
