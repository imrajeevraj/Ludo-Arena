# Phase 10C baseline audit

Phase 10C starts from runtime `b15c7b547a49d8c9b6870643f38b1343ab53aa97` and qualification `bd939ee` on its own local feature branch. Phase 10B recorded 77.60% passing weight and 84.00% coverage. The earlier APKs, manifests and raw receipts were retained. The Phase 10B application log records 307 passing tests. Its UTF-16 encoding caused two generated reports to miss the count. Both reports now link directly to that unchanged log.

| Run | Verdict | Total | Passed | Failed | Skipped | Seconds | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | FAIL | 307 | 306 | 1 | 0 | 130.6 | [Receipt](evidence/baseline/application-receipt.json) |
| candidate | PASS | 310 | 310 | 0 | 0 | 16.4 | [Receipt](evidence/candidate/application-receipt.json) |

[Retained build manifest](../phase-10B-ui-remediation/17_BUILD_MANIFEST.json) / [Retained scorecard](../phase-10B-ui-remediation/15_WEIGHTED_SCORECARD.md)
