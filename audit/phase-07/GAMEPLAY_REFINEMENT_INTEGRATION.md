# Gameplay refinement integration

Phase 07 starts at `bb0ab33fc402fbf1e35a3506469e1cddf9b51f0c`. The baseline includes the traditional route and move rules, legacy save compatibility, canonical reverse capture travel and separate Android editions. The [gameplay refinement report](../gameplay-refinement/10_FINAL_IMPLEMENTATION_REPORT.md) and [Phase 06 handoff](../phase-06/28_PHASE_07_HANDOFF.md) establish the inherited controls.

## Event sources

| Event | Authoritative source |
| --- | --- |
| Rolls and sixes | `GameEngine.evaluateRoll`, after the dice value becomes authoritative. A saved pending roll is adjudicated from the checkpoint on recovery. |
| Automatic, manual and computer moves | A single committed `GameEngine.move` call, with the actor carried from the existing controller. Automatic moves remain limited to eligible human rolls 1–5. |
| Releases and distance | A move from the yard counts as a release. Other moves use the canonical route progress difference. A captured token's reverse travel adds zero forward steps. |
| Captures and tokens lost | The logical capture batch counts one event per affected opponent token. Reverse animation reads the resulting visual snapshot and carries no accounting callback. |
| Capture, home and six bonuses | The existing turn resolver records one opportunity, with capture, exact home and six evaluated in that order. A used opportunity increments the roll count on the next adjudication. The resolver returns on a finishing player before creating an unusable bonus. |
| Result and ranking | The validated completed checkpoint freezes the ranking, configuration, counters and unique match ID. An atomic ledger transaction acknowledges the result before rewards are shown. |

Route metadata still governs all four direct home-lane entries and the legacy route remains loadable. Replay starts a fresh session using traditional rules and retains the selected local profiles.

The [accounting report](gameplay-accounting-verification.json) links the unit, simulation and runtime evidence. The [idempotency report](match-idempotency-results.json) records the tested interruption points.

## Prior emulator runs

The previous Personal runtime report records initial match startup. Its separate ADB run covered manual six selection, direct home-lane entry and exact home. Its later capture probe observed reverse travel and the recovered accounting totals. Across those records the Personal workflow lacked a single installation-to-recovery invocation covering the two orientations and save compatibility. The previous Commercial invocation recorded its completed workflow. The Phase 07 artifact-specific records and the full Phase 06 native lifecycle matrix have their own qualification scope.

[Prior Personal runtime](../gameplay-refinement/evidence/android/personal-runtime.json) · [ADB assertions](../gameplay-refinement/evidence/android/personal-adb-verification.json) · [Capture probe](../gameplay-refinement/evidence/android/personal-capture-probe.json) · [Prior Commercial runtime](../gameplay-refinement/evidence/android/commercial-runtime.json)
