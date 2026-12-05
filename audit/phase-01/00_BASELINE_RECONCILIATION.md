# P01.0 — Baseline Reconciliation & Pre-Remediation Preservation

- **Original Audited Source Commit (`main`):** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Immutable Phase 00 Audit Commit (`audit/phase-00-baseline`):** `751e544f8a956725fbd13f0e3c9bb43747dc39b2`
- **Phase 01 Implementation Branch:** `feature/phase-01-core-engine-hardening`
- **Pre-Remediation Evidence Directory:** `audit/phase-01/evidence/before/`

---

## 1. Pre-Remediation Workspace & Baseline Verification

Before modifying any production file, the Phase 00 audit package and regression suite were committed cleanly to `audit/phase-00-baseline` (`751e544f8a956725fbd13f0e3c9bb43747dc39b2`), confirming zero modifications to `src/app/`, `public/`, `angular.json`, or `tsconfig*.json` relative to `efbc038009f891fa463a60f184ae7afaa676abb5`.

| Command | Exit Code | Pre-Remediation Result | Evidence File |
|---|---:|---|---|
| `npm ci` | `0` | Clean reproducible install (`503` packages audited, `0` lockfile drift) | `audit/phase-01/evidence/before/npm-ci.txt` |
| `npm run build` | `0` | `396.82 kB` initial raw (`99.20 kB` transfer), `0` errors, `0` warnings | `audit/phase-01/evidence/before/npm-run-build.txt` |
| `npx tsc --noEmit -p tsconfig.app.json` | `0` | `0` TypeScript errors | `audit/phase-01/evidence/before/tsc-app.txt` |
| `npx tsc --noEmit -p tsconfig.spec.json` | `0` | `0` TypeScript errors | `audit/phase-01/evidence/before/tsc-spec.txt` |
| `npm test '--' --watch=false` | `1` | `12` suites (`6` passed, `6` failed); **`58` tests: `33` passed (`29` original + `4` Phase 00 passing), `25` known regression failures** | `audit/phase-01/evidence/before/test-baseline.txt` |

---

## 2. Reconciled Phase 01 Scope vs. Phase 00 Handoff

Comparing the Phase 01 specification (`P01.1`–`P01.6`) against `audit/22_PHASE_01_HANDOFF.md` and `audit/18_AUDIT_RECONCILIATION_REGISTER.md`:

1. **Core Phase 01 Defects (`P01.1`–`P01.5`):**
   - `REC-001` (High — Human hijacking computer token selection)
   - `REC-002` (Critical — Invalid/mismatched authoritative dice)
   - `REC-003` (Critical — Animation failure freezes gameplay)
   - `REC-005` (Critical — Finished player receives phantom bonus turn / blocks 2P `GAME_OVER`)
   - `REC-006` (High — Custom dice input divergence)
   - `REC-008` (Medium — Hard AI false safe-square capture bonus; tactical AI 2.0 remains Phase 03)
   - `REC-011` (High — Post-capture cancellation stale epoch leak)
   - `REC-012` (Low — Classic `advantage: false` isolation from `strategicBonus`)
   - `REC-013` (Low — Dormant `smartBoost` preset reconciliation)
   - `REC-015` (Medium — Engine/UI/Rules alignment on bonus turns & three-sixes)
   - `REC-022` (Medium — Bot timer session/turn epoch binding)
   - `REC-023` (Medium — `GameEngine.start` & `App.startGame` player configuration validation)
   - `REC-024` (`REC-024a` & `REC-024b` — Mid-match `>=` sixes rule & `>6` sixes save restoration)
   - `REC-030` (Low, `DESIGN_DECISION_REQUIRED` — Per `22_PHASE_01_HANDOFF.md` §1.1, retain the `0..51` common / `52..56` home-lane / `57` finished position scale to preserve all 29 original tests and v1 save compatibility).
2. **Promoted Critical State-Integrity Scope (`P01.6`):**
   - `REC-007` (Critical — Cross-field saved-state invariants + bounded `nextTurn()` traversal) and `REC-016` (Medium — Strict numeric validation of `customBlueSix`/`customRedSix` on restore) are closed in `P01.6` so **all four Critical defects (`REC-002`, `REC-003`, `REC-005`, `REC-007`) are 100% `RESOLVED` in Phase 01**.
3. **Explicitly Deferred Phase 02 Persistence Modernization Scope (`P01.6` §4):**
   - `REC-004` (Continue Game button on Home screen without reload)
   - `REC-009` (Replay configuration preservation across restored sessions)
   - `REC-010` (Long-term `DiceService.history` reset & `GameEngine.history` ring-buffer capping)
   - `REC-014` (Separation of `ludo-arena-prefs` and `ludo-arena-save` on Home/Setup)
   - `REC-018` (Storage abstraction & `SecurityError` in-memory fallback)
   - Their 5 regression tests in `persistence-integrity.regression.spec.ts` remain untouched as Phase 02 RED acceptance gates, while all **20** Phase 01 targeted regression failures must turn **GREEN** (`53+` passing, `5` deferred Phase 02 RED, `0` unexpected regressions).
