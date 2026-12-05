# Production signing report

**BLOCKED** pending owner signing authorization and designated signing material. Both debug APKs are independently verified with the QA certificate. The release APKs and App Bundles are unsigned.
The Android packaging path accepts the owner's upload keystore only through configured environment variables. Stage signing in the owner's protected environment. Verify the signed APK with apksigner and zipalign, validate the signed AAB with Bundletool, confirm expected fingerprints, replace the unsigned release inventory and regenerate the hashes.
Owner approval is separate from the build's technical status.

[Artifact manifest and signing status](release-manifest.json) [Authorization checklist](31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST.md)
