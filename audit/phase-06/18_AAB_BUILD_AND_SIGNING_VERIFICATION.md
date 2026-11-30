# Android App Bundle

Gradle produced a 3,229,815-byte release AAB. The archive contains the production application under base/assets/public. The local JDK jarsigner inspection reported an unsigned archive. SHA-256 and the exact file path are in apk-aab-artifact-manifest.json.

The APK and bundle contain zero native shared libraries. There are no ELF load segments to align. The emulator uses 4 KB pages. Execution on a 16 KB image remains unmeasured. [Android page-size guidance](https://developer.android.com/guide/practices/page-sizes).

npm run android:bundle reproduces the unsigned bundle when signing variables are absent. For an authorized upload build, Gradle consumes LUDO_UPLOAD_STORE_FILE, LUDO_UPLOAD_STORE_PASSWORD, LUDO_UPLOAD_KEY_ALIAS and LUDO_UPLOAD_KEY_PASSWORD. Verify the uploader certificate against the Play Console before distribution. Private key material stays outside source control.
