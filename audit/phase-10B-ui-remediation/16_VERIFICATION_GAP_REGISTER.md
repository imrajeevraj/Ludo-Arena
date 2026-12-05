# Verification gaps and physical-device procedure

Speaker/display synchronization carries four points on each platform. With that measurement unavailable on all five platforms, the generous ceiling under the current test capabilities is **96.00%** even if every other check passes. The current failed frame and input measurements reduce qualified results further. Below, F means measured failure and U means unverified.

| Platform | Criterion | Weight on platform | State |
| --- | --- | --- | --- |
| Desktop Web | speaker | 4 | U |
| Desktop Web | focusContrast | 3 | U |
| Mobile Web | speaker | 4 | U |
| Mobile Web | focusContrast | 3 | U |
| PWA | input | 3 | F |
| PWA | schedule | 5 | U |
| PWA | background | 2 | U |
| PWA | speaker | 4 | U |
| PWA | focusContrast | 3 | U |
| Android Personal | paths | 8 | U |
| Android Personal | p50 | 4 | F |
| Android Personal | p95 | 6 | F |
| Android Personal | p99 | 3 | F |
| Android Personal | schedule | 5 | U |
| Android Personal | background | 2 | U |
| Android Personal | speaker | 4 | U |
| Android Personal | palettes | 3 | U |
| Android Personal | focusContrast | 3 | U |
| Android Commercial | paths | 8 | U |
| Android Commercial | p50 | 4 | F |
| Android Commercial | p95 | 6 | F |
| Android Commercial | p99 | 3 | F |
| Android Commercial | input | 3 | F |
| Android Commercial | schedule | 5 | U |
| Android Commercial | peak | 2 | U |
| Android Commercial | background | 2 | U |
| Android Commercial | speaker | 4 | U |
| Android Commercial | palettes | 3 | U |
| Android Commercial | focusContrast | 3 | U |

## Physical-device procedure

1. Use a consented QA handset for each available performance tier and refresh rate. Record model, Android API, actual refresh interval and WebView build with the local Android diagnostics script. Record the APK digest from the manifest.
2. Install the edition-specific debug APK on the QA handset. Preserve an upgrade fixture by installing the retained Phase 10 debug APK first, then applying the new package in place. Confirm that the stored match and Career records survive.
3. Run the six-seat baseline and repeated dice, hop, corner, capture and Home trials at Relaxed speed. Record actual compositor FrameTimeline values and display capture rates. Record portrait, landscape, cutout and Android system bar behavior for each count. Test TalkBack using individual move choices and modal focus.
4. Capture the screen and actual handset speaker in the same external high-frame-rate recording. Sync both using an initial common impact and inspect frame and waveform transients for at least 30 dice impacts and 30 hops. Score p95 against 40 ms. Record gain, clipping and capture setup.
5. Verify airplane mode, suspension, return from screen lock and force-stop recovery. Keep physical results distinct from emulator counters.

[Device inventory helper](../../scripts/android/collect-physical-device.mjs) / [Final APK manifest](17_BUILD_MANIFEST.json)
