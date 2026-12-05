# Phase 10 baseline

The input is the working tree above commit 148d025. It already contains local gameplay, branding, setup and audio changes. Fresh optimized and instrumented builds preceded remediation. The 15-case desktop trace recorded real animation callbacks, engine decisions, Web Audio oscillator starts and platform feedback calls; its WebM gameplay recording is silent and the separate game-mix file contains software audio. The native six-seat run used a fresh debug build from this tree on a temporary Android API 36 emulator.

| ID | Priority | Severity | Reproduction and pre-fix evidence |
| --- | --- | --- | --- |
| UI10-01 | P1 | High | A standard roll dispatched DICE_ROLL and DICE_LANDING twice each. App and sound handlers both called the same haptic provider. See desktop-before/timeline.json. |
| UI10-02 | P1 | Medium | With Reduced Motion enabled the authoritative die settled immediately and omitted its impact cue. See action reduced. |
| UI10-03 | P1 | High | Background suspension cancels voices, then the coordinator finishes outstanding animation segments. Their sound callbacks can resume the just-suspended context. Exercise with the background fixture. |
| UI10-04 | P2 | Medium | The classic moving and captured overlays explicitly clear the token number at the classic scale. Inspect the moving overlay during forward-1. |
| UI10-05 | P2 | Low | Each die creates 54 pip nodes although only 21 are visible. Every rolling render checks all 54 against a pip array. Inspect each of six face elements. |
| UI10-06 | P1 | High | Android six-seat default-speed forward and dice p95 exceed 20 ms. See android-before and native baseline build log. |
