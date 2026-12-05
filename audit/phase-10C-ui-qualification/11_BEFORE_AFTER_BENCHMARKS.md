# Before and after benchmarks

Each distribution lists p50, p90, p95, p99 and maximum in milliseconds. The frozen scorecard uses the same event-handler-to-frame measurement as Phase 10B. Event timestamp columns also include the browser queue before the handler. Every observed sample remains in the raw cohort. Only complete 100-interaction cohorts with validated artifact hashes enter the input grade. Each pair uses the same six-seat fixture, input types and default presentation profile. The emulator, browser workload and compiler activity can compete for host resources. Use the per-roll ordering as evidence of the removed visual dependency. Hardware scanout remains unverified.

The first Android force-stop screenshots showed an Android System UI error over the board. Activity Manager supplied no onset timestamp. A cold restart also produced Launcher and System UI dialogs. The earlier WebView samples record transform and bridge order. After the dialogs were dismissed, four matched cohorts each passed 12 unobstructed-window checks and supplied 100 measurements. These runs determine the Android input grades. [Initial diagnostics](evidence/qa-emulator-anr-log.txt) / [Recovery log](evidence/window-verified/emulator-recovery.log) / [Initial obscured image](evidence/candidate/recovery-recheck/android/personal-pending-roll-preview.png)

| Run | Platform | Edition | Samples | Feedback ms | Spin ms | Event to feedback p95 ms | Event to spin p95 ms | Dice frame ms | Write ms | Pre-commit spins | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | Android Commercial | commercial | 100 | 41.8 / 97.7 / 130.4 / 203.0 / 266.2 | 339.9 / 690.7 / 927.4 / 1448.2 / 1509.9 | 621.1 | 1328.1 | 33.3 / 83.3 / 100.1 / 233.4 / 850.0 | 174.2 / 430.4 / 567.1 / 725.2 / 779.4 | 0 | [PASS](evidence/baseline/android-commercial.json) |
| baseline | Android Personal | personal | 100 | 87.3 / 362.1 / 478.3 / 865.5 / 1103.2 | 727.1 / 2014.6 / 2392.1 / 3006.4 / 3308.3 | 2719.3 | 4613.2 | 100.1 / 316.6 / 450.0 / 733.3 / 1849.9 | 397.2 / 1079.8 / 1340.9 / 1483.0 / 1505.0 | 0 | [PASS](evidence/baseline/android-personal.json) |
| baseline | Desktop Web | commercial | 100 | 10.3 / 12.5 / 13.6 / 18.0 / 66.9 | 25.4 / 27.2 / 31.2 / 36.1 / 66.9 | 15.0 | 32.5 | 7.6 / 8.1 / 8.2 / 8.6 / 29.8 | Unverified | 0 | [PASS](evidence/baseline/desktop-commercial.json) |
| baseline | Desktop Web | personal | 100 | 10.0 / 11.9 / 12.5 / 21.7 / 29.6 | 25.4 / 27.2 / 27.6 / 34.2 / 52.1 | 13.7 | 28.8 | 7.6 / 8.1 / 8.2 / 8.6 / 24.5 | Unverified | 0 | [PASS](evidence/baseline/desktop-personal.json) |
| baseline | Mobile Web | commercial | 100 | 12.1 / 13.0 / 13.3 / 13.7 / 14.0 | 26.5 / 27.5 / 27.9 / 28.6 / 37.9 | 21.2 | 35.5 | 7.6 / 8.1 / 8.2 / 8.6 / 23.6 | Unverified | 0 | [PASS](evidence/baseline/mobile-commercial.json) |
| baseline | Mobile Web | personal | 100 | 12.2 / 12.9 / 13.0 / 13.7 / 19.5 | 26.6 / 27.8 / 28.1 / 28.6 / 28.7 | 20.2 | 35.2 | 7.6 / 8.1 / 8.2 / 8.6 / 23.5 | Unverified | 0 | [PASS](evidence/baseline/mobile-personal.json) |
| baseline | PWA | commercial | 100 | 11.4 / 13.1 / 13.6 / 13.8 / 13.9 | 24.4 / 27.4 / 28.0 / 28.6 / 28.7 | 20.8 | 35.3 | 7.0 / 8.0 / 8.1 / 8.5 / 958.6 | Unverified | 0 | [PASS](evidence/baseline/pwa-commercial.json) |
| baseline | PWA | personal | 100 | 10.8 / 12.1 / 13.6 / 16.2 / 17.6 | 24.6 / 35.3 / 36.3 / 39.8 / 41.4 | 26.1 | 48.4 | 6.9 / 7.1 / 7.2 / 13.9 / 41.8 | Unverified | 0 | [PASS](evidence/baseline/pwa-personal.json) |
| baseline (window qualification) | Android Commercial | commercial | 100 | 44.2 / 106.7 / 117.4 / 155.0 / 190.5 | 371.0 / 597.9 / 665.1 / 834.5 / 865.3 | 564.8 | 1067.5 | 50.0 / 100.0 / 133.3 / 216.6 / 316.7 | 205.5 / 297.0 / 384.7 / 482.6 / 637.7 | 0 | [PASS](evidence/window-verified/baseline/android-commercial.json) |
| baseline (window qualification) | Android Personal | personal | 100 | 47.1 / 108.8 / 151.1 / 251.0 / 367.0 | 345.1 / 645.9 / 772.5 / 1178.6 / 1665.7 | 767.0 | 1139.5 | 50.0 / 100.0 / 133.3 / 250.1 / 800.0 | 193.5 / 416.5 / 464.5 / 674.1 / 1481.5 | 0 | [PASS](evidence/window-verified/baseline/android-personal.json) |
| candidate | Android Commercial | commercial | 100 | 17.8 / 25.9 / 28.2 / 47.3 / 47.8 | 17.8 / 25.9 / 28.2 / 47.3 / 47.8 | 138.8 | 138.8 | 16.7 / 33.4 / 33.4 / 50.0 / 116.7 | 73.7 / 99.0 / 108.6 / 138.6 / 156.8 | 100 | [PASS](evidence/candidate/android-commercial.json) |
| candidate | Android Personal | personal | 100 | 17.6 / 28.3 / 35.4 / 41.0 / 99.9 | 17.6 / 28.3 / 35.4 / 41.0 / 99.9 | 147.2 | 147.2 | 16.7 / 33.4 / 33.4 / 50.1 / 116.6 | 73.8 / 103.0 / 113.1 / 147.8 / 188.7 | 100 | [PASS](evidence/candidate/android-personal.json) |
| candidate | Desktop Web | commercial | 100 | 12.1 / 28.5 / 35.9 / 51.4 / 64.2 | 12.1 / 28.5 / 35.9 / 51.4 / 64.2 | 38.2 | 38.2 | 7.0 / 13.9 / 14.0 / 20.8 / 90.2 | Unverified | 0 | [PASS](evidence/candidate/desktop-commercial.json) |
| candidate | Desktop Web | personal | 100 | 10.7 / 21.8 / 27.1 / 38.2 / 86.9 | 10.7 / 21.8 / 27.1 / 38.2 / 86.9 | 30.2 | 30.2 | 7.0 / 8.0 / 13.9 / 14.1 / 313.9 | Unverified | 0 | [PASS](evidence/candidate/desktop-personal.json) |
| candidate | Mobile Web | commercial | 100 | 11.0 / 14.9 / 16.4 / 17.5 / 34.2 | 11.0 / 14.9 / 16.4 / 17.5 / 34.2 | 26.2 | 26.2 | 7.0 / 13.6 / 13.9 / 14.1 / 90.2 | Unverified | 0 | [PASS](evidence/candidate/mobile-commercial.json) |
| candidate | Mobile Web | personal | 100 | 11.2 / 13.0 / 14.9 / 21.0 / 26.7 | 11.2 / 13.0 / 14.9 / 21.0 / 26.7 | 29.4 | 29.4 | 7.0 / 13.6 / 13.9 / 14.1 / 75.9 | Unverified | 0 | [PASS](evidence/candidate/mobile-personal.json) |
| candidate | PWA | commercial | 100 | 13.6 / 14.5 / 14.7 / 15.4 / 39.1 | 13.6 / 14.5 / 14.7 / 15.4 / 39.1 | 21.1 | 21.1 | 7.6 / 8.1 / 8.2 / 8.6 / 46.4 | Unverified | 0 | [PASS](evidence/candidate/pwa-commercial.json) |
| candidate | PWA | personal | 100 | 13.5 / 14.4 / 14.6 / 15.2 / 36.5 | 13.5 / 14.4 / 14.6 / 15.2 / 36.5 | 20.9 | 20.9 | 7.6 / 8.1 / 8.2 / 8.6 / 47.6 | Unverified | 0 | [PASS](evidence/candidate/pwa-personal.json) |
| candidate (window qualification) | Android Commercial | commercial | 100 | 84.4 / 147.1 / 188.8 / 211.5 / 213.1 | 84.4 / 147.1 / 188.8 / 211.5 / 213.1 | 706.1 | 706.1 | 83.3 / 133.3 / 150.0 / 183.4 / 466.7 | 301.9 / 386.8 / 404.3 / 476.8 / 710.6 | 100 | [PASS](evidence/window-verified/candidate/android-commercial.json) |
| candidate (window qualification) | Android Personal | personal | 100 | 51.1 / 104.6 / 124.5 / 206.3 / 228.5 | 51.1 / 104.6 / 124.5 / 206.3 / 228.5 | 670.2 | 670.2 | 50.1 / 100.0 / 116.7 / 183.2 / 350.0 | 188.8 / 275.2 / 359.0 / 451.6 / 472.8 | 100 | [PASS](evidence/window-verified/candidate/android-personal.json) |

The Android runner takes a platform, edition, APK, receipt path, source commit and interaction count. Run the candidate Personal benchmark on the isolated API 36 AVD.

```powershell
node audit/scripts/phase10c-dice-benchmark.mjs android personal dist/phase-10C/android/Ludo-Arena-Personal-Refined.apk dist/phase-10C/audit/android-personal-recheck.json 8dfe70307d2ca5a34fa8658caf26c950535a73e9 100 --verify-window
```

The retained inputs and exact source hashes are in the build manifests. The browser runner takes a Web or PWA browser build directory in place of an APK, and `desktop`, `mobile` or `pwa` in place of `android`. The repeat command writes a separate receipt.

[Latency summary](evidence/latency-summary.json) / [Artifacts](13_ARTIFACT_MANIFEST.md) / [Retained builds](../phase-10B-ui-remediation/17_BUILD_MANIFEST.json)
