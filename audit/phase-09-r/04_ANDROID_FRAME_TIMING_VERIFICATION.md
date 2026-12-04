# Android frame timing verification

**FAIL** against the ≤20 ms default-motion p95 gate. All 24 baseline functional fixtures reported PASS.
Phase 09 reported 33.4–50.1 ms for its comparable acceptance window. The Phase 09-R run uses the current WebView and separate untraced acceptance and trace samples.

| Seats | Motion fixture preset | Dice p95 ms | Forward p95 ms |
| --- | --- | --- | --- |
| 4 | relaxed | 83.4 | 66.7 |
| 6 | fast | 66.7 | 250.0 |
| 6 | normal | 66.6 | 166.6 |
| 6 | relaxed | 83.4 | 83.3 |
| 6 | cinematic | 66.7 | 83.4 |
| 8 | relaxed | 83.4 | 116.8 |

The raw records retain p50, p95, p99, maximum, estimated dropped-frame ratio, scheduler durations, reverse and simultaneous captures, exact Home and ranking results. Peak default motion-stage p95 reached 533.4 ms.

The rebuilt Commercial diagnostic recorded 83.4 ms idle p95. The functional fixtures reported **PASS**. Default six-step movement p95 was 100.0 ms.

[android-performance-results](android-performance-results.json) [baseline-host-native-profile](evidence/performance/baseline-host-native-profile.json) [software-swiftshader-native-profile](evidence/performance/software-swiftshader-native-profile.json)
