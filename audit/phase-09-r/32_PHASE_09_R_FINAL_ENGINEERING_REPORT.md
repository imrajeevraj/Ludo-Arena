# Phase 09-R final engineering report

Phase 09-R reconciled the candidate at `dd0686d920fae75064a126aecfb6975325a7c0f4` and the historical verification baseline at `57ce6f9db0a9221bc1320d4799d36853f6882f71`. The runtime source for the rebuilt Commercial candidate is `54e0c8317d774d6a9c164d7a39dc216540ce4cdb`. The local verification commit is `eba8e8a940a0e266a745e4f2f02392f9c518d605`.
All five original elapsed soaks completed. Android default-motion performance failed the 20 ms p95 gate. Commercial now uses fair-only dice and AI probability policies.

The first rebuilt Commercial run stopped after 7.3112 elapsed hours, with 26 completed matches. Its process was absent and the log had no terminal receipt. Windows recorded a sleep and wake event shortly after the last heartbeat. The process exit cause is unconfirmed. A one-time Windows task started an independent retry from zero with a temporary wake request.

The rebuilt Commercial PWA triggered a replacement offline run. Latest verdict **FAIL**, 3.1132 of 8 elapsed hours recorded.  The terminal receipt records `locator.click: Timeout 20000ms exceeded.` with 10 completed matches. The Personal workload runs and independent original AI engine soak retain their original scope.

The current suite recorded 274 passing application tests, coverage of statements 94.90%, branches 90.05%, functions 95.84%, lines 96.16%, initial bundles of Personal 493,230 bytes, Commercial 491,500 bytes, 1100 browser layouts and 27 historical workflows.
Fresh authoritative qualification includes 70,000 classic matches, 40,000 expanded matches, 70,000 classic AI tournament matches and 1,800,000 dice rolls. AI gate **PASS**. Persistence gate **PASS**. Local security gate **PASS**.
The original score is **96.30%**. Exact artifact integrity, fresh builds and external dependencies have separate records.

| Target | Decision | Remaining gates |
| --- | --- | --- |
| Internal Web testing | GO |  |
| Internal PWA testing | GO |  |
| Internal Android testing | CONDITIONAL | G12 |
| Public Web beta | NO-GO | G21 |
| Public Web production | NO-GO | G13, G21 |
| Private Personal Android distribution | NO-GO | G12, G14, G15, G16, G19 |
| Public Commercial Android distribution | NO-GO | G12, G14, G15, G16, G19, G21 |
| Google Play distribution | NO-GO | G12, G14, G15, G16, G19, G21 |
| Combined production release | NO-GO | G12, G13, G14, G15, G16, G19, G21 |

[phase-09-r-summary](phase-09-r-summary.json) [28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX](28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md) [33_PRODUCTION_RELEASE_HANDOFF](33_PRODUCTION_RELEASE_HANDOFF.md) [release-manifest](release-manifest.json)
