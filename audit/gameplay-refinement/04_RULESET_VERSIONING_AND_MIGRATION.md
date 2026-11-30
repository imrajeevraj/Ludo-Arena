# Ruleset versioning and migration

New matches persist `configuration.ruleset = traditional-v2` in the existing version-2 envelope. The validator uses the declared route for legal-move and finishing invariants. Valid V1 saves and V2 saves without a ruleset load using `legacy-v1`. Positions, pending dice, captures and rankings keep their original meanings.

New Replay sessions keep the previous players, allowed dice configuration and difficulty, and use traditional rules from their first roll. Commercial flags unmatched asymmetric saves on Home and retains the serialized save until the player confirms replacement. Its separate Android package has separate storage.

Older builds have legacy-only route logic. Use the upgraded build for newly created traditional saves.

[Runtime restoration evidence](gameplay-verification.json)
