# Production release handoff

The manifest identifies the optimized Personal candidate and updated Commercial runtime `54e0c8317d774d6a9c164d7a39dc216540ce4cdb`. Confirm SHA-256 and use the matching signed-debug edition APK on authorized test devices.
The manifest supplies both installation paths and explicit non-distributable signing states. The public handoff remains contingent on the applicable gates and owner authorization.

| Target | Decision | Remaining gates |
| --- | --- | --- |
| Internal Web testing | GO |  |
| Internal PWA testing | GO |  |
| Internal Android testing | CONDITIONAL | G02, G12 |
| Public Web beta | NO-GO | G02, G21 |
| Public Web production | NO-GO | G02, G13, G21 |
| Private Personal Android distribution | NO-GO | G12, G14, G15, G16, G19 |
| Public Commercial Android distribution | NO-GO | G12, G14, G15, G16, G19, G21 |
| Google Play distribution | NO-GO | G12, G14, G15, G16, G19, G21 |
| Combined production release | NO-GO | G02, G12, G13, G14, G15, G16, G19, G21 |

[release-manifest](release-manifest.json) [SHA256SUMS](SHA256SUMS.txt) [11_PHYSICAL_ANDROID_DEVICE_MATRIX](11_PHYSICAL_ANDROID_DEVICE_MATRIX.md) [30_RELEASE_ROLLBACK_AND_RECOVERY_PLAN](30_RELEASE_ROLLBACK_AND_RECOVERY_PLAN.md) [31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST](31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST.md)
