# Physical device qualification report

**BLOCKED** across the required physical tiers. The qualification APKs are available for owner-run testing. The emulator exercised the native bridge with status `see raw bridge evidence`.

1. Check APK SHA-256 before sideloading the QA build. Use both editions, each normal motion profile and an offline launch.
2. Complete 2P, 4P, 6P and 8P workflows. Observe manual choice, automatic movement, capture, bonus turn, exact Home, standings and restart.
3. Repeat save and resume, app process death, interrupted animation, screen rotation, background/reopen and upgrade. Capture old and new checkpoint summaries and preserve recorded data.
4. Measure frame interval percentiles, callback counts, long tasks, temperature, renderer, memory and battery during sustained active play. Verify sound and vibration by direct observation, including app mute, native feedback toggles, silent mode and accessibility preferences.
5. Compare each device result with the original criteria. Retain failures, actual package fingerprint, operator observations and recordings only with consent.

[11_PHYSICAL_ANDROID_DEVICE_MATRIX](11_PHYSICAL_ANDROID_DEVICE_MATRIX.md) [release-manifest](release-manifest.json) [physical-device-results](physical-device-results.json)
