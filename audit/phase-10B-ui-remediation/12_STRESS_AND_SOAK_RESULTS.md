# Stress and soak results

The upgrade test installs the retained Phase 10 APK, creates a match and Career profile, installs the exact Phase 10B APK over it and checks the saved records after repeated foreground transitions. Native full matches use the normal offline controls with Reduced Motion. The Phase 09-R eight-hour release gate has a separate exact-candidate requirement and retains its failure.

The first seven-seat Commercial Web soak reached twelve minutes and recorded eleven save-and-resume cycles. The second ran twenty minutes with eighteen save-and-resume cycles and reached 1,430 observed rolls at the last heartbeat. Both finished the elapsed interval with zero completed matches. The bounded completion run starts a new mixed human and computer table, requires at least twenty minutes and can continue to thirty-five minutes while a full result remains outstanding.

| Edition | Verdict | Saved match | Career | Foreground cycles | Receipt |
| --- | --- | --- | --- | --- | --- |
| personal | PASS | True | True | 200 | native-final/android/personal-phase09-upgrade.json |
| commercial | PASS | True | True | 200 | native-final/android/commercial-phase09-upgrade.json |

| Edition | Seats | Verdict | Rolls | Moves | Captures | Ranks | Elapsed s | Receipt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| commercial | 2 | PASS | 164 | 133 | 1 | 2 | 32.2 | [Receipt](evidence/native-matches/commercial-2.json) |
| commercial | 7 | PASS | 1474 | 1204 | 26 | 7 | 536.0 | [Receipt](evidence/native-matches/commercial-7.json) |
| commercial | 8 | PASS | 1654 | 1359 | 26 | 8 | 674.5 | [Receipt](evidence/native-matches/commercial-8.json) |
| personal | 2 | PASS | 144 | 108 | 0 | 2 | 34.0 | [Receipt](evidence/native-matches/personal-2.json) |
| personal | 7 | PASS | 1392 | 1164 | 20 | 7 | 525.1 | [Receipt](evidence/native-matches/personal-7.json) |
| personal | 8 | PASS | 2129 | 1722 | 43 | 8 | 924.2 | [Receipt](evidence/native-matches/personal-8.json) |

| Edition | Verdict | Elapsed s | Completed matches | Save / resume | Receipt |
| --- | --- | --- | --- | --- | --- |
| commercial | PASS | 1717 | 1 | 26 | [commercial-expanded-completion-soak.ndjson](evidence/commercial-expanded-completion-soak.ndjson) |
| commercial | FAIL | 1200 | 0 | 18 | [commercial-expanded-rerun-soak.ndjson](evidence/commercial-expanded-rerun-soak.ndjson) |
| commercial | FAIL | 720 | 0 | 11 | [commercial-expanded-soak.ndjson](evidence/commercial-expanded-soak.ndjson) |
| personal | PASS | 300 | 3 | 4 | [personal-classic-soak.ndjson](evidence/personal-classic-soak.ndjson) |

The Android memory samples cover the application process during play. WebView renderer allocations and host retention need separate long-duration measurement.

| Application ID | PID | Samples | Minimum PSS KiB | Maximum PSS KiB |
| --- | --- | --- | --- | --- |
| com.smvmsoftware.ludoarena | 2750 | 5 | 104809 | 112758 |
| com.smvmsoftware.ludoarena | 9118 | 15 | 105012 | 116902 |
| com.smvmsoftware.ludoarena.commercial | 17284 | 1 | 105436 | 105436 |
| com.smvmsoftware.ludoarena.commercial | 18088 | 9 | 103207 | 114692 |
| com.smvmsoftware.ludoarena.commercial | 23865 | 11 | 106199 | 116156 |

[Authoritative prior gate](../phase-09-r/28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md)
