# Feature gap analysis

| Area | Observed before qualification | Remediation |
| --- | --- | --- |
| Profile customization | Names and stable IDs persisted | Select an original local avatar independently of board color |
| Dashboard | Basic totals and ruleset partitions existed | Add non-wins, win rate, average rank, counts, win streaks and progression titles |
| History | Profile, date, rule and opponent filters existed | Add result and player-count filters plus individual Personal presets |
| Progression | Six definitions existed | Add match-count, finish-count, streak and multiplayer milestones while preserving existing XP |
| AI milestone | Final difficulty and computer presence could qualify mixed tables | Require a sole human defeating only computer opponents at Hard throughout a Classic match |
| Reset and stale completion | Processed IDs were retained. A delayed unrecorded completion could refill the reset archive. | Confirm each privacy action and persist reset cutoffs in the same transaction boundary |
| Final checkpoint | Archive verification checked identity and then used the earlier callback payload | Read and use the validated durable revision. Protect finalized checkpoints from stale takeover. |
| Memory-only play | A new memory-only completion could remain in an unfulfillable Career queue | Start new memory-only matches without a Career award. Retain protection for durable matches awaiting repair. |
| Text resize | Career grid could overflow during the larger-text workflow | Allow grid tracks and form controls to shrink and wrap |

[Statistical integrity report](03_STATISTICAL_INTEGRITY_REPORT.md) · [Transaction report](04_EXACTLY_ONCE_TRANSACTION_REPORT.md)
