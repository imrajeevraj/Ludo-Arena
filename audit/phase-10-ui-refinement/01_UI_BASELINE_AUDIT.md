# UI baseline

The baseline is the supplied working tree above 148d025. It already contained setup, player forfeits, audio gain and Android branding edits. A fresh optimized build and a development build preceded remediation. The six-seat native baseline used a newly built debug APK. Phase 09-R recorded native frame delivery above the 20 ms p95 threshold. Its Commercial offline retry later ended with a Save and exit click timeout after 11,207.376 seconds.

[Reproductions, severity and priority](evidence/baseline-findings.md) · [Baseline event trace](evidence/desktop-before/timeline.json) · [Android baseline](evidence/android-before/performance/personal-native-profile.json) · [Prior offline receipt](evidence/inherited-offline-soak.ndjson)

| Platform | Baseline / 100 | Final / 100 | Final coverage % |
| --- | --- | --- | --- |
| Desktop Web | 74 | 93 | 93 |
| Mobile Web | 74 | 93 | 93 |
| PWA | 53 | 70 | 73 |
| Android Personal | 33 | 52 | 68 |
| Android Commercial | 0 | 50 | 66 |
