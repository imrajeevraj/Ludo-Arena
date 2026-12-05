# Candidate performance comparison

| Worst observed stage | Phase 08 QA APK | Phase 09 QA APK | Requirement |
| --- | ---: | ---: | ---: |
| Frame interval p95 | 233.4 ms | 550.0 ms | 20 ms |
| Scheduler work p95 | 13.1 ms | 12.6 ms | 4 ms |

| Relaxed, High quality | Phase 08 dice | Phase 08 six-step | Phase 09 dice | Phase 09 six-step |
| --- | ---: | ---: | ---: | ---: |
| 4 players | 66.6 ms | 66.7 ms | 33.4 ms | 33.4 ms |
| 6 players | 66.7 ms | 83.3 ms | 33.4 ms | 33.4 ms |
| 8 players | 66.7 ms | 66.7 ms | 50.1 ms | 50.0 ms |

The observed gap remains a release blocker with status FAIL. The largest candidate p95 came from the forward stage of the 8-player home fixture, with 7 observed frame intervals. Both profiles use Commercial QA APKs and the host GPU. The candidate APK digest matches the optimized build. These are emulator measurements with controlled dice and variation in host scheduling. [Per-stage evidence](frame-timing-results.json) · [Runtime payload comparison](evidence/artifacts/runtime-comparison.json)
