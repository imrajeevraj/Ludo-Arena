# Dice latency root cause

Phase 10B published a depressed die before the native write and invoked the actual rotation after it. Phase 10C starts a short result-independent twist and keeps the previous face in the presentation state. The guarded timeline inherits the latest transform. On write failure the uncommitted result stays hidden, and another attempt reuses the stored pending draw. The playback tests hold the write explicitly to test that boundary independent of host timers.

The probes record trusted event timestamps, handler entry, disabled state, sampled rotations, bridge writes, settlement and whether move controls or automatic movement are available at settlement. RequestAnimationFrame samples show DOM and frame cadence. Physical display and compositor timing require separate evidence.

Six-seat Personal screenshots captured while JavaScript waited for the write acknowledgment show the previous face upright on the retained build and rotated on the candidate. Both images preserve the previous face and withhold the committed six. [Retained screenshot](evidence/window-verified/screenshots/baseline/android/personal-pending-roll-preview.png) / [Candidate screenshot](evidence/window-verified/screenshots/candidate/android/personal-pending-roll-preview.png)

[Benchmarks and raw samples](11_BEFORE_AFTER_BENCHMARKS.md)
