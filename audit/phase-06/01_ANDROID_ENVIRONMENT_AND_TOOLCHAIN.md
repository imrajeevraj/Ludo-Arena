# 01 — Android Environment & Toolchain Compatibility (`P06.0`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 06
- **Machine-Readable Artifacts:** `audit/phase-06/android-environment.json`, `audit/phase-06/toolchain-compatibility.json`

---

## 1. Workstation Inspection Results

- **OS & Storage:** Windows 11 (`10.0.26300.0`), `109.04 GB` free on `C:`, `55.88 GB` free on `D:`.
- **Node.js & npm:** Node `v20.20.0` (matching `.github/workflows/ci.yml`), `npm 11.12.1`.
- **Java JDK:** Oracle JDK `21.0.10` LTS (`C:\Program Files\Java\jdk-21.0.10`, both `java` & `javac` `21.0.10`).
- **Android SDK (`C:\Users\rajee\AppData\Local\Android\Sdk`):**
  - `platforms\android-36` (Android 16 / API 36)
  - `build-tools\36.1.0` & `35.0.0` (`aapt2`, `apksigner`, `zipalign`)
  - `platform-tools` (`adb 36.0.2`)
  - `emulator` (`36.3.10.0`) with **WHPX (`10.0.26300`) hardware acceleration (`accel: 0`)**
  - `system-images\android-36.1\google_apis_playstore\x86_64` (Android 16 / API 36.1 Google Play `x86_64` image)
  - **Connected Physical USB Devices:** `0` (`adb devices -l` empty prior to booting emulator; physical handset qualification honestly tracked as `UNVERIFIED`).

## 2. Capacitor Version & SDK Selection Rationale (Consulted 2026-11-29)

- **Why Capacitor `7.6.11` (Pinned) over Capacitor `8.6.3`:** Official npm registry metadata confirms `@capacitor/cli@8.6.3` requires `"node": ">=22.0.0"`, whereas both this workstation and CI run **Node `20.20.0` LTS**. `@capacitor/core@7.6.11`, `@capacitor/cli@7.6.11`, and `@capacitor/android@7.6.11` natively support `node >= 20.0.0`, compile cleanly on **JDK 21**, and support **`minSdkVersion = 26`, `compileSdkVersion = 36`, `targetSdkVersion = 36`**.
- **Google Play SDK & 16 KB Page-Size Compliance:** Targeting **API 36 (Android 16)** satisfies Google Play's August 31, 2026 target-API mandate, and `useLegacyPackaging = false` + zero native `.so` dependencies satisfy Google Play's 16 KB page-size requirement across all ABIs.

The packaging run used AGP 8.12.1 with Gradle 8.13. The wrapper pins the distribution and the build does not suppress compile SDK compatibility warnings. See toolchain-compatibility.json for the resolved npm versions. [Android compatibility table](https://developer.android.com/build/releases/agp-8-12-0-release-notes).
