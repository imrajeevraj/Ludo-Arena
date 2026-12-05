# Persistence and schema migration

The optional versioned board fields extend V2. Legacy untagged saves continue to resolve to the square board and their original ruleset. Typed validation rejects unknown version or capacity, invalid positions and radial terminal rankings with anything other than one defeated seat. Per-seat bot skills also survive serialization.

10,000 expanded matches exercised 110,000 checkpoint round trips. Native and browser checks independently cover restoring active and final state. [Checkpoint verification](persistence-verification.json)
