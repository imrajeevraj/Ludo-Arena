# Personal and Commercial editions

Run `npm run build:personal` or `npm run build:commercial` for web. Each writes `dist/ludo-arena/browser`. The Android packaging commands `npm run android:build:personal` and `npm run android:build:commercial` export separate subdirectories under `dist/android-artifacts`.

Personal retains the existing odds and probability validation. Shared human matches require acceptance of the disclosed odds, and changed players or odds invalidate the acceptance. Neither edition shows a persistent gameplay mode badge.

Commercial builds with the advantage capability disabled, hides the associated controls, blocks asymmetric configuration at session entry, and uses the same frozen fair distribution for every color at the dice boundary. It preserves incompatible saves until explicit replacement. Android uses `com.smvmsoftware.ludoarena` for Personal and `com.smvmsoftware.ludoarena.commercial` for Commercial. The Commercial ID is a development choice for independent installation and requires publisher confirmation for release.

[Edition verification](edition-verification.json)
