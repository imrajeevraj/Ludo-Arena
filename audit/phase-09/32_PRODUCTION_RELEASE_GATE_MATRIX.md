# Production release exit gates

| Gate | Status |
| --- | --- |
| Baseline reconciliation | PASS |
| TypeScript | PASS |
| Automated tests | PASS |
| Historical regressions | PASS |
| Required coverage | PASS |
| Classic simulations | PASS |
| Expanded simulations | PASS |
| AI differential parity | PASS |
| Shipped AI strength | PASS |
| Persistence | PASS |
| Approved board geometry | PASS |
| Web bundle budget | PASS |
| CSP | PASS |
| Trusted Types | PASS |
| Edition isolation | PASS |
| Dependency security | PASS |
| Android performance | FAIL |
| Animation integrity | PASS |
| Memory and lifecycle stability | PASS |
| Extended soak | NOT VERIFIED |
| Browser compatibility | PASS |
| PWA offline qualification | PASS |
| Optimized APK uninterrupted matches | NOT VERIFIED |
| Physical Android qualification | BLOCKED |
| Human TalkBack | BLOCKED |
| Hardware audio and haptics | BLOCKED |
| CI/CD qualification | BLOCKED |
| Android signing | BLOCKED |
| Artifact integrity | PASS |
| REC-031 | BLOCKED |
| Remaining defect reconciliation | PASS |
| Release documentation | PASS |

| Release target | Decision |
| --- | --- |
| Web | NO-GO |
| PWA | NO-GO |
| Personal Android | NO-GO |
| Commercial Android | NO-GO |

The coverage gate applies to every target. Public Web and PWA also require completed browser and elapsed-runtime qualification. Android separately requires the frame gate, physical device acceptance and release signing. [Machine-readable gates](verification-matrix.json)
