# Full application test results

| Run | Verdict | Total | Passed | Failed | Skipped | Seconds | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| baseline | FAIL | 307 | 306 | 1 | 0 | 130.6 | [Receipt](evidence/baseline/application-receipt.json) |
| candidate | PASS | 310 | 310 | 0 | 0 | 16.4 | [Receipt](evidence/candidate/application-receipt.json) |

The final Vitest run covers application, integration and deterministic regression tests across 83 files. Coverage is 94.64% statements, 90.17% branches, 95.07% functions and 96.13% lines. The app and spec TypeScript checks passed. The release script suite passed all three tests. [Application coverage log](evidence/candidate/application-vitest.log) / [TypeScript receipt](evidence/candidate/typecheck.log) / [Release script receipt](evidence/candidate/release-tests.log)

The separate engine simulation finished 700 matches across two through eight seats. [Engine simulation receipt](evidence/candidate/engine-matches.json)

| Run | Verdict | Evidence |
| --- | --- | --- |
| runtime-commercial | PASS | [Receipt](evidence/candidate/runtime-commercial.json) |
| runtime-personal | PASS | [Receipt](evidence/candidate/runtime-personal.json) |
