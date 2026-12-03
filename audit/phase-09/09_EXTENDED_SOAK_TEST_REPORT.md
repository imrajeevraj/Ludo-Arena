# Extended elapsed-time soak tests

The requirements are eight hours each for Web gameplay, offline PWA, Android continuity and AI, and four hours for mixed lifecycle. Only actual elapsed runtime contributes to these gates. The simulation reports account for seeded workloads independently.

| Workload | Build | Actual elapsed minutes | Target minutes | Status |
| --- | --- | ---: | ---: | --- |
| ai | Earlier build | 28.12 | 480 | NOT VERIFIED |
| ai | Optimized candidate | 37.86 | 480 | NOT VERIFIED |
| lifecycle | Optimized candidate | 36.98 | 240 | NOT VERIFIED |
| offline | Optimized candidate | 33.07 | 480 | FAIL |
| online | Optimized candidate | 36.97 | 480 | NOT VERIFIED |
| lifecycle | Earlier build | 37.02 | 240 | NOT VERIFIED |
| lifecycle | Earlier build | 1.45 | 240 | FAIL |
| offline | Earlier build | 36.98 | 480 | NOT VERIFIED |
| offline | Earlier build | 1.35 | 480 | FAIL |
| online | Earlier build | 43.06 | 480 | NOT VERIFIED |

[Soak evidence with log paths and retry results](soak-test-results.json)
