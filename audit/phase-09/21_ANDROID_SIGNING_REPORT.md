# Android signing and certificate checks

Local QA APKs have a verified development certificate. Unsigned release APKs and AABs were deliberately generated with release signing disabled. Production APK signing and the Play upload key are BLOCKED. CI unsigned packaging refuses supplied signing configuration.

The owner must confirm each edition and store listing, select approved signing credentials, keep them in the protected environment and record the certificate fingerprints. Verify the signed APK with apksigner, the signed bundle with jarsigner and bundletool, and signing continuity on supported upgrade paths before distribution. [Signing evidence](android-signing-status.json) · [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)
