# Extended soak test report

The required elapsed workloads reached their durations on the exact Phase 09 optimized runtime. The AI clock reports completed batches. The native soak ran on the Personal emulator.

| Mode | Required hours | Elapsed hours | Verdict | Run |
| --- | --- | --- | --- | --- |
| ai | 8 | 8.0068 | PASS | [raw run](evidence/soak-tests/candidate-ai.ndjson) |
| lifecycle | 4 | 4.0000 | PASS | [raw run](evidence/soak-tests/candidate-lifecycle.ndjson) |
| offline | 8 | 8.0000 | PASS | [raw run](evidence/soak-tests/candidate-offline-durable-retry.ndjson) |
| online | 8 | 8.0000 | PASS | [raw run](evidence/soak-tests/candidate-online.ndjson) |
| android | 8 | 8.0003 | PASS | [raw run](evidence/soak-tests/native-personal.ndjson) |

The original offline attempt stopped at a contradictory checkpoint ranking. The harness now waits for the durable ranking checkpoint and the full retry completed. The original failed run is retained.

The first rebuilt Commercial run stopped after 7.3112 elapsed hours, with 26 completed matches. Its process was absent and the log had no terminal receipt. Windows recorded a sleep and wake event shortly after the last heartbeat. The process exit cause is unconfirmed. A one-time Windows task starts the continuous retry from zero and requests system wakefulness only during that run.

The rebuilt Commercial PWA triggered a replacement offline run. Latest verdict **IN PROGRESS**, 0.0296 of 8 elapsed hours recorded. The earliest scheduled completion is 2026-12-04T19:01:46.124401+05:30. The Personal workload runs and independent original AI engine soak retain their original scope.

The original elapsed receipts retain the recorded roll, capture, replay and recovery counts. Aggregate moves and original per-process memory histories were unavailable. The independent Commercial retry records completed-match moves. The memory report keeps the host samples for the two Commercial attempts separate.

[soak-test-register](soak-test-register.json) [soak-test-results](soak-test-results.json) [candidate-offline](evidence/soak-tests/candidate-offline.ndjson)
