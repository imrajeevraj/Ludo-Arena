# Baseline reconciliation

The delivered Phase 07 source and evidence were working-tree changes over gameplay refinement commit `bb0ab33fc402fbf1e35a3506469e1cddf9b51f0c`. They were preserved before remediation as source commit `1e960da9418815125bdd25347b8defc0f2ef545d` and evidence commit `c28f62184415ea0d65f616b165b98e0294b1ee7a`. The latter is the baseline of `feature/phase-07-final-qualification`. Previously exported APKs retain their original worktree provenance.

Node 20.20.0 and npm 11.12.1 were used. The direct `npm ci` hit an esbuild executable held by an existing Angular dev server. An isolated `npm ci` using the same package files installed 572 packages. The workspace dependencies were restored with the locked executable retained after comparing its SHA-256. The server stayed running. The install reported 16 moderate dependency advisories. REC-028 remains open.

Fresh baseline tests passed 228 assertions in 69 files. Coverage was 92.67% statements, 88.34% branches, 90.57% functions and 94.55% lines. Personal and Commercial built at 496.23 kB and 495.82 kB initial size.

[Before and after metrics](before-after-metrics.json) · [Earlier Android artifacts](../evidence/android-artifacts/artifacts.json) · [Master defect register](../../defect-register.json)
