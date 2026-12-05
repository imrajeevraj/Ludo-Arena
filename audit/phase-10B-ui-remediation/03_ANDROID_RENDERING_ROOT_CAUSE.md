# Android rendering root cause

The six-seat baseline had identical 33.3 ms forward frame p95 in both builds. Scheduler work p95 during forward motion was 0.7 ms Personal and 0.8 ms Commercial. Personal idle p95 reached 33.4 ms. That idle result and the gap between callback work and frame delivery rule out scheduler JavaScript as the sole bottleneck. Phase 10 Perfetto records identified missed Android app and SurfaceFlinger deadlines. Those traces had matching app layers and no trace-loss markers. The split between WebView raster cost, native composition and host scheduling remains unquantified.

The native accepted-roll path awaited the durable checkpoint before invoking the dice timeline. In the fresh baseline, the existing rolling indicator preceded the first dice scheduler callback by 152.6 ms Personal and 97.5 ms Commercial in a six-step fixture. Player dice consumed separate snapshot derivations for rotation, lift, scale and shadows. Home entry had both a JavaScript transform interpolation and a CSS transform transition.

The captured profile environment was Android 16 API 36, WebView 158.0.8127.46, 60 Hz and the Android emulator OpenGL ES translator on the host RTX 3050 GPU. The six-step comparisons use the default Relaxed speed and the debug packages on the same AVD. Browser diagnostic and tracing runs can compete with the emulator for host resources.

[Personal baseline](evidence/native-baseline/performance/personal-native-profile.json) / [Commercial baseline](evidence/native-baseline/performance/commercial-native-profile.json) / [Retained Perfetto evidence](../phase-10-ui-refinement/11_ANDROID_PERFORMANCE_REPORT.md)
