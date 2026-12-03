# Production release authorization handoff

Web, PWA, Personal Android and Commercial Android are NO-GO. The Phase 09 local branch carries the audited workflow changes and candidate evidence. Public distribution remains subject to approval after applicable gates pass.

1. Engineering closes the measured frame-time gaps and finishes elapsed stability and optimized APK qualification. Preserve historical thresholds, default quality and both edition boundaries.
2. The repository owner enables and verifies required GitHub checks on the protected branch, validates the first remote runs and configures reviewer restrictions for the release-candidate environment.
3. SMVM Software QA supplies representative Android hardware and verifies TalkBack, audio, haptics, frame behavior and installer upgrade across both editions.
4. SMVM Software identifies the authorized APK and Play upload credentials, assigns the authorized versions and approves final edition-specific releases.
5. The Web release owner verifies HTTPS origins, security headers, update/cache behavior and rollback before any separately approved publication.

[Release gates](32_PRODUCTION_RELEASE_GATE_MATRIX.md) · [Unsigned artifact inventory](22_ANDROID_ARTIFACT_VERIFICATION.md) · [Required evidence and owners](qualification-blockers.json)
