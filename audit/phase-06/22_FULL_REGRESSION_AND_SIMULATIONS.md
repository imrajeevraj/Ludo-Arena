# Regression and simulations

All 67 Angular suites and 205 tests passed, including the 186 baseline tests. App and spec TypeScript compilations passed. Global coverage reached 94.86% statements, 90.42% branches, 94.79% functions and 95.97% lines. File-level measurements and shortfalls are in evidence/coverage/platform-coverage.json. Platform TypeScript line coverage reached 96.21%. The native storage adapter reached 99.51% lines and 95.83% branches. The migrator reached 100% across all four measures. Java tests run through Gradle. Vitest does not measure Java execution.

The historical runner completed 1,800,000 dice rolls, 70,000 matches, 52,079 differential states and 188,029 persistence round trips. It recorded zero stalled matches, illegal moves, differential mismatches and failed round trips. The animation run checked 50,000 paths and 36 orientation transitions. The sampled round-trip count can vary between runs. The workload and failure counts are retained in evidence/simulations.

One earlier contention run exceeded the Medium AI latency threshold while other build workers were running. The final full run passed the original threshold. Both results are retained.
