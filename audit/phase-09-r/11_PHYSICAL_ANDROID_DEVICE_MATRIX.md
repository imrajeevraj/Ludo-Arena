# Physical Android device matrix

| Tier | Suggested coverage | State |
| --- | --- | --- |
| Low | API 26 or earliest supported available device, 60 Hz, constrained memory | BLOCKED |
| Mid | Current supported Android and 60/90 Hz | BLOCKED |
| High | Current supported Android and 120 Hz or faster; repeat at 60 Hz if available | BLOCKED |

The ADB inventory contained no attached physical device. Record model, OS/API, SoC, RAM, WebView, measured refresh, package digest, edition, motion profile, thermal state and software feedback settings before a run.
For a device attached with explicit owner approval, invoke `node scripts/android/collect-physical-device.mjs SERIAL APK_PATH OUTPUT_JSON` with the installed package.

[physical-device-results](physical-device-results.json) [inventory](evidence/physical-devices/inventory.json) [collect-physical-device](../../scripts/android/collect-physical-device.mjs)
