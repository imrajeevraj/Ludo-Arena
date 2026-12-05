# Rendering optimization report

The optimized Phase 09 board scene uses cached radial geometry and avoids compositing idle token shadows. Phase 09-R tested one additional shadow-layer change using the same APK and board state.
Removing the layer hint from stationary shadows did not change the 66.7 ms idle p95 and did not reliably improve the active-window p95 across three repeats. The probe stayed inside the QA harness.
The production renderer, motion presets and requestAnimationFrame scheduler were carried forward from Phase 09. Commercial probability policy changes were tested separately.

[static-shadow-control-native-profile](evidence/performance/static-shadow-control-native-profile.json) [static-shadow-auto-native-profile](evidence/performance/static-shadow-auto-native-profile.json) [performance-benchmark](../phase-09/performance-benchmark.json)
