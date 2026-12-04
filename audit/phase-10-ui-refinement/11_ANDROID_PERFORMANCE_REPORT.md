# Android performance

G12 remains failed. Real WebView frame callbacks were sampled on an Android API 36, 60 Hz emulator. The six-step forward stage uses the default Relaxed speed for the comparison below. The profiles also include idle, dice, reverse, Home, ranking and scheduler work. Six-seat fixtures exercise all four speeds and Reduced Motion. Estimated missed vsyncs use a 60 Hz interval model. The table does not measure physical scanout.

| Edition | Run | Seats | Frames | P50 ms | P95 ms | P99 ms | Estimated missed vsyncs % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| personal | before | 6 | 49 | 33.3 | 50 | 66.8 | 41.0 |
| personal | final | 4 | 39 | 33.3 | 66.6 | 66.7 | 54.7 |
| personal | final | 6 | 38 | 33.4 | 50.1 | 50.1 | 54.2 |
| personal | final | 8 | 32 | 49.9 | 66.7 | 66.7 | 62.4 |
| commercial | final | 4 | 22 | 50 | 133.5 | 216.6 | 73.8 |
| commercial | final | 6 | 31 | 33.4 | 83.3 | 116.6 | 63.5 |
| commercial | final | 8 | 28 | 50 | 66.7 | 83.3 | 67.1 |

Reducing pip nodes decreased per-die DOM work. Host load and run-to-run variation prevent assigning the frame change solely to the optimization. Earlier traces found both app and compositor deadline misses. Physical-device qualification remains open.

[Personal profile](evidence/native-final/performance/personal-native-profile.json) · [Commercial profile](evidence/native-final/performance/commercial-native-profile.json) · [Historical engineering report](../phase-09-r/32_PHASE_09_R_FINAL_ENGINEERING_REPORT.md)

## Commercial compositor evidence

Three Perfetto recordings on the exact Commercial APK contained 27 late matching FrameTimeline records. Of those, 10 reported an app deadline miss, 27 reported a SurfaceFlinger CPU deadline miss and 10 reported both. Perfetto reported zero data-loss markers. Counts describe matched timeline records, which can contain multiple layers in a refresh. The trace run experienced heavy emulator contention. Its timings are retained as diagnostic evidence and are excluded from the untraced comparison above. The initial combined profiler lost its WebView DevTools connection. The system-only retry captured three six-step moves successfully.

The latest software evidence identifies missed deadlines at both levels. It does not isolate the share attributable to WebView, native composition or the emulator host. Shader and display behavior still need a physical-device run.

[Perfetto aggregation and trace digests](evidence/native-trace-retry/performance/frame-timeline-analysis.json) · [System-only profile](evidence/native-trace-retry/performance/phase10-commercial-frame-native-profile.json) · [Interrupted combined profile](evidence/native-diagnostics/performance/phase10-commercial-diagnostics-native-profile.json)

## Match process memory

| Application ID | PID | Samples | Minimum PSS KiB | Maximum PSS KiB | Minimum RSS KiB | Maximum RSS KiB |
| --- | --- | --- | --- | --- | --- | --- |
| com.smvmsoftware.ludoarena | 4524 | 2 | 126991 | 133549 | 277260 | 284496 |
| com.smvmsoftware.ludoarena | 7796 | 3 | 130084 | 136550 | 281520 | 288708 |
| com.smvmsoftware.ludoarena.commercial | 13279 | 2 | 108050 | 113571 | 277588 | 287596 |
| com.smvmsoftware.ludoarena.commercial | 16007 | 3 | 111788 | 118539 | 281912 | 289888 |

Samples were taken about once a minute during fresh-emulator matches. Each process is listed separately. These measurements cover the Android application process. The WebView renderer and host allocations have separate accounting, and retained-heap stability requires longer observation.

[Raw Android memory samples](evidence/native-match-resources.ndjson)
