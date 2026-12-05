# Android security and permissions

The merged release manifest and aapt2 agree on two permissions. VIBRATE supports opt-in feedback. The app-specific AndroidX signature permission protects dynamic receivers. The release APK lacks the INTERNET permission. The launcher activity is exported so Android can start it. See permission-inventory.json for the remaining components.

The WebView loads local packaged assets at https://localhost. MainActivity disables file and content access, geolocation and release WebView debugging. The manifest references the network policy and both Android backup rule formats. System backup may include private match and preference data. The validator checks restored schemas on read.

The current npm production audit returned 0 advisories. The full dependency tree returned 16 (16 moderate, 0 high, 0 critical). The existing REC-028 tracks outstanding security hardening. See the two final-npm JSON exports in evidence/android-build.
