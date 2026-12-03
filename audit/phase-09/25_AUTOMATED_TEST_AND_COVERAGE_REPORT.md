# Automated tests and coverage

The complete application suite passed 273 tests. The release utility suite added three passing checks for coverage counters, bundle sizes and edition metadata. Coverage is PASS against the inherited Phase 08 targets.

| Metric | Measured | Historical | Phase 08 proposed and enforced | Phase 09 proposal |
| --- | ---: | ---: | ---: | ---: |
| Statements | 94.9666% | 92% | 94% | 96% |
| Branches | 90.2470% | 88% | 90% | 94% |
| Functions | 96.0886% | 90% | 94% | 96% |
| Lines | 96.2370% | 94% | 95% | 97% |

Phase 09’s proposed targets apply when historical thresholds are unavailable. Historical application-wide thresholds exist. The CI gate enforces the stricter inherited Phase 08 proposals while preserving the older measurements for reconciliation. [Coverage counters](coverage-results.json)
