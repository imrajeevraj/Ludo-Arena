# Device qualification

| Target | Android / WebView | Display | Result |
|---|---|---|---|
| sdk_gphone64_x86_64 AVD | Android 16, API 36.1, Chrome/134.0.6998.135 | 1080x2400 at 420 dpi, 60 Hz | 30/30 emulator checks |
| Same AVD, landscape | Same image | 2400x1080 | PASS |
| Same AVD, compact override | Same image | 720x1600 at 320 dpi | 0 px horizontal overflow |
| Same AVD, tablet override | Same image | 2560x1600 at 320 dpi | 0 px vertical overflow |
| Physical Android handset | No attached target during qualification | Unmeasured | Open |

The tested image uses 4096-byte memory pages. Four display profiles share one WebView, processor architecture and software-rendering environment. Minimum-API devices, foldables, 120 Hz and 16 KB images have separate qualification gaps.
