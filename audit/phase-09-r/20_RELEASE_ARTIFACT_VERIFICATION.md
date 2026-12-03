# Release artifact verification

Eight original release-candidate archives were rehashed. The Android SDK and Bundletool validated APK and AAB metadata, application IDs, debug flags, alignment, signatures and bundle structure.

| Edition | Type | Bytes | Signing | Local artifact |
| --- | --- | --- | --- | --- |
| personal | web-pwa | 454,728 | NOT APPLICABLE | [LudoArena-1.0.0-beta.1-personal-web-pwa.zip](../../dist/phase09-web/LudoArena-1.0.0-beta.1-personal-web-pwa.zip) |
| personal | debug | 4,377,203 | DEBUG_SIGNED | [LudoArena-1.0.0-beta.1-debug.apk](../../dist/phase09-android-artifacts/personal/LudoArena-1.0.0-beta.1-debug.apk) |
| personal | release-apk | 3,417,901 | UNSIGNED_NOT_DISTRIBUTABLE | [LudoArena-1.0.0-beta.1-release-unsigned.apk](../../dist/phase09-android-artifacts/personal/LudoArena-1.0.0-beta.1-release-unsigned.apk) |
| personal | release-aab | 3,291,381 | UNSIGNED_REQUIRES_UPLOAD_KEY | [LudoArena-1.0.0-beta.1-release.aab](../../dist/phase09-android-artifacts/personal/LudoArena-1.0.0-beta.1-release.aab) |
| commercial | web-pwa | 454,322 | NOT APPLICABLE | [LudoArena-1.0.0-beta.1-commercial-web-pwa.zip](../../dist/phase09r-final-web/LudoArena-1.0.0-beta.1-commercial-web-pwa.zip) |
| commercial | debug | 4,433,983 | DEBUG_SIGNED | [LudoArena-1.0.0-beta.1-debug.apk](../../dist/phase09r-final-android/commercial/LudoArena-1.0.0-beta.1-debug.apk) |
| commercial | release-apk | 3,417,481 | UNSIGNED_NOT_DISTRIBUTABLE | [LudoArena-1.0.0-beta.1-release-unsigned.apk](../../dist/phase09r-final-android/commercial/LudoArena-1.0.0-beta.1-release-unsigned.apk) |
| commercial | release-aab | 3,290,967 | UNSIGNED_REQUIRES_UPLOAD_KEY | [LudoArena-1.0.0-beta.1-release.aab](../../dist/phase09r-final-android/commercial/LudoArena-1.0.0-beta.1-release.aab) |

[release-manifest](release-manifest.json) [SHA256SUMS](SHA256SUMS.txt)
