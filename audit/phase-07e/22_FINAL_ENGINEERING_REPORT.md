# Phase 07E final engineering report

**Implementation and qualification.** The five table sizes are playable. Milestone A was already checked in when this continuation began. The completed expansion includes game rules, AI, responsive board geometry, resume, replay and Career. The build source commit is `1db460fdbd37ad7094947efc092f7e65e71e0228`. Overall acceptance remains **conditional** and public Android distribution remains **NO-GO**.

## Automation and game integrity

250 passing unit tests and 0 failures. 1,800,000 dice rolls, 70,000 matches, 52,079 AI differential states and 182,712 checkpoint round trips passed the traditional regression suite.

| Players | Completed matches | Captures | Exact Home | Checkpoints | AI differential states |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 | 20,000 | 433,311 | 452,524 | 55,000 | 30,000 |
| 8 | 20,000 | 957,737 | 612,889 | 55,000 | 30,000 |

## Timing and AI

| Metric | Normal | Relaxed default |
| --- | ---: | ---: |
| Dice roll | 735 ms | 1104 ms |
| Per-cell hop | 135 ms | 203 ms |
| Six-cell movement | 911 ms | 1369 ms |
| Reverse capture per cell before adaptive cap | 28 ms | 42 ms |
| Capture reaction | 95 ms | 143 ms |
| Capture yard landing | 119 ms | 178 ms |
| Individual Home celebration | 500 ms | 750 ms |
| Rank banner | 1150 ms | 1725 ms |

- **6 players.** 240 fair mixed games. easy 0.2% wins and mean rank 5.30, medium 17.7% wins and mean rank 2.84, hard 32.1% wins and mean rank 2.36.
- **8 players.** 240 fair mixed games. easy 0.2% wins and mean rank 7.02, medium 12.8% wins and mean rank 3.54, hard 24.5% wins and mean rank 2.94.

[Timing and recovery samples](animation-timing.json) · [AI verification](ai-verification.json)

## Web, Android and Career

| Edition | Phase 07-R initial | Phase 07E initial | Classic renderer | Expanded renderer |
| --- | ---: | ---: | ---: | ---: |
| personal | 497.35 | 485.59 | 33.13 | 12.55 |
| commercial | 496.94 | 485.15 | 33.13 | 12.55 |

- **personal.** passed. Completed emulator workflows at these player counts 4, 6, 8. [Runtime evidence](evidence/android/personal-expanded-runtime.json)
- **commercial.** passed. Completed emulator workflows at these player counts 4, 6, 8. [Runtime evidence](evidence/android/commercial-expanded-runtime.json)

[Web layout matrix](responsive-verification.json) · [Android artifacts and SHA-256](android-artifacts.json) · [Career receipt evidence](career-compatibility.json) · [Screenshots](evidence/screenshots/) · [Recordings](evidence/recordings/)

## Remaining qualification

- Physical Android devices and TalkBack
- Android frame p95 target from Phase 06
- Uninterrupted expanded Android matches from yard to terminal
- Production signing and release approvals

The Android checks exposed rounding in the shared animation overlay that suppressed radial Home celebrations. The shared service now retains exact display coordinates, with regression tests in both normal and reduced motion.

The Phase 07-R handoff remains valid for its qualified scope. Phase 08 has not started. [Weighted scorecard](21_UPDATED_COMPLETION_SCORECARD.md)
