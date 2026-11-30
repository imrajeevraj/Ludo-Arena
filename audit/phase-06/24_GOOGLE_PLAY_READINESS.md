# Google Play readiness

The package targets Android 16, API 36. Google requires API 36 for new handheld submissions from August 31, 2026. The unsigned bundle requires an authorized upload key, Play App Signing enrollment and confirmation of the provisional package ID. [Target API policy](https://developer.android.com/google/play/requirements/target-sdk) and [app signing](https://developer.android.com/studio/publish/app-signing).

The publisher must confirm its account type, identity, registration status and distribution regions. For personal accounts created after November 13, 2023, applying for production access requires at least 12 opted-in closed testers for 14 consecutive days. Enforcement of developer verification depends on region and store. [Testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) and [developer verification](https://developer.android.com/developer-verification).

## Store listing draft

**Ludo Arena** by SMVM Software

Offline Ludo for 2 to 4 players, with three computer difficulties and local saves.

Share one device for a classic game, or add Easy, Medium or Hard computer opponents. Choose Classic for fair dice. Advantage mode displays the selected odds before play. Save a match and return to it offline. Switch between light and dark themes, reduce motion, and set sound and haptics independently.

**Beta release notes** Android beta 1 adds packaged offline play, on-device saves, Android back navigation, rotation support and optional haptics. Screenshots from the emulator are under evidence/screenshots. The 1024 by 500 feature graphic is in [store-listing/feature-graphic.png](store-listing/feature-graphic.png). The existing [512 px icon](../../public/icons/icon-512x512.png) and emulator screenshots support listing review.

## Draft privacy notice

Ludo Arena stores player names, match progress and preferences in the application's private storage. The inspected release APK requests vibration and an AndroidX signature permission. It has no Internet permission, advertising SDK or account login. Android may back up the save files and preferences or transfer them between devices under the user's system settings. Players can discard a match in the game. Clearing app storage in Android settings removes local data. OS backup copies follow the user's Android backup settings.

The publisher must supply a contact address and hosted privacy notice, complete Data Safety and IARC, declare that gameplay requires no credentials, select the audience and review the final signed package. No Play Console submission was performed.
