# Cross-platform visual audit

The seven-seat mobile capture shows the central die inside the Home hub, numbered tokens inside the yards and a usable roster toggle below the board. The installed PWA settings captures show the blue light-theme and gold dark-theme keyboard indicators. Device cutouts and additional handset configurations require physical testing.

| Edition | Viewports × seat counts | Overflow cases | Clipped-name cases | Runtime error cases | Receipt |
| --- | --- | --- | --- | --- | --- |
| personal | 105 | 0 | 0 | 0 | [Matrix](evidence/candidate/browser-layout/personal/matrix.json) |
| commercial | 105 | 0 | 0 | 0 | [Matrix](evidence/candidate/browser-layout/commercial/matrix.json) |

| Run | Verdict | Evidence |
| --- | --- | --- |
| browser-workflow-report | PASS | [Receipt](evidence/candidate/browser-workflows/browser-workflow-report.json) |

[Seven-seat mobile board](evidence/candidate/browser-workflows/screenshots/board-7p-mobile-390x844.png) / [Light theme focus](evidence/candidate/pwa-gain-personal-settings-focus-light.png) / [Dark theme focus](evidence/candidate/pwa-gain-personal-settings-focus-dark.png) / [Retained Android and Web viewport matrices](../phase-10B-ui-remediation/10_ANDROID_LAYOUT_QUALIFICATION.md)
