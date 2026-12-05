# Animation timing

The QA-only tracer observes input acceptance, dice stage transitions, legal moves, selection, individual hop entries/exits, oscillator starts, capture, Home and turn resolution. Each event has a monotonic timestamp, sequence and action ID. The runner attaches to a development build through its Angular debug component. The optimized application contains no new tracer API. Each UI fixture records the authoritative result and visited route.

| Run | Input to observed rolling frame p50/p95/p99 ms | Milestone to oscillator call p50/p95/p99 ms |
| --- | --- | --- |
| Baseline | 16.4 / 22 / 22 | 0.1 / 0.3 / 0.4 |
| Final | 16.9 / 21.1 / 21.1 | 0.2 / 0.4 / 0.4 |

The input clock starts at the application call. The first rAF observing the rolling DOM ends the measurement. Touch hardware and scanout are outside that interval. The Android pending-roll durability barrier precedes visual presentation. Selected animation durations remain unchanged.

[Raw action timeline](evidence/desktop-final/timeline.json) · [Tracer](../scripts/phase10-trace.mjs)
