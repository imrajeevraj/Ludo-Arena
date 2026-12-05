# Phase 09 baseline reconciliation

The clean starting tree was inspected at `7f487976e4b2df461c1a11549abaa939f7c3663c`. The Phase 09 branch starts at the requested evidence commit `8c961f1b1c1951fc8b2416d6fe837adafe7f62d0`. Both the audited `efbc038009f891fa463a60f184ae7afaa676abb5` commit and production source `e2425d6780145880c70ebb5a2ff6d1b2b18e5353` are ancestors. The later Phase 08 report-link commit stays on its original branch. [Phase 08 dashboard](../phase-08/30_PHASE_08_FINAL_REPORT.md)

| Item | Reconciled Phase 08 finding |
| --- | --- |
| Project estimate | 95.55%, conditional |
| Verified software | 255 tests, 220 layouts, 27 browser workflows, 110,000 regression matches |
| Personal / Commercial initial raw Web bundle | 493.13 / 492.69 kB at a 500 kB budget |
| Android artifacts | Six debug and unsigned release outputs recorded with checksums |
| Host GPU timing | Worst stage p95 116.7 ms, worst scheduler p95 8 ms, frame gate failed |
| Coverage | 91.60% statements, 87.55% branches, 89.37% functions, 93.53% lines |
| Stability | 160 browser offline reloads and one real four-player match per edition under a reduced-motion driver. Elapsed endurance gaps remain. |
| Public release | Production Web and public Android were NO-GO. |

REC-028 is resolved in the evidence-backed scope of production CSP and audited npm dependencies. REC-031 still needs local release automation, protected repository governance, and remote-run evidence. REC-032 is partially resolved. P06-PERF-01 remains open. The prior work supplies emulator recovery and software dispatch evidence. Physical Android, human TalkBack, perceptible audio/haptics and production signing need owner-supplied qualification or access. [Defect register](../defect-register.json) · [Phase 08 matrix](../phase-08/verification-matrix.json) · [Evidence and checksums](../phase-08/android-artifacts.json)

The scorecard carries the original twelve weights. Phase 08's proposed coverage targets were 94% statements, 90% branches, 94% functions and 95% lines. The established CI policy is checked separately. Web security and PWA/update gates are independent of Android frame time and signing. Build artifacts depend on verified source and toolchains. Production Android distribution additionally requires physical acceptance, signing and owner approval. [Scorecard](../phase-08/29_UPDATED_COMPLETION_SCORECARD.md) · [Handoff](../phase-08/31_PHASE_09_HANDOFF.md)

Historical claims are scoped to their evidence. Phase 07E-F full matches used production dice, shipped AI, Reduced Motion and shortened cosmetic bot pauses. Their recordings establish the exercised gameplay and continuity, and the normal-cadence benchmark establishes separate timing observations. The canonical board assets and legacy route versions remain the source of geometry truth. [Phase 06](../phase-06/27_PHASE_06_FINAL_REPORT.md) · [Phase 07](../phase-07/25_PHASE_07_FINAL_REPORT.md) · [Phase 07E-F](../phase-07e-final/12_FINAL_QUALIFICATION_REPORT.md) · [Canonical boards](../board-correction/VERIFICATION.md)
