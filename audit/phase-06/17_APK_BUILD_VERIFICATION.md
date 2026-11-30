# APK build verification

Gradle 8.13 with Android Gradle Plugin 8.12.1 built the API 36 application for minimum API 26. The package inspector reported com.smvmsoftware.ludoarena, version 1.0.0-beta.1, code 1. Packaging runs the Angular production build and Capacitor sync first.

The debug APK is 4,394,496 bytes. Android apksigner verified the v2 signature. The release APK is 3,357,760 bytes and unsigned. Both carry the compiled Angular assets. All 48 files in the final Angular browser output matched the debug archive byte for byte. The source SHA, artifact paths and SHA-256 digests are in apk-aab-artifact-manifest.json.

The emulator installation and gameplay are recorded separately in reports 19 and 20. Use npm run android:build:debug to reproduce the debug build.
