# Statistical integrity

Rolls and moves come from the logical engine. Motion, interpolation, capture travelers and repeated winner rendering cannot increase these totals. Bonus opportunities are counted separately from a subsequent accepted roll. Final ranking and actual tokens finished are recorded independently. Abandoned boards have no terminal result.

The archive validates safe integers, the sum of rank buckets, wins matching the first-place bucket, tracked matches bounded by total matches and streak bounds. Non-wins derive from completed matches minus wins. Profiles without matches use an em dash for unavailable rate and rank.

The bulk workload uses seeded results from complete engine simulations, then reuses those results with distinct IDs as synthetic accounting fixtures. Independent totals cover moves, rolls, captures, actual finishes, rank distributions, streaks, XP and movement distance within each ruleset partition.

[Bulk statistical results](statistical-verification.json) · [Authoritative event integration](../GAMEPLAY_REFINEMENT_INTEGRATION.md)
