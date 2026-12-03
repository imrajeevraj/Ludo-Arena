# Release rollback and recovery plan

Before authorized deployment, preserve and rehash the previous accepted artifact, deployment headers, manifest, cache namespace, app IDs and signing fingerprints. Record the triggering gate and failed version.

For Web/PWA, restore the previous immutable content and matching headers atomically at the approved edition origin. Keep a consistent script and cache manifest, verify service-worker update and offline cold launch, and exercise a previously persisted checkpoint before reopening traffic.

For Android, stop or pause the affected track under owner control. Record impacted versions, protect checkpoint bytes and use an owner-signed corrective package with permitted increasing Play version code. Validate in-place upgrade and Career compatibility before the rollout restarts. Confirm reporting and support communication in the approved channel.

[Candidate provenance](release-manifest.json) [PWA update test](pwa-verification-results.json) [Persistence tests](persistence-integrity-results.json)
