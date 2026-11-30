# Retention and compaction

The detailed archive keeps 100 rows. Diagnostic histories retain 250 entries and are separate from lifetime Career counters. Profile streaks use recording order. Existing records can recover the historical streak when all of that profile’s ranks remain available. Previously compacted careers show when streak tracking began without a full historic record.

Receipts survive compaction, profile deletion and statistical resets. The hard limit is 20,000 receipts per edition archive. At that boundary the archive rejects a new completion and protects its final board checkpoint. Previous receipts remain usable. The maximum accepted input string is 4,000,000 characters. Tests exercise exact history eviction, obsolete completion replay, interrupted compaction, quota failure and retry. The measured capacity example covers its specific IDs and data shape.

[Retention verification](retention-verification.json)
