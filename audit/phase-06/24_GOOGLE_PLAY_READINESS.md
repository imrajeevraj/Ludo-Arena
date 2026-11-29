# 24 — Google Play Store Technical Readiness & Privacy Reconciliation (`P06.16`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Machine-Readable Artifact:** `audit/phase-06/play-store-readiness.json`

---

## 1. Technical Play Console Compliance Checklist

| Play Requirement | Ludo Arena Status | Evidence / Remaining Action |
|---|---|---|
| **Target API Level (Aug 2026+)** | **`targetSdkVersion = 36` (`compileSdk = 36`, `minSdk = 26`)** | **READY** (`android/variables.gradle` & `aapt2 dump badging`) |
| **Android App Bundle (`.aab`)** | **`LudoArena-1.0.0-beta.1-release.aab` generated** | **UNSIGNED** — requires SMVM Software upload key before Play upload |
| **16 KB Memory Page Size** | **`0` native `.so` libraries + `useLegacyPackaging = false`** | **READY** (`verify-android-artifacts.mjs`) |
| **Data Safety Declaration** | **Zero data collected, zero data shared, zero third-party SDKs** | **READY** (100% offline local `SharedPreferences` + atomic file storage; user-deletable via *Discard Saved Match* / OS Clear Storage) |
| **Permissions Minimization** | **Only `VIBRATE` + AndroidX dynamic-receiver protection** | **READY** (Zero camera, mic, location, contacts, storage, or ad-ID permissions) |
| **Content Rating (IARC)** | Traditional offline family board game (no chat, no ads, no IAP, no gambling) | **DRAFT READY** (Complete IARC questionnaire in Play Console) |
| **Play App Signing & Developer Verification** | External organizational step | **PENDING_ORG_ACTION** (Verify SMVM Software Play Console identity, enroll Play App Signing, and sign `.aab` with upload keystore; `20`-tester / `14`-day closed track applies only to personal accounts created after Nov 2023) |

---

## 2. Prepared Original Store Listing Copy & Privacy Policy Draft

- **App Name:** `Ludo Arena` *(<= 30 chars)*
- **Short Description (78 chars):** `Offline tactical Ludo for 2–4 players with smart AI, 3D dice & instant resume.`
- **Full Description Summary:** Play classic pass-and-play Ludo with 2, 3, or 4 friends on a single device or challenge three offline tactical AI levels (`Easy`, `Medium`, `Hard`) — with zero internet required, zero advertisements, zero account sign-ups, and transparent fair dice probabilities.
- **Privacy Policy Draft Summary:** Ludo Arena (`com.smvmsoftware.ludoarena`) operates completely offline on your device. It collects, transmits, and shares **zero** personal or device data, embeds **zero** advertising or analytics SDKs, and stores only your local match progress and game preferences on your device, which you may delete at any time inside Game Settings or Android App Info.
