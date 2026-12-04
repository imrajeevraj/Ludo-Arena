# Gameplay sound synchronization

The Web Audio graph synthesizes its cues, eliminating asset download and decode from the gameplay path. Gesture warm-up prepares the context. SFX use a gain bus and compressor, with independent master, music and mute controls. Volume settings include 0–300% gameplay gain. Dice probability and presentation synthesis remain independent.

| Event | Cue behavior |
| --- | --- |
| Button and session actions | ui-tap on supported actions |
| Dice | One activation, stage-driven tumble ticks and one impact. Reduced Motion emits activation and impact. |
| Token release and forward motion | Per-hop takeoff and landing. The last safe-star, Home-entry or Home cue replaces the ordinary landing sound. |
| Capture and return | One capture chord and one reverse cue for the returning group. The existing design has no dedicated yard-arrival sample. |
| Bonus, next turn and finish | extra-turn, turn-notify, Home and victory. An intermediate podium has a rank notification. |
| Legacy aliases | roll and move use activation and landing voices. |

The final desktop trace paired 50 voiced landing and impact callbacks with oscillator starts. Internal error p50 / p95 / p99 measured 0.2 / 0.4 / 0.4 ms. Missing cues numbered 0, duplicates 0. Decoded peak was 0.651 full scale across 3,346,560 sample values with 0 full-scale samples. These are software measurements. Speaker and physical display alignment remain unverified.

[Trace and decoded mix statistics](evidence/desktop-final/analysis.json) · [Software audio recording](evidence/desktop-final/game-mix.webm) · [Gain and persistence tests](evidence/workflows/browser-workflow-report.json)


## Android audio tracks

The baseline Android six-step trace recorded two native roll impacts and two dice landing impacts. On both final APKs each animated six-step fixture dispatched one light impact and one medium impact before the first hop. These are native bridge calls captured on the emulator.

The emulator captured VP9 video and Vorbis audio for both APKs. The Personal recording contained a measurable signal and no decoded full-scale samples. Commercial software oscillator starts were observed directly in the WebView, but the captured track remained below the analysis threshold. The recordings therefore establish gameplay and a limited Personal software output sample. Physical speaker alignment and Commercial recorded loudness remain unverified.

[Personal Android gameplay](evidence/native-ui/personal-gameplay.webm) · [Commercial Android gameplay](evidence/native-ui/commercial-gameplay.webm) · [Decoded streams](evidence/native-ui/media-analysis.json) · [Commercial WebView oscillator trace](evidence/native-trace-commercial.json)
