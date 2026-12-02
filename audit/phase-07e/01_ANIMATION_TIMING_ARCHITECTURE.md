# Animation timing architecture

Milestone A introduced persisted Fast, Normal, Relaxed and Cinematic preferences. The dice, forward movement, capture return and celebration each take a timing snapshot when they start. Reduced motion overrides travel while retaining a brief visual acknowledgement.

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

The table shows source-configured timings. Device observations are in the timing JSON and are sensitive to frame scheduling. [Timing snapshots and measured samples](animation-timing.json)
