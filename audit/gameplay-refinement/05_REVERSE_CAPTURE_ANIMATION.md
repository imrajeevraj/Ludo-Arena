# Reverse capture animation

The app records each target's color, token index and track position before applying the capture. It resolves and checkpoints the turn before placing animated travelers on screen. Android flushes the checkpoint queue before the reverse timeline starts. The shared frame scheduler interpolates each token back through its own track positions. Only the final leg moves from release square to yard.

The default timeline uses a 95 ms reaction, 26 ms per reverse cell and 110 ms for the yard landing. Multiple travelers share one timeline. Token identity hides the corresponding static sprite until it reaches its original slot. Reduced motion can settle immediately, and a background transition clears the presentation. The captured board and bonus turn survive a force-stop.

[Benchmark and capture evidence](capture-animation-verification.json) ? [Baseline recording](evidence/recordings/web-before-direct-capture.mp4) ? [Android recording](evidence/recordings/android-personal-reverse-capture.mp4)
