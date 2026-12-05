# Android performance investigation

Phase 07E-F recorded 83.4 ms worst stage p95 on its profile. The current host-GPU sample recorded 116.7 ms worst stage p95 and 8 ms worst scheduler p95. Device activity and application edition differed across samples. These observations do not isolate an application-wide performance delta.

| Default Relaxed board | Dice p95 (ms) | Six-step forward p95 (ms) |
| --- | ---: | ---: |
| 4 players | 50 | 116.7 |
| 6 players | 66.7 | 66.7 |
| 8 players | 50.1 | 66.7 |

SwiftShader’s six-player Relaxed sample recorded 200 ms dice p95 and 566.6 ms forward p95. The software emulator showed Android startup dialogs before the test. Profiling checked that dialogs were absent during sampled gameplay. The separate data includes Reduced Motion and software feedback dispatch. [Phase 08 performance](performance-benchmark.json) · [Prior benchmark](../phase-07e-final/performance-benchmark.json)
