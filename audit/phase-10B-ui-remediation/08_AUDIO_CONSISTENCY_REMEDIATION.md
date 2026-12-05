# Audio consistency remediation

The earlier roll played a tick when a frame crossed a third of the tumble stage. Late frames could cross multiple boundaries and produce fewer ticks. A single 120 ms sweep now sounds at the first rendered tumble update. A completely skipped tumble emits no delayed sweep. Impact uses the existing settlement event. The cue definitions share one scheduling path with their previous pitches, envelopes, relative gains and chord offsets. Restart fades sounding voices for 10 ms and drops unsounded notes. Backgrounding also cuts short any fading voice before suspension.

| Platform | Run | Samples | Sweep count per roll and frequency |
| --- | --- | --- | --- |
| Android Personal | baseline | 6 | {3: 6} |
| Android Personal | final | 6 | {1: 6} |
| Android Commercial | baseline | 6 | {3: 6} |
| Android Commercial | final | 6 | {1: 6} |
| PWA Personal | baseline | 12 | {0: 12} |
| PWA Personal | final | 12 | {0: 12} |
| PWA Personal | standalone | 12 | {0: 12} |
| PWA Personal | gain | 12 | {0: 12} |
| PWA Commercial | baseline | 12 | {0: 12} |
| PWA Commercial | final | 12 | {0: 12} |
| PWA Commercial | standalone | 12 | {0: 12} |
| PWA Commercial | gain | 12 | {0: 12} |

[Phase 10 audio baseline](../phase-10-ui-refinement/08_AUDIO_SYNCHRONIZATION_AUDIT.md) / [Tests](13_REGRESSION_TEST_RESULTS.md)
