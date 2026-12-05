# Remaining defects and fixes

| Finding | Severity | Area | Baseline finding | Implementation | Verification |
| --- | --- | --- | --- | --- | --- |
| 10B-01 | High | Native roll feedback | The durable write sat ahead of the first dice transform. | Publish the previous face with a pressed transform immediately. Keep spin and result behind the checkpoint. | Use the paired first-feedback and spin measurements. |
| 10B-02 | High | Installed PWA input | Frozen Phase 10 threshold is 50 ms p95. Both standalone baselines exceeded it. | Publish the first press during roll acceptance. | Score only the trusted-input standalone samples. |
| 10B-03 | High | Android forward frame cadence | Six-seat retained APKs each measured 33.3 ms p95. | Consolidate player-dice rendering and remove overlapping motion transitions. | Evaluate the untraced forward stage per APK. |
| 10B-04 | Medium | Uneven tumble sound | Phase 10 recordings had two or three ticks depending on rendered frames. | One deterministic 120 ms sweep during actual tumble. Start and impact retain their milestones. | Compare per-roll tone counts and mocked dropped-frame cadence. |
| 10B-05 | Medium | Audible cancellation | Immediate oscillator disconnect can cut a sounding waveform. | Fade active tones for 10 ms on normal cancellation. Drop scheduled notes and stop immediately on suspension. | Check AudioParam calls and interruption cleanup. |
| 10B-06 | Medium | Home approach motion | Home-entry tokens inherited a CSS transition while their transforms were already interpolated each frame. | Use the same transition-free transform handling as the other frame-driven motion states. | Verify route samples and exact Home positions. |

Release gates account for unresolved performance and physical-device verification. The scorecard distinguishes measured failures from missing evidence.

[Android timings](14_BEFORE_AFTER_BENCHMARKS.md) / [Scorecard](15_WEIGHTED_SCORECARD.md) / [Release gates](18_FINAL_RELEASE_GATE_MATRIX.md)
