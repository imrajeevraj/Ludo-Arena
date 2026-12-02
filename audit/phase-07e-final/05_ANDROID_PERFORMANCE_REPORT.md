# Android performance report

Phase 06 reported 83.3 ms p95 on a software-rendered emulator. This phase profiled an API 36 emulator using its NVIDIA host renderer. The primary sample was taken after both recording campaigns ended and verified that the screen had no Android error window. Maximum observed active-stage p95 was 83.4 ms. The 60 Hz frame gate is **FAIL**. The first table shows six-step movement in the default Relaxed preset. The second shows the maximum per-stage results, including shorter scenarios.

| Players | Dice frame p95 (ms) | Forward frame p95 (ms) | Dice scheduler p95 (ms) | Forward scheduler p95 (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 4 | 50.1 | 33.4 | 2.3 | 2.1 |
| 6 | 33.4 | 33.4 | 1.4 | 2.4 |
| 8 | 50 | 33.4 | 2.3 | 1.1 |

| Players | Stage | Frame p95 | Scheduler p95 | Estimated dropped |
| ---: | --- | ---: | ---: | ---: |
| 4 | dice | 50.1 ms | 3.4 ms | 28.75% |
| 4 | forward | 66.7 ms | 2.3 ms | 39.13% |
| 4 | reverse | 33.4 ms | 0.7 ms | 32.35% |
| 4 | simultaneousReverse | 33.4 ms | 0.7 ms | 28.36% |
| 4 | home | 66.7 ms | 0.7 ms | 55.32% |
| 4 | rank | 50.1 ms | 0.2 ms | 37.74% |
| 6 | dice | 49.9 ms | 2.4 ms | 35.48% |
| 6 | forward | 66.7 ms | 19.9 ms | 41.67% |
| 6 | reverse | 33.4 ms | 0.8 ms | 19.21% |
| 6 | simultaneousReverse | 33.4 ms | 0.5 ms | 19.21% |
| 6 | home | 66.6 ms | 0.4 ms | 38.3% |
| 6 | rank | 33.4 ms | 0.2 ms | 21.9% |
| 8 | dice | 66.7 ms | 2.4 ms | 42.86% |
| 8 | forward | 83.4 ms | 14.5 ms | 42.31% |
| 8 | reverse | 33.4 ms | 1 ms | 30.26% |
| 8 | simultaneousReverse | 33.4 ms | 1 ms | 27.15% |
| 8 | home | 66.8 ms | 0.9 ms | 41.67% |
| 8 | rank | 33.4 ms | 0.4 ms | 23.58% |

Career navigation and its first measured window recorded 33.3 ms frame p95. For the six-player Relaxed dice and movement scenario, the WebView recorded 986.38 ms in main-thread tasks during a 3,067.19 ms observation window. Its recorded layout and style work totaled 107.67 ms. The animation scheduler had no pending callbacks after the sampled sequences.

The highest measured scheduler p95 was 19.9 ms across 15 callbacks in a 6-player forward stage. The WebView observer records frame intervals and callback execution. Estimated missed slots are a frame-interval proxy. Render, host contention, and bridge waits can lengthen the interval between callbacks. These samples do not isolate an application bottleneck that would justify changing the production scheduler or renderer. [Native stage samples](performance-benchmark.json)
