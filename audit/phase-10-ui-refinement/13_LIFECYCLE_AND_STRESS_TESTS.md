# Lifecycle and stress

| Edition | Saved match | Career | Initial cycles | Initial verdict | ActivityManager rerun / cycles |
| --- | --- | --- | --- | --- | --- |
| personal | True | True | 183 | FAIL | PASS / 200 |
| commercial | True | True | 200 | PASS | — |

| Test | Result | Elapsed seconds | Completed matches | Save/resume |
| --- | --- | --- | --- | --- |
| commercial-two-player-offline.ndjson | PASS | 600 | 6 | 9 |
| personal-two-player-offline.ndjson | PASS | 600 | 6 | 9 |
| phase10-commercial-offline.ndjson | FAIL | 240 | 0 | 3 |
| phase10-personal-offline.ndjson | FAIL | 240 | 0 | 3 |

The initial Personal native run timed out waiting for the foreground activity at cycle 184. Match and Career data survived upgrade. Commercial completed all 200 cycles. A second Personal attempt recorded 72 cycles before another activity timeout. The Personal rerun using confirmed ActivityManager Home and launch transitions completed all 200 cycles. The same APK and saved session were checked independently. Each attempt retains its own receipt. The initial four-minute offline runs ended before the six- or eight-player match completed. The earlier Phase 09-R eight-hour gate has its own exact candidate and remains failed.

[Initial Personal](evidence/native-final/android/personal-phase09-upgrade.json) · [Commercial](evidence/native-final/android/commercial-phase09-upgrade.json) · [Offline cold startup and update](evidence/runtime-personal.json)

[Personal ActivityManager rerun](evidence/lifecycle-activity-manager/android/personal-phase09-upgrade.json) · [Second Personal attempt](evidence/lifecycle-rerun/android/personal-phase09-upgrade.json)

## Complete Android matches

The first attempt slowed to 15 rolls in the opening two-seat game and stopped. A fresh read-only emulator boot began an independent campaign. Every match checked the APK digest, airplane mode, empty starting track, complete rankings and stable process identity. The automated player chose the first available move and used the normal controls with Reduced Motion enabled.

| Edition | Seats | Verdict | Rolls | Moves | Elapsed ms |
| --- | --- | --- | --- | --- | --- |
| commercial | 2 | PASS | 149 | 128 | 19306 |
| commercial | 5 | PASS | 742 | 584 | 85368 |
| commercial | 7 | PASS | 1430 | 1135 | 190734 |
| personal | 2 | PASS | 166 | 117 | 31119 |
| personal | 5 | PASS | 902 | 713 | 106081 |
| personal | 7 | PASS | 1340 | 1112 | 180567 |

[Match receipts](evidence/native-matches) / [Interrupted checkpoint](evidence/native-match-interrupted.json)
