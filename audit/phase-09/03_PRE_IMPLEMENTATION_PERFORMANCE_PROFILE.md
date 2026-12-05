# Pre-implementation Android performance profile

The exact Commercial Phase 08 QA APK completed 24 entries in the host-GPU profile. Its installed SHA-256 is `1873cd7eacc69a7f31515db9fe4ea13e9beb32a6b8871c8f13745b9174537594`. The APK wraps production Web assets and permits DevTools through its QA build.

The host used Windows 11 build 26300, 12 logical i5-13420H CPUs, 16.87 GB RAM and an NVIDIA RTX 3050 Laptop GPU. The Android emulator was version 36.3.10.0 with an Android 16 x86_64 image and WebView 134.0.6998.135. Physical display settings reported 1080 × 2400 pixels and density 420 dpi. The harness used a nominal 60 Hz refresh period. Android reported thermal status 0 and approximately 30 °C while sampled. Continuous host activity, power and temperature samples are unavailable.

Each scenario restarted the process and applied the requested quality and animation settings before measurement. The default Relaxed cadence, faster settings and Reduced Motion have separate rows. Controlled rolls select the scenario. The observer’s instrumentation is part of the measurement. Use the recorded stage duration, interval samples and scheduler samples to check scope. [Environment](performance-baseline.json) · [Full baseline](evidence/performance/phase09-baseline-host-native-profile.json)
