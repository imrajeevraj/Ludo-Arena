# Stress and recovery

The durability test holds the pending write, checks that the visible face remains private, and restores the exact committed face after recreating the app. A separate test fails the native write and attempts the same roll twice. The longer historical eight-hour gate remains open.

The first emulator recovery assertion expected a roll to increment the counter at token selection. The engine increments that counter when the turn resolves. The recheck verifies the exact selected face with the counter still at zero, then commits one move and verifies one accounted roll. The earlier receipts preserve the upgrade and foreground observations.

| Edition | Verdict | Elapsed seconds | Completed matches | Save / resume | Receipt |
| --- | --- | --- | --- | --- | --- |
| commercial | PASS | 300.1 | 3 | 4 | [Receipt](evidence/candidate/commercial-soak.ndjson) |
| personal | PASS | 300.0 | 3 | 4 | [Receipt](evidence/candidate/personal-soak.ndjson) |

| Edition | Verdict | Saved match and Career | Foreground cycles | Recovered rolls | Recovered moves | Receipt |
| --- | --- | --- | --- | --- | --- | --- |
| personal | PASS | True | 200 | 1 | 1 | [Recheck](evidence/candidate/recovery-recheck/android/personal-phase09-upgrade.json) |
| commercial | PASS | True | 200 | 1 | 1 | [Recheck](evidence/candidate/recovery-recheck/android/commercial-phase09-upgrade.json) |

| Run | Verdict | Evidence |
| --- | --- | --- |
| commercial-phase09-upgrade | FAIL | [Receipt](evidence/candidate/android/commercial-phase09-upgrade.json) |
| personal-phase09-upgrade | FAIL | [Receipt](evidence/candidate/android/personal-phase09-upgrade.json) |
