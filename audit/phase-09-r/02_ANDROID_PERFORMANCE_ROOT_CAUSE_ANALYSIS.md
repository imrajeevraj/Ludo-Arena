# Android performance root cause analysis

The host used 13th Gen Intel(R) Core(TM) i5-13420H, Android Emulator 36.3.10, API 36 and a nominal 60 Hz display. Current WebView package (name, version): (com.google.android.webview, 158.0.8127.46).
Untraced host hardware p95 was 66.7 ms on an idle board with zero scheduler callbacks.
The 6-player software backend raised idle p95 to 183.4 ms. The exact APK fingerprint was the same.

Three Perfetto traces contained 266 late-presented app-layer frames. 247 carried both app and SurfaceFlinger CPU deadline-miss classifications.
Renderer and compositor thread names are available as aggregate scheduling data. Process-name attribution was unavailable for those records.
The traces identify timing pressure on both sides of frame production. Exact shares of Angular updates, GPU work, host virtualization, GC, AI and persistence remain unmeasured.

Over the rebuilt six-player dice and movement window, WebView recorded 9.3 ms of layout, 30.9 ms of style recalculation and 140.9 ms of script execution across 3.74 seconds. Forward scheduler callback p95 was 3.8 ms alongside 100.0 ms forward frame interval p95. The aggregate counters leave individual frame attribution unresolved.

[android-performance-results](android-performance-results.json) [host-timeline-analysis](evidence/performance/host-timeline-analysis.json) [host-environment](evidence/artifacts/host-environment.json)
