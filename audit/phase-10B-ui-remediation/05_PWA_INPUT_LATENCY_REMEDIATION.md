# Installed PWA input latency

The probe installs the real optimized PWA in an isolated Chrome profile, verifies standalone display mode, disconnects the browser context and launches the installed origin twice. Twelve trusted touch inputs cover two repetitions of each face. The measurement runs from the trusted click to the first animation frame sampling a changed die lift transform. Physical touch scanning and display presentation need external measurement. Settings, theme change, save and resume and replay use the installed app controls.

| Platform | Run | Samples | First visual feedback p95 ms | First spin p95 ms | Receipt |
| --- | --- | --- | --- | --- | --- |
| Android Personal | baseline | 6 | 99.9 | 140.3 | native-input-personal-baseline.json |
| Android Personal | final | 6 | 27.8 | 189.8 | native-input-personal-final.json |
| Android Commercial | baseline | 6 | 98.4 | 144.8 | native-input-commercial-baseline.json |
| Android Commercial | final | 6 | 87.2 | 205.4 | native-input-commercial-final.json |
| PWA Personal | baseline | 12 | 73.4 | Unverified | pwa-baseline-personal.json |
| PWA Personal | final | 12 | 50.6 | Unverified | pwa-final-personal.json |
| PWA Personal | standalone | 12 | 66.0 | Unverified | pwa-standalone-personal.json |
| PWA Personal | gain | 12 | 61.3 | Unverified | pwa-gain-personal.json |
| PWA Personal | Pooled candidate | 36 | 61.3 | Unverified | All current trusted-input runs |
| PWA Commercial | baseline | 12 | 72.4 | Unverified | pwa-baseline-commercial.json |
| PWA Commercial | final | 12 | 51.4 | Unverified | pwa-final-commercial.json |
| PWA Commercial | standalone | 12 | 63.4 | Unverified | pwa-standalone-commercial.json |
| PWA Commercial | gain | 12 | 57.3 | Unverified | pwa-gain-commercial.json |
| PWA Commercial | Pooled candidate | 36 | 57.3 | Unverified | All current trusted-input runs |

| Edition | First offline launch ms | Second launch ms | Settings ms | Theme ms | Save and exit ms | Resume ms | Replay ms | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| personal | 205.9 | 209.5 | 72.2 | 73.0 | 127.8 | 106.7 | 83.5 | [Receipt](evidence/pwa-standalone-personal.json) |
| commercial | 194.5 | 191.0 | 88.3 | 69.7 | 132.5 | 123.7 | 86.6 | [Receipt](evidence/pwa-standalone-commercial.json) |

The scored input threshold remains 50 ms p95. Chromium DevTools offline mode exercises cache use and offline recovery. Physical airplane-mode behavior is tracked separately for Android hardware.

[Personal baseline](evidence/pwa-baseline-personal.json) / [Commercial baseline](evidence/pwa-baseline-commercial.json)
