# Final production release gate matrix

Each gate identifies its original acceptance requirement, actual observation, scope, method, tested source and evidence in the machine-readable matrix.

| ID | Gate | Verdict | Evidence |
| --- | --- | --- | --- |
| G01 | Baseline reconciliation | PASS | [baseline-verification](baseline-verification.json) |
| G02 | Historical regression suite | PASS | [final-verification-matrix](final-verification-matrix.json) |
| G03 | Coverage thresholds | PASS | [coverage-full-suite](evidence/test-runs/coverage-full-suite.json) |
| G04 | Production builds | PASS | [reproduction](evidence/artifacts/reproduction.json) [final-commercial-payload](evidence/artifacts/final-commercial-payload.json) |
| G05 | Bundle budgets | PASS | [release-manifest](release-manifest.json) |
| G06 | Browser qualification | PASS | [browser-verification-results](browser-verification-results.json) |
| G07 | PWA qualification | PASS | [pwa-verification-results](pwa-verification-results.json) |
| G08 | Gameplay integrity | PASS | [final-verification-matrix](final-verification-matrix.json) |
| G09 | AI qualification | PASS | [ai-performance-results](ai-performance-results.json) |
| G10 | Persistence integrity | PASS | [persistence-integrity-results](persistence-integrity-results.json) |
| G11 | Career integrity | PASS | [persistence-integrity-results](persistence-integrity-results.json) |
| G12 | Android performance | FAIL | [android-performance-results](android-performance-results.json) |
| G13 | Extended soak testing | IN PROGRESS | [soak-test-register](soak-test-register.json) [soak-test-results](soak-test-results.json) |
| G14 | Physical-device qualification | BLOCKED | [physical-device-results](physical-device-results.json) |
| G15 | Human TalkBack qualification | BLOCKED | [14_TALKBACK_MANUAL_QUALIFICATION](14_TALKBACK_MANUAL_QUALIFICATION.md) |
| G16 | Hardware feedback | BLOCKED | [12_PHYSICAL_DEVICE_QUALIFICATION_REPORT](12_PHYSICAL_DEVICE_QUALIFICATION_REPORT.md) [android-performance-results](android-performance-results.json) |
| G17 | Edition isolation | PASS | [edition-isolation-results](edition-isolation-results.json) |
| G18 | Security and privacy | PASS | [security-verification](security-verification.json) |
| G19 | Production signing | BLOCKED | [release-manifest](release-manifest.json) [21_PRODUCTION_SIGNING_REPORT](21_PRODUCTION_SIGNING_REPORT.md) |
| G20 | Release artifact integrity | PASS | [release-manifest](release-manifest.json) [SHA256SUMS](SHA256SUMS.txt) |
| G21 | Remote release readiness | BLOCKED | [remote-api](evidence/artifacts/remote-api.json) |

[release-gate-matrix](release-gate-matrix.json)
