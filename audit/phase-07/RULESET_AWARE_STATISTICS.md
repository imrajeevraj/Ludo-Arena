# Ruleset-aware statistics

A completed record preserves the edition, ruleset ID, probability mode and preset, custom percentages when applicable, opponent type or AI difficulty, completion time and final rankings. Local history keeps the most recent 100 records. Guest seats use a generic label in Career and earn zero XP.

Profile analytics partition by route, probability mode and opponent category. Personal Edition has separate Classic, Mild, Strong and Custom buckets. Custom records preserve the applied percentages on each result. A Custom aggregate can include several custom probability distributions. Distance remains within its route partition. Shared career totals include wins, matches, captures and finishes.

Legacy checkpoints use their version-defined route. If a legacy active checkpoint has no accounting fields, exact historical roll and movement details stay unknown when it completes. Supported terminal counts and ranking remain usable. Completed checkpoints from before Phase 07 remain readable and replayable. Phase 07 creates career history when an eligible match completes.

The ledger accepts schema v1 when complete historical match IDs can seed the receipt set. It validates and preserves the original record configuration. Unknown versions, incomplete migration inputs and foreign-edition payloads fail without a rewrite.

## Progression rules used for this continuation

A profiled seat receives 20 XP for the match, 30 for winning, five per finished token, and two per capture up to ten captures. Levels follow `1 + floor(sqrt(XP / 100))`. The six achievements cover first match, first victory, Classic victory against Hard AI, ten captures, level five and a fully tracked victory with zero tokens lost. Recorded AI difficulty reflects the completed match configuration.

These progression values were selected for this continuation based on the available handoff. The separately referenced Phase 07 master prompt is absent from the supplied materials. The calculator uses only recorded results and changes only local progression.

[Ruleset compatibility evidence](ruleset-compatibility.json)
