# 15 — Security & Untrusted Persisted Data Integrity (`Section 8`)

- **Section:** Phase 02 Section 8 (`Security and Data Integrity Requirements`)
- **Implemented Modules:**
  - `src/app/core/persistence/game-save-validator.ts` (`hasDangerousPrototypeKeys`, `validatePersistedGameV1`, `validatePersistedGameV2`)
  - `src/app/core/services/preferences.service.ts` (`isValidPreferencesObject`)
  - `src/app/core/persistence/memory-storage.adapter.ts`
- **Verification Evidence:**
  - `src/app/core/persistence/game-save-v2-validator.spec.ts`
  - `src/app/core/persistence/game-save-migrator.spec.ts`
  - `audit/phase-02/evidence/security/npm-audit.json`

---

## 1. Threat Model & Untrusted Storage Validation Matrix

All browser storage keys (`ludo-arena-save`, `ludo-arena-prefs`, `ludo-arena-theme`, `ludo-arena-muted`) are treated as **untrusted external input**:

| Threat / Malformed Input Vector | Enforcement Mechanism | Verification Status |
|---|---|---|
| Malformed / truncated JSON | `try { JSON.parse(...) } catch` in `GamePersistenceService` & `PreferencesService`; corrupt saves discarded safely | **VERIFIED** |
| Prototype-pollution keys (`__proto__`, `constructor`, `prototype`) | Recursive `hasDangerousPrototypeKeys(value, maxDepth = 12)` scans `Object.keys()` prior to schema reading | **VERIFIED** |
| Deeply nested JSON object bombs | Depth cap (`maxDepth = 12`) in `hasDangerousPrototypeKeys` rejects pathological nesting | **VERIFIED** |
| Implicit JS type coercion (`customBlueSix: true`, `'25'`, `NaN`, `Infinity`) | Strict `typeof === 'number'`, `Number.isFinite()`, `Number.isInteger()`, and `Number.isSafeInteger()` checks | **VERIFIED** |
| Oversized strings & arrays | Player names trimmed & capped at `1..40` chars; `sessionId` regex capped at `1..128` chars; V2 `history <= 250`; V1 migration scan capped at `100,000`; `diceDisplayByPlayer <= 16`; `MemoryStorageAdapter` capped at `32` keys × `512 KiB` | **VERIFIED** |
| Duplicate or out-of-range player IDs / colors / rankings | `Set`-based uniqueness checks + cross-field finished/ranking parity checks | **VERIFIED** |
| Impossible engine phases / no-legal-move deadlocks | Whitelist `WAITING_FOR_ROLL \| SELECTING_TOKEN \| GAME_OVER`; `SELECTING_TOKEN` probed via isolated `GameEngine.legalMoves()` before hydration | **VERIFIED** |
| Blind object merging into live runtime state | Explicit field-by-field object construction in `validatePersistedGameV1`, `validatePersistedGameV2`, and `PreferencesService` | **VERIFIED** |
| Raw exception leakage in UI | `StorageHealth` exposes only enumerated `StorageErrorCode` values and fixed user-safe status copy | **VERIFIED** |

---

## 2. Dependency Security Audit (`npm audit --json`)

- **Zero new runtime or development dependencies** were added in Phase 02 (`package.json` and `package-lock.json` remain unchanged from baseline).
- Existing moderate dev/build-time advisories in `@angular/cli` / transitive build tooling remain tracked under `REC-028` for Phase 08 production security hardening, with `0` critical and `0` high vulnerabilities.

---

## 3. Explicit Security Scope & Anti-Cheat Disclaimer

Per Section 8:
- Client-side `localStorage` validation, schema versioning, FNV-1a session fingerprinting, and optimistic `revision` numbers protect **application stability, state invariants, and accidental multi-tab corruption**.
- Local browser persistence **does not** constitute a tamper-proof anti-cheat boundary against a local user editing their own browser DevTools storage during offline play. Competitive tamper-proof enforcement belongs exclusively to server-authoritative online multiplayer (`Phase 10`).
