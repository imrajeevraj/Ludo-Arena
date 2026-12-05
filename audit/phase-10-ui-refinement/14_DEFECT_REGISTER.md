# Defects and disposition

| ID | Platform / mode | Component | Severity / priority | Reproduction and expected behavior | Observed cause | Change and regression check | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 01 | All, 2–8 | Dice and capture haptics | High / P1 | Roll or capture; expect one vibration per event | App and sound milestone both dispatched | Sound milestone owns feedback; verify counted provider calls | Resolved |
| 02 | All, 2–8 | Reduced Motion | Medium / P1 | Roll with Reduced Motion; expect impact | Instant settlement skipped impact | Emit one settle cue when publishing the face; check reduced fixture | Resolved |
| 03 | All, 2–8 | Audio lifecycle | High / P1 | Suspend during roll; expect silence until visible | Fast-forward callbacks could restart suspended audio | Block warm-up and playback while hidden; compare actual oscillator starts and unit regression | Resolved |
| 04 | All, Classic | Traveling token | Medium / P2 | Watch a classic forward or reverse token; expect its number | Overlay passed null at Classic scale | Preserve the number in forward and capture overlays; inspect moving token text | Resolved |
| 05 | All, 2–8 | Dice render cost | Low / P2 | Inspect a cube; expect efficient rendering of 21 pips | 54 nodes plus membership checks per rolling render | Position the 21 visible pips on their grid; verify face layouts and DOM count | Resolved |
| 06 | Android, 4/6/8 | Frame delivery | High / P1 | Play a six-step default-speed move; require p95 ≤20 ms | Measured frame times exceed threshold; precise split between host, app and compositor unresolved | Reduced pip work and profiled each APK. Threshold still exceeded | Open |
| 07 | All, 2–8 | Seat identity | Medium / P2 | Inspect compact default names; expect full text | Names clipped in 103 baseline observations | Wrap name and role in the shared card; repeat all 105 layouts per edition | Resolved |

Findings 01–04 use paired action traces. Finding 05 uses production DOM counts. Finding 06 uses final native profiles. Finding 07 uses paired viewport matrices. Lifecycle timeouts remain qualification failures with unresolved causes. Failed initial measurements remain accessible alongside their reruns.

[Before](evidence/desktop-before/analysis.json) · [After](evidence/desktop-final/analysis.json) · [Layouts](12_RESPONSIVE_LAYOUT_REPORT.md) · [Native performance](11_ANDROID_PERFORMANCE_REPORT.md) · [Lifecycle](13_LIFECYCLE_AND_STRESS_TESTS.md)
