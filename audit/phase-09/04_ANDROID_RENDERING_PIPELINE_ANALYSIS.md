# Android rendering pipeline analysis

The three focused CPU recordings captured 33, 39, 34 samples in the feedback play stack. The first-roll activation is a candidate for further isolation. V8 sampling and host descheduling affect stack attribution. Browser metrics include JavaScript and layout counters. Compositor, GPU raster, texture upload and physical-device frame stats still need measurement.

The Relaxed six-player fixture recorded 40 to 27 layout calls and 84 to 175 style recalculations. CDP counts cover the full fixture. Frame intervals include browser and emulator scheduling, and scheduler timing covers the instrumented callbacks. A compositor trace can account for the remaining time. [Bottleneck register](rendering-bottlenecks.json) · [Observed intervals](frame-timing-results.json)
