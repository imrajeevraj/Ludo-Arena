# Android rendering and frame delivery

The die uses transforms for the result-independent preview. Temporary face labels no longer update as the cube spins. The brightness filter applies to individual faces on hover-capable input. Initial Web bundles defer the 3D die renderer with the game view after the shell's pip lookup moved into the shared model. The Personal preflight was 500.54 kB before deferral and 495.49 kB after deferral. The final builds measured 495.82 kB Personal and 494.07 kB Commercial. The original 500 kB budget remains in effect.

The input and frame evidence use distinct metrics. WebView frame samples do not establish presented-frame timing on a handset. FrameTimeline counts include separate app and compositor records from the device capture.

Every capture contains late presentation and app deadline misses. RenderThread has the largest traced CPU total in all 12 captures. The six-step JavaScript scheduler measures 2.5–4.0 ms at p95 while the WebView cadence measures about 50 ms. The 20 ms frame goal remains open. These captures offer no individual cost breakdown for SVG, Angular, garbage collection or audio decode. [Raw trace analysis](evidence/perfetto/analysis.json)

| Edition | Run | Forward frames | Frame distribution ms | Scheduler work p95 ms | Evidence |
| --- | --- | --- | --- | --- | --- |
| commercial | Baseline | 121 | 33.3 / 50.0 / 50.1 / 116.6 / 133.3 | 2.8 | [Receipt](evidence/perfetto/performance/phase10c-baseline-commercial-native-profile.json) |
| personal | Baseline | 144 | 33.3 / 33.4 / 50.0 / 100.1 / 150.0 | 3.4 | [Receipt](evidence/perfetto/performance/phase10c-baseline-personal-native-profile.json) |
| commercial | Candidate | 122 | 33.3 / 50.0 / 50.1 / 116.7 / 150.0 | 2.5 | [Receipt](evidence/perfetto/performance/phase10c-candidate-commercial-native-profile.json) |
| personal | Candidate | 131 | 33.3 / 50.0 / 50.0 / 116.7 / 150.1 | 4 | [Receipt](evidence/perfetto/performance/phase10c-candidate-personal-native-profile.json) |

| Capture | Late records | App deadline missed records | Loss markers |
| --- | --- | --- | --- |
| phase10c-baseline-commercial-1.perfetto-trace | 204 | 158 | 0 |
| phase10c-baseline-commercial-2.perfetto-trace | 203 | 159 | 0 |
| phase10c-baseline-commercial-3.perfetto-trace | 252 | 118 | 0 |
| phase10c-baseline-personal-1.perfetto-trace | 258 | 112 | 0 |
| phase10c-baseline-personal-2.perfetto-trace | 238 | 119 | 0 |
| phase10c-baseline-personal-3.perfetto-trace | 252 | 117 | 0 |
| phase10c-candidate-commercial-1.perfetto-trace | 208 | 133 | 0 |
| phase10c-candidate-commercial-2.perfetto-trace | 232 | 133 | 0 |
| phase10c-candidate-commercial-3.perfetto-trace | 236 | 135 | 0 |
| phase10c-candidate-personal-1.perfetto-trace | 191 | 166 | 0 |
| phase10c-candidate-personal-2.perfetto-trace | 237 | 119 | 0 |
| phase10c-candidate-personal-3.perfetto-trace | 253 | 130 | 0 |

[Phase 10B app and compositor captures](../phase-10B-ui-remediation/14_BEFORE_AFTER_BENCHMARKS.md) / [Current benchmarks](11_BEFORE_AFTER_BENCHMARKS.md)
