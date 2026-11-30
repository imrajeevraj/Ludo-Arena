# Schema and edition compatibility

Board V1 migrates to the existing V2 checkpoint. Optional Career fields retain compatibility with older V2 files, including profile-free matches. Legacy rules survive the active checkpoint. Replay starts a new traditional match. Detailed roll and movement totals are unknown if an older save lacks per-seat accounting. Future or malformed data is handled by the existing game-save validation paths.

The Career ledger accepts V1 only when its receipt history is complete. Its existing V2 format supports optional avatar, streak, policy and privacy markers. It validates profile ranks, counters, edition and odds partitions before use. Prior records keep their participants, rewards and rule classifications.

Personal and Commercial have separate application IDs and files on Android. Their Web/PWA deployments use dedicated origins to separate both active board storage and service-worker scope. IndexedDB names also include the edition. A shared-origin deployment is outside the supported policy. The application rejects legitimately tagged foreign-edition saves and preserves valid Personal asymmetric saves presented to Commercial.

[Edition isolation results](edition-isolation-verification.json) · [Prior ruleset compatibility](../ruleset-compatibility.json)
