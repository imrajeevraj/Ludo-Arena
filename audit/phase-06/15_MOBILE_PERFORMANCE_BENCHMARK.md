# Mobile performance

| Measurement on Android 16 emulator | Result |
|---|---:|
| Cold launch, Android TotalTime | 2601 ms |
| Explicit warm launch, Android TotalTime | 1207 ms |
| Foreground task WaitTime | 112 ms |
| Continue click to board observation | 36.2 ms |
| Native checkpoint write median / p95 | 100.1 / 127.1 ms |
| Native checkpoint read median / p95 | 97.7 / 116.8 ms |
| Frame interval p50 / p95 / p99 | 33.3 / 83.3 / 316.7 ms |
| Sampled intervals over 34 ms | 12.16% of 74 |
| Process PSS | 115.47 MiB |

The AVD used software graphics. The p95 target is 20 ms and the slow-frame target is 2%. The interval count is a proxy for missed frames. Android gfxinfo measures a different window and uses its own jank classification. Individual samples are in mobile-performance-benchmark.json and its source report. Native bridge timings cover a 971-byte checkpoint across 20 writes. The read sample measures bridge read-back. The measured cold and warm launches exceeded their 2,500 ms and 1,000 ms targets. A separate clean-install airplane-mode launch took 4,399 ms, and a screen-recorded cold launch on the installed app took 2,296 ms. Physical thermal behavior remains unmeasured.

The native storage initializer reported 472.6, 474.1 and 442.5 ms across three WebView reloads with a saved match (median 472.6 ms). These measurements cover preload and migration checks inside the running Android process. [Native hydration measurements](evidence/performance/native-hydration.json).

On a fixed four-player board, 100 decisions per difficulty took 0.1 ms (Easy), 2.7 ms (Medium) and 0.6 ms (Hard) at p95 in the Android WebView. The timer covers synchronous AI computation. [Decision samples](evidence/performance/ai-decisions.json).
