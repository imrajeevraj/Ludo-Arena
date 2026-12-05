# Web rendering performance

Active intervals come from real requestAnimationFrame timestamps in the instrumented browser during video capture. Optimized builds independently showed 54 → 21 pip nodes per die. The browser measurements include instrumentation and concurrent host workloads. Host GPU utilization, high-refresh device presentation and long-session heap retention were not established by this test.

| Run | Intervals | P50 / P95 / P99 ms | Intervals >50 ms |
| --- | --- | --- | --- |
| desktop-before | 1951 | 16.7 / 16.7 / 16.8 | 0 |
| desktop-final | 1951 | 16.7 / 16.8 / 16.8 | 0 |
| mobile-touch-before | 1949 | 16.7 / 16.7 / 16.8 | 0 |
| mobile-touch-final | 1948 | 16.7 / 16.7 / 16.8 | 0 |

[Desktop samples](evidence/desktop-final/timeline.json) · [Mobile samples](evidence/mobile-touch-final/timeline.json)

## Optimized browser diagnostics

The production build was profiled through Chromium DevTools while offline. The test recorded JavaScript, layout and style work, heap delta, DOM nodes and listeners. Heap deltas are snapshots around actions. They do not represent retained growth after garbage collection. Static board node identity was observed while tokens moved.

| Build | Profiled actions | Total script ms | Total layout ms | Total style ms | Long tasks | Observed hop runs retaining the board |
| --- | --- | --- | --- | --- | --- | --- |
| before | 13 | 1453.6 | 80.6 | 515.2 | 3 | 11/11 |
| personal | 13 | 1439.9 | 76.0 | 551.2 | 7 | 11/11 |
| commercial | 13 | 1882.2 | 77.8 | 538.2 | 3 | 11/11 |

[Before CDP metrics](evidence/production-trace-before.json) · [Personal CDP metrics](evidence/production-trace-personal.json) · [Commercial CDP metrics](evidence/production-trace-commercial.json)
