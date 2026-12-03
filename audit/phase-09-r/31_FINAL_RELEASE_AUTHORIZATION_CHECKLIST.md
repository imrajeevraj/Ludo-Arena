# Final release authorization checklist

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

1. Close applicable failed or blocked gates and obtain owner release authorization.
2. Verify signing role, expected fingerprints, package integrity, protected staging, current actions and approved origin configuration.
3. Finalize operational recovery, privacy text and store disclosures for the selected build.
4. Record owner sign-off, artifact SHA-256 and approved release target. Publishing, pushing and merging remain explicit owner actions.

[release-readiness](release-readiness.json) [release-gate-matrix](release-gate-matrix.json)
