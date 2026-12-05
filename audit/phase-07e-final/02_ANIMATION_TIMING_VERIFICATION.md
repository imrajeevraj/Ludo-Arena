# Animation timing verification

Fast, Normal, Relaxed and Cinematic use the existing scheduler at device frame cadence. Reduced Motion bypasses animated travel while preserving the committed move. The Normal preset provides a same-build original-cadence comparison. Native dice DOM intervals include pending checkpoint work.

Configured dice roll time changes from 735 ms in Normal to 1,104 ms in Relaxed. Six-player measurements changed from 1,015 to 1,296 ms for dice, 952 to 1,385 ms for six forward steps, 1,670 to 2,491 ms for a single reverse capture.

| Preset and scenario | Dice DOM duration | Forward duration | Reverse duration |
| --- | ---: | ---: | ---: |
| fast six-step | 713.9 ms | 745 ms | — |
| normal six-step | 1,014.6 ms | 951.8 ms | — |
| relaxed six-step | 1,295.7 ms | 1,385.2 ms | — |
| cinematic six-step | 1,680.5 ms | 1,841.9 ms | — |
| reduced six-step | 132.1 ms | — | — |
| relaxed reverse | 1,257.7 ms | 412.4 ms | 2,490.6 ms |
| normal reverse | 943.5 ms | 264 ms | 1,669.5 ms |

The six-player dice scheduler span measured 752 ms in Normal and 1,120 ms in Relaxed, a ratio of 1.49×. The native probe observed Web Audio scheduling and Capacitor haptic dispatch. Native sound output and physical tactile timing remain open. [Timing configuration and measured durations](animation-timing.json)
