# Web and Android verification

The final production builds share the Angular gameplay pipeline. Android runtime verification uses the Android 16 API 36.1 software-rendered emulator. Prepared matches place tokens at repeatable checkpoints. The six and direct-entry scenarios roll through the normal game control using a deterministic draw in the test page. Capture recovery terminates the actual Android process after the reverse animation becomes visible.

The Browser PWA test covers service-worker registration, offline reload, theme change and the winner/replay workflow. The separate Chromium and device fixture results cover edition-specific setup and saved-match behavior.

The exact Personal APK was qualified across separate runs after emulator transport interruptions. ADB matched the installed APK hash and verified the prepared six, direct entry and home bonus through device checkpoints. The focused WebView probe then observed the reverse traveler and force-stopped the process. The same session reopened with two captured tokens in the yard, one move recorded and the bonus roll still available. [Personal device checks](evidence/android/personal-adb-verification.json) ? [Capture probe](evidence/android/personal-capture-probe.json).

The Phase 06 physical-device, human TalkBack, reference frame pacing and production-signing gates remain open. The emulator benchmark and browser frames apply to their respective environments.

The warmed Chromium hop/capture sample recorded 233 frame intervals at 7 ms p95. A separate full-motion 4-player Chromium run with four Hard computers persisted 12 moves and 5 captures in 31.82 seconds, including AI pacing, dice animation and movement. [Chromium run](evidence/tests/web-personal-runtime.json).

[Runtime results](gameplay-verification.json) ? [Artifact and edition evidence](edition-verification.json)
