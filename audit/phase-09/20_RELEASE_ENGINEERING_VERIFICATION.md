# Release engineering verification

Local verification covered the PowerShell-compatible npm test alias, the coverage-gate parser, version consistency, four actionlint-validated workflows, Web/PWA archive generation and Android native builds and checks. The remote workflows and branch protection settings require repository owner verification. [CI evidence](ci-cd-verification.json) · [Governance files](../../CHANGELOG.md)

The package manifests record checkout `dd0686d920fae75064a126aecfb6975325a7c0f4` and agree on a clean checkout (True). These artifacts used Node v20.20.0. The Node 22 Web rebuild reproduced the archived precache hashes for both editions. The runtime comparison records changes in the optimized payloads. [Web and PWA artifacts](web-artifacts.json) · [Android artifacts](android-artifacts.json) · [Node 22 reproduction](evidence/artifacts/web-node22-reproduction.json) · [Runtime payload comparison](evidence/artifacts/runtime-comparison.json)
