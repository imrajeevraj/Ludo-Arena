# Matched benchmarks

The native pairs use the same host GPU, 60 Hz API 36 AVD, exact debug APK and default Relaxed speed. First visible feedback samples a changed die lift transform after trusted input. The first-spin column observes a changed cube rotation and includes the durable write on native. PWA cohorts use the same isolated Chrome install with offline mode. Stage metrics are WebView frame intervals rather than hardware scanout. Application scheduler work is listed alongside frame cadence.

Both initial candidate six-step frame p95 measurements were about 50 ms, compared with 33.3 ms on the retained APKs. The independently repeated results below keep the original cohort visible. A repeated threshold miss keeps that scored frame criterion failed. The Phase 10 scorecard applies a 50 ms response limit to scored input. Phase 10B also tracks a 75 ms target for response, spin and manual move onset.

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

| Edition | Run | Seats | Fixture | Stage | Samples | p50 ms | p95 ms | p99 ms | Scheduler p95 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| personal | baseline | 6 | idle-board | window | 52 | 16.7 | 33.4 | 33.4 | Unverified |
| personal | baseline | 6 | six-step | dice | 75 | 16.7 | 16.8 | 33.4 | 1.6 |
| personal | baseline | 6 | six-step | forward | 79 | 16.7 | 33.3 | 50.0 | 0.7 |
| personal | baseline | 6 | six-step | window | 171 | 16.7 | 33.3 | 50.0 | 1.0 |
| personal | baseline | 6 | reverse | dice | 78 | 16.7 | 16.8 | 33.3 | 0.7 |
| personal | baseline | 6 | reverse | forward | 23 | 16.7 | 16.7 | 16.7 | 2.0 |
| personal | baseline | 6 | reverse | reverse | 147 | 16.7 | 16.8 | 33.3 | 0.2 |
| personal | baseline | 6 | reverse | window | 253 | 16.7 | 16.8 | 33.3 | 0.3 |
| personal | baseline | 6 | reverse | dice | 70 | 16.7 | 16.8 | 33.3 | 0.6 |
| personal | baseline | 6 | reverse | forward | 22 | 16.7 | 33.3 | 33.4 | 1.0 |
| personal | baseline | 6 | reverse | reverse | 148 | 16.7 | 16.8 | 33.4 | 0.3 |
| personal | baseline | 6 | reverse | simultaneousReverse | 148 | 16.7 | 16.8 | 33.4 | 0.3 |
| personal | baseline | 6 | reverse | window | 243 | 16.7 | 16.8 | 33.4 | 0.5 |
| personal | baseline | 6 | home | dice | 79 | 16.7 | 16.8 | 33.3 | 0.4 |
| personal | baseline | 6 | home | forward | 21 | 16.7 | 33.3 | 33.4 | 3.0 |
| personal | baseline | 6 | home | home | 42 | 16.7 | 33.3 | 33.4 | 0.2 |
| personal | baseline | 6 | home | window | 137 | 16.7 | 33.2 | 33.4 | 0.5 |
| personal | baseline | 6 | rank | dice | 78 | 16.7 | 16.8 | 33.4 | 0.5 |
| personal | baseline | 6 | rank | forward | 20 | 16.7 | 33.3 | 33.4 | 1.1 |
| personal | baseline | 6 | rank | home | 36 | 16.7 | 50.0 | 83.4 | 1.1 |
| personal | baseline | 6 | rank | rank | 96 | 16.7 | 33.2 | 83.4 | 0.2 |
| personal | baseline | 6 | rank | window | 199 | 16.7 | 33.2 | 50.0 | 0.5 |
| personal | baseline | - | career | window | 62 | 16.7 | 16.7 | 16.8 | Unverified |
| personal | final | 6 | idle-board | window | 44 | 16.7 | 50.0 | 50.0 | Unverified |
| personal | final | 6 | six-step | dice | 55 | 16.7 | 50.0 | 50.1 | 0.5 |
| personal | final | 6 | six-step | forward | 59 | 16.7 | 50.0 | 66.7 | 2.5 |
| personal | final | 6 | six-step | window | 126 | 16.7 | 50.0 | 50.1 | 0.8 |
| personal | final | 6 | reverse | dice | 61 | 16.7 | 33.4 | 33.5 | 1.1 |
| personal | final | 6 | reverse | forward | 12 | 33.3 | 66.7 | 66.7 | 3.1 |
| personal | final | 6 | reverse | reverse | 108 | 16.7 | 33.4 | 33.4 | 0.3 |
| personal | final | 6 | reverse | window | 186 | 16.7 | 33.4 | 50.0 | 1.1 |
| personal | final | 6 | reverse | dice | 47 | 33.2 | 50.0 | 50.0 | 1.3 |
| personal | final | 6 | reverse | forward | 14 | 16.8 | 50.0 | 50.0 | 1.4 |
| personal | final | 6 | reverse | reverse | 108 | 16.7 | 33.4 | 33.4 | 0.3 |
| personal | final | 6 | reverse | simultaneousReverse | 108 | 16.7 | 33.4 | 33.4 | 0.3 |
| personal | final | 6 | reverse | window | 173 | 16.7 | 33.4 | 50.0 | 1.0 |
| personal | final | 6 | home | dice | 63 | 16.7 | 33.4 | 49.9 | 1.4 |
| personal | final | 6 | home | forward | 15 | 33.3 | 66.7 | 66.7 | 2.5 |
| personal | final | 6 | home | home | 30 | 16.7 | 33.4 | 66.7 | 0.4 |
| personal | final | 6 | home | window | 109 | 16.7 | 33.4 | 49.9 | 1.4 |
| personal | final | 6 | rank | dice | 61 | 16.7 | 33.4 | 50.1 | 0.7 |
| personal | final | 6 | rank | forward | 14 | 33.3 | 50.0 | 50.0 | 2.0 |
| personal | final | 6 | rank | home | 24 | 33.3 | 50.1 | 100.1 | 0.2 |
| personal | final | 6 | rank | rank | 66 | 16.8 | 49.9 | 100.1 | 0.2 |
| personal | final | 6 | rank | window | 142 | 16.8 | 33.4 | 50.1 | 0.7 |
| personal | final | - | career | window | 56 | 16.7 | 16.8 | 83.3 | Unverified |
| commercial | baseline | 6 | idle-board | window | 66 | 16.7 | 16.8 | 33.4 | Unverified |
| commercial | baseline | 6 | six-step | dice | 73 | 16.7 | 16.8 | 33.3 | 1.4 |
| commercial | baseline | 6 | six-step | forward | 81 | 16.7 | 33.3 | 33.4 | 0.8 |
| commercial | baseline | 6 | six-step | window | 164 | 16.7 | 33.3 | 33.4 | 0.9 |
| commercial | baseline | 6 | reverse | dice | 77 | 16.7 | 33.3 | 33.4 | 0.5 |
| commercial | baseline | 6 | reverse | forward | 21 | 16.7 | 33.3 | 33.4 | 1.0 |
| commercial | baseline | 6 | reverse | reverse | 133 | 16.7 | 33.4 | 33.4 | 0.8 |
| commercial | baseline | 6 | reverse | window | 239 | 16.7 | 33.3 | 33.4 | 0.7 |
| commercial | baseline | 6 | reverse | dice | 70 | 16.7 | 33.4 | 33.4 | 0.3 |
| commercial | baseline | 6 | reverse | forward | 21 | 16.7 | 33.3 | 33.4 | 0.7 |
| commercial | baseline | 6 | reverse | reverse | 139 | 16.7 | 33.3 | 33.4 | 0.3 |
| commercial | baseline | 6 | reverse | simultaneousReverse | 139 | 16.7 | 33.3 | 33.4 | 0.3 |
| commercial | baseline | 6 | reverse | window | 233 | 16.7 | 33.3 | 33.4 | 0.3 |
| commercial | baseline | 6 | home | dice | 65 | 16.7 | 33.4 | 50.0 | 1.1 |
| commercial | baseline | 6 | home | forward | 19 | 16.7 | 66.7 | 66.7 | 2.3 |
| commercial | baseline | 6 | home | home | 41 | 16.7 | 33.3 | 66.7 | 0.2 |
| commercial | baseline | 6 | home | window | 125 | 16.7 | 33.3 | 50.0 | 1.0 |
| commercial | baseline | 6 | rank | dice | 72 | 16.7 | 33.3 | 33.4 | 1.9 |
| commercial | baseline | 6 | rank | forward | 19 | 16.7 | 50.0 | 50.0 | 2.2 |
| commercial | baseline | 6 | rank | home | 35 | 16.7 | 50.0 | 133.4 | 0.2 |
| commercial | baseline | 6 | rank | rank | 91 | 16.7 | 33.3 | 133.4 | 0.2 |
| commercial | baseline | 6 | rank | window | 186 | 16.7 | 33.3 | 50.0 | 0.9 |
| commercial | baseline | - | career | window | 55 | 16.7 | 16.8 | 83.3 | Unverified |
| commercial | final | 6 | idle-board | window | 47 | 16.7 | 33.4 | 50.1 | Unverified |
| commercial | final | 6 | six-step | dice | 40 | 33.3 | 50.0 | 50.1 | 0.9 |
| commercial | final | 6 | six-step | forward | 40 | 33.3 | 50.1 | 100.0 | 0.8 |
| commercial | final | 6 | six-step | window | 88 | 33.3 | 50.1 | 100.0 | 0.8 |
| commercial | final | 6 | reverse | dice | 40 | 33.3 | 50.1 | 66.7 | 1.3 |
| commercial | final | 6 | reverse | forward | 11 | 33.4 | 50.1 | 50.1 | 1.3 |
| commercial | final | 6 | reverse | reverse | 71 | 33.3 | 50.1 | 66.7 | 1.3 |
| commercial | final | 6 | reverse | window | 125 | 33.3 | 50.1 | 66.7 | 1.3 |
| commercial | final | 6 | reverse | dice | 42 | 33.3 | 50.1 | 66.7 | 1.0 |
| commercial | final | 6 | reverse | forward | 11 | 33.3 | 66.7 | 66.7 | 1.6 |
| commercial | final | 6 | reverse | reverse | 74 | 33.3 | 50.0 | 66.6 | 0.5 |
| commercial | final | 6 | reverse | simultaneousReverse | 74 | 33.3 | 50.0 | 66.6 | 0.5 |
| commercial | final | 6 | reverse | window | 135 | 33.3 | 50.1 | 66.7 | 0.9 |
| commercial | final | 6 | home | dice | 43 | 33.3 | 50.0 | 66.7 | 0.5 |
| commercial | final | 6 | home | forward | 11 | 33.4 | 66.6 | 66.6 | 0.9 |
| commercial | final | 6 | home | home | 22 | 33.3 | 50.1 | 66.6 | 0.2 |
| commercial | final | 6 | home | window | 75 | 33.4 | 50.1 | 66.7 | 0.8 |
| commercial | final | 6 | rank | dice | 40 | 33.3 | 50.1 | 50.1 | 0.3 |
| commercial | final | 6 | rank | forward | 11 | 33.3 | 66.6 | 66.6 | 3.0 |
| commercial | final | 6 | rank | home | 18 | 33.4 | 133.3 | 133.3 | 1.3 |
| commercial | final | 6 | rank | rank | 46 | 33.4 | 50.1 | 133.3 | 0.2 |
| commercial | final | 6 | rank | window | 99 | 33.3 | 50.1 | 133.3 | 0.5 |
| commercial | final | - | career | window | 58 | 16.7 | 16.8 | 50.0 | Unverified |

## Quiet repeat

| Edition | Run | Frames | P50 ms | P95 ms | P99 ms | Intervals >50 ms | Scheduler p95 ms | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| personal | baseline | 49 | 83.3 | 200.1 | 266.6 | 45 | 2.8 | native-quiet-repeat/performance/personal-baseline-native-profile.json |
| personal | final | 39 | 66.7 | 400.0 | 733.3 | 36 | 3.9 | native-quiet-repeat/performance/personal-final-native-profile.json |
| commercial | baseline | 60 | 66.6 | 133.3 | 216.7 | 43 | 2.5 | native-quiet-repeat/performance/commercial-baseline-native-profile.json |
| commercial | final | 45 | 99.9 | 150.0 | 183.3 | 44 | 4.4 | native-quiet-repeat/performance/commercial-final-native-profile.json |

## Native bridge and selection

| Edition | Run | Writes | Bridge write p95 ms | Trusted selections | Selection to motion p95 ms |
| --- | --- | --- | --- | --- | --- |
| personal | baseline | 8 | 246.8 | 0 | Unverified |
| personal | final | 8 | 1118.5 | 0 | Unverified |
| commercial | baseline | 9 | 291.2 | 0 | Unverified |
| commercial | final | 8 | 272.6 | 0 | Unverified |

These are successful match checkpoint writes observed during the runs. The profile driver uses scripted control activation. Trusted selection onset remains unverified.


## Matched Perfetto recordings

| Capture | Late records | Late app records | App deadline misses | SurfaceFlinger CPU misses | Loss markers |
| --- | --- | --- | --- | --- | --- |
| phase10b-baseline-commercial-1.perfetto-trace | 252 | 125 | 125 | 252 | 0 |
| phase10b-baseline-commercial-2.perfetto-trace | 252 | 125 | 125 | 252 | 0 |
| phase10b-baseline-commercial-3.perfetto-trace | 248 | 123 | 123 | 248 | 0 |
| phase10b-baseline-personal-1.perfetto-trace | 238 | 118 | 118 | 238 | 0 |
| phase10b-baseline-personal-2.perfetto-trace | 254 | 126 | 126 | 254 | 0 |
| phase10b-baseline-personal-3.perfetto-trace | 256 | 127 | 127 | 256 | 0 |
| phase10b-final-commercial-1.perfetto-trace | 234 | 116 | 116 | 234 | 0 |
| phase10b-final-commercial-2.perfetto-trace | 238 | 118 | 118 | 238 | 0 |
| phase10b-final-commercial-3.perfetto-trace | 220 | 109 | 109 | 220 | 0 |
| phase10b-final-personal-1.perfetto-trace | 238 | 118 | 118 | 238 | 0 |
| phase10b-final-personal-2.perfetto-trace | 235 | 117 | 117 | 234 | 0 |
| phase10b-final-personal-3.perfetto-trace | 235 | 116 | 116 | 235 | 0 |

FrameTimeline records can include separate app and compositor records for the same presented frame. The capture includes startup, active play and settlement. The counts identify missed deadlines during the sample window. The quiet repeats isolate the six-step WebView cadence.

[Historical Android compositor traces](../phase-10-ui-refinement/11_ANDROID_PERFORMANCE_REPORT.md)
