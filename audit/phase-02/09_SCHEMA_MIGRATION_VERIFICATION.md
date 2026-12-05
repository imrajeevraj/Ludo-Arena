# 09 — Deterministic V1 to V2 Schema Migration Verification (`P02.7`)

- **Work Package:** `P02.7 — Version 2 Save Schema and Migration Engine`
- **Implemented Modules:**
  - `src/app/core/persistence/game-save-migrator.ts` (`detectSchemaVersion`, `migratePersistedGame`, `LEGACY_V1_DEFAULT_TIMESTAMP = 1700000000000`)
  - `src/app/core/services/game-persistence.service.ts` (`migrateAndPersist`, `loadValidatedSession`)
- **Verification Evidence:**
  - `src/app/core/persistence/game-save-migrator.spec.ts`
  - `audit/phase-02/migration-verification.json`
  - `audit/phase-02/evidence/migration/migration-matrix-results.json`
  - `audit/phase-02/evidence/tests/browser-e2e-verification.json` (`Workflow 4`)

---

## 1. Migration Pipeline Architecture (`P02.7 §2`)

```mermaid
flowchart TD
  Raw["Read raw ludo-arena-save string"] --> Parse["Safe JSON.parse (catch -> CORRUPT_DISCARDED)"]
  Parse --> Detect["detectSchemaVersion (Prototype scan + integer version check)"]
  Detect -->|"version > 2"| Future["UNSUPPORTED_VERSION (Preserve raw data untouched!)"]
  Detect -->|"version === 2"| ValV2["validatePersistedGameV2 -> SUCCESS or INVALID_DATA"]
  Detect -->|"version === 1"| ValV1["validatePersistedGameV1 (Full Phase 01 invariants)"]
  ValV1 -->|"Invalid V1"| Reject["INVALID_DATA -> Discard corrupt save safely"]
  ValV1 -->|"Valid V1"| Transform["migratePersistedGame: Twin-seed FNV-1a sessionId, truncate history <= 250, derive stats & MatchConfiguration"]
  Transform --> VerifyV2["validatePersistedGameV2(candidateV2)"]
  VerifyV2 --> Persist["Persist V2 via ResilientStorageAdapter"]
  Persist -->|"Durable write ok"| Hydrate["SUCCESS (durable: true) -> Atomic Engine & Store Hydration"]
  Persist -->|"QuotaExceeded / Write error"| MemFallback["STORAGE_FAILED -> Keep V1 intact in localStorage; hydrate V2 in memory (durable: false)"]
```

---

## 2. Deterministic Session Identity & Timestamp Policy (`P02.7 §4`)

1. **Twin-Seed 64-Bit FNV-1a `sessionId` (`v1-${16-hex}`):**
   - `deterministicV1SessionId(v1)` hashes a canonical JSON projection of the V1 snapshot (`players`, `currentPlayerIndex`, `phase`, `dice`, `ranking`, `consecutiveSixes`, `maxConsecutiveSixes`, `gameMode`, `advantagePreset`, `difficulty`, `customBlueSix`, `customRedSix`, `firstHistoryTs`).
   - Reprocessing the exact same V1 snapshot (e.g., after an interrupted or failed durable migration write) always produces the **exact same `sessionId`** and `revision = Math.max(1, fullHistory.length + 1)`.
2. **Deterministic Metadata Timestamps:**
   - When `v1.history` contains entries, `createdAt` is derived from `history[0].timestamp` and `updatedAt` (plus `completedAt` when `phase === 'GAME_OVER'`) from `history[history.length - 1].timestamp`.
   - When `v1.history` is empty or omitted, `createdAt` and `updatedAt` default deterministically to `LEGACY_V1_DEFAULT_TIMESTAMP = 1700000000000`.
3. **Oversized Legacy History Truncation:**
   - Legacy V1 saves with `> 250` history entries retain the newest `250` entries in chronological order (`fullHistory.slice(fullHistory.length - 250)`), while `engine.stats.totalRolls` and `totalMoves` preserve the pre-truncation `fullHistory.length`.

---

## 3. Complete 20-Scenario Migration Verification Matrix (`P02.7 §8`)

| # | Test Scenario | Expected Outcome | Verified Result |
|---:|---|---|---|
| 1 | Valid V1 Classic match (`2P`, `WAITING_FOR_ROLL`) | `SUCCESS` (`v1-6cfe92ba4952b414`, `version: 2`) | **PASS** |
| 2 | Valid V1 Strong advantage match (`3P`, `SELECTING_TOKEN`) | `SUCCESS` (`v1-7d77170f689c2155`, `dice: 5` preserved) | **PASS** |
| 3 | Valid V1 Custom advantage match (`4P`, `48% / 12%`) | `SUCCESS` (`customProbabilities` preserved) | **PASS** |
| 4 | Two-player V1 match | `SUCCESS` (`players.length === 2`) | **PASS** |
| 5 | Three-player V1 match | `SUCCESS` (`players.length === 3`) | **PASS** |
| 6 | Four-player V1 match | `SUCCESS` (`players.length === 4`) | **PASS** |
| 7 | V1 `SELECTING_TOKEN` with valid dice & legal move | `SUCCESS` (`phase: 'SELECTING_TOKEN'`, `dice` & `diceDisplayByPlayer` intact) | **PASS** |
| 8 | Completed V1 `GAME_OVER` match | `SUCCESS` (`completedAt` populated, `ranking` intact) | **PASS** |
| 9 | V1 with optional fields omitted (`history`, `gameMode`, `difficulty`, `maxConsecutiveSixes`) | `SUCCESS` (documented defaults applied cleanly) | **PASS** |
| 10 | Oversized legacy history (`600` entries) | `SUCCESS` (`historyTruncatedCount: 350`, newest `250` kept, `stats.totalRolls: 600`) | **PASS** |
| 11 | Malformed JSON (`{invalid`) | `CORRUPT_DISCARDED` (`MALFORMED_JSON`) | **PASS** |
| 12 | Prototype pollution payload (`__proto__`) | `INVALID_DATA` (`DANGEROUS_OBJECT_KEYS`) | **PASS** |
| 13 | Duplicate player IDs | `INVALID_DATA` (`DUPLICATE_PLAYER_ID`) | **PASS** |
| 14 | Duplicate ranking IDs (`[1, 1]`) | `INVALID_DATA` (`DUPLICATE_RANKING_IDS`) | **PASS** |
| 15 | Invalid token position (`99`) | `INVALID_DATA` (`INVALID_PLAYER_TOKENS`) | **PASS** |
| 16 | Invalid custom probability types (`true`, `'35'`) | `INVALID_DATA` (`INVALID_CUSTOM_BLUE_SIX`) | **PASS** |
| 17 | Unsupported future schema (`version: 3`, `version: 5`, `version: 99`) | `UNSUPPORTED_VERSION` (raw data preserved untouched in storage) | **PASS** |
| 18 | Repeated migration idempotence (`migratePersistedGame(v1)` twice) | Bit-for-bit identical `PersistedGameV2` output | **PASS** |
| 19 | Migration durable write failure (`QuotaExceededError`) | `STORAGE_FAILED`; original V1 preserved in `localStorage`, V2 hydrated in memory (`durable: false`) | **PASS** |
| 20 | V2 round-trip serialization & pass-through | `SUCCESS` (`migratedFromV1: false`, deep equality) | **PASS** |

---

## 4. Migration Performance Benchmark (`1,000` Iterations)

Measured across `1,000` sequential V1 -> V2 migrations cycling across all four representative V1 fixtures (including the `600`-entry oversized history fixture):
- **`p50`:** `0.0710 ms`
- **`p95`:** **`0.6172 ms`** (Target `<= 50.0 ms` — **81x faster than target**)
- **`p99`:** `1.1041 ms`
- **`max`:** `1.8533 ms`
