# Gameplay Rules and Animation Refinement

**Gameplay verification COMPLETE.** Public Android release qualification remains conditional.

The refinement introduces automatic single-token hops, exact-home bonus rolls, traditional home entry, reverse capture animation and Personal and Commercial builds. Legacy saves retain their original track, dice state and ranking.

All 221 Angular tests passed across 68 suites. All 27 historical browser workflows and 20 responsive layouts passed. The 70,000 regression matches, 52,079 AI differential states and 182,712 persistence round trips recorded zero mismatches or failures. The 70,000-match AI tournament passed the three shipped difficulty gates. Experimental Expert missed its separate gate and is excluded from production.

| Edition | Web initial bundle | Final debug APK exercised | Android downloads |
|---|---:|---|---|
| Personal | 477.66 kB | Passed | [Debug APK](../../dist/android-artifacts/personal/LudoArena-1.0.0-beta.1-debug.apk) · [Unsigned release APK](../../dist/android-artifacts/personal/LudoArena-1.0.0-beta.1-release-unsigned.apk) · [Unsigned AAB](../../dist/android-artifacts/personal/LudoArena-1.0.0-beta.1-release.aab) |
| Commercial | 477.25 kB | Passed | [Debug APK](../../dist/android-artifacts/commercial/LudoArena-1.0.0-beta.1-debug.apk) · [Unsigned release APK](../../dist/android-artifacts/commercial/LudoArena-1.0.0-beta.1-release-unsigned.apk) · [Unsigned AAB](../../dist/android-artifacts/commercial/LudoArena-1.0.0-beta.1-release.aab) |

The final Personal APK was installed and launched offline. Its Android checks were split across WebView automation and direct Android checkpoint evidence after timing interruptions in the combined harness. The Commercial APK completed the full emulator script.

The final source and SHA-256 digests for each APK and AAB are in the artifact inventory. Physical-device performance, human TalkBack validation and authorized release signing remain open. Commercial uses a separate provisional Android application ID.

[Gameplay evidence](gameplay-verification.json) · [SHA-256 inventory and edition results](edition-verification.json) · [Regression report](09_FULL_REGRESSION_REPORT.md)
