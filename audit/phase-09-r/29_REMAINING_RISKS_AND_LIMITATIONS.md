# Remaining risks and limitations

- G02 Historical regression suite is **IN PROGRESS**. Vitest, authoritative simulations, browser and native E2E receipts.
- G12 Android performance is **FAIL**. Untraced WebView rAF, native FrameTimeline and control experiment.
- G13 Extended soak testing is **IN PROGRESS**. Reconcile monotonic elapsed receipts and per-edition artifact provenance.
- G14 Physical-device qualification is **BLOCKED**. ADB inventory and device-tier protocol.
- G15 Human TalkBack qualification is **BLOCKED**. Manual protocol and separate browser accessibility evidence.
- G16 Hardware feedback is **BLOCKED**. Physical sensory verification protocol.
- G19 Production signing is **BLOCKED**. Android SDK signature verification and required key availability.
- G21 Remote release readiness is **BLOCKED**. Read-only Git references and GitHub API from current access.

Physical compositor timing, thermal behavior, real audio and haptics, and human screen-reader behavior require devices and an operator. Release hosting, production signing and remote governance require owner-controlled systems.
The Windows-hosted emulator exhibits slow idle timing and combined compositor/app deadlines. Native performance cannot be inferred for untested physical tiers.

[Release blockers](01_OUTSTANDING_RELEASE_BLOCKERS.md) [Release gate matrix](release-gate-matrix.json)
