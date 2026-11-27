# 00 — Phase 03 Baseline Reconciliation & Edge-Case Verification (`P03.0`)

- **Organization:** SMVM Software
- **Project:** Ludo Arena
- **Phase:** Phase 03 — Enterprise-Grade Computer AI 2.0, Tactical Intelligence, Probability-Aware Decision Engine & Strategic Simulation
- **Active Branch:** `feature/phase-03-computer-ai-2`
- **Phase 02 Baseline Commit (`feature/phase-02-game-state-persistence`):** `05d63bb63090411b81225ce9782077940213462e`
- **Phase 01 Baseline Commit (`feature/phase-01-core-engine-hardening`):** `234a8603af047280b7a0026e0499a3d4293b01e0`
- **Phase 00 Baseline Commit (`audit/phase-00-baseline`):** `751e544f8a956725fbd13f0e3c9bb43747dc39b2`
- **Original Audited Main Commit (`main`, unmodified):** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Environment:** Node.js `v20.20.0`, npm `11.12.1`, Angular `21.2.0`, Vitest `4.1.0`

---

## 1. Repository & Build Baseline Verification

All baseline verification commands were executed on `feature/phase-03-computer-ai-2` directly branched from `05d63bb63090411b81225ce9782077940213462e` and logged under `audit/phase-03/evidence/before/`:

| Check | Command | Exit Code | Verified Result | Evidence File |
|---|---|---:|---|---|
| Git status & branch lineage | `git status --short`, `git log -5 --oneline` | `0` | Clean working tree at `05d63bb63090411b81225ce9782077940213462e` | `audit/phase-03/evidence/before/git-and-env.txt` |
| App TypeScript compilation | `npx tsc --noEmit -p tsconfig.app.json` | `0` | `0` errors | `audit/phase-03/evidence/before/tsc-app.txt` |
| Spec TypeScript compilation | `npx tsc --noEmit -p tsconfig.spec.json` | `0` | `0` errors | `audit/phase-03/evidence/before/tsc-spec.txt` |
| Production build | `npm run build` | `0` | **`463.15 kB` raw / `111.88 kB` transfer** (`main`: `441.48 kB`, `styles`: `21.68 kB`, `0` warnings) | `audit/phase-03/evidence/before/npm-run-build.txt` |
| Full automated test suite | `npx ng test --watch=false` | `0` | **`24 / 24` test suites passed, `117 / 117` tests passed (`0` failed)** | `audit/phase-03/evidence/before/test-baseline.txt` |

---

## 2. Baseline Metrics & Scorecard Reconciliation

### 2.1 Explicit Reconciliation of Reported Completion (`83.00%` vs `84.90%`)

In accordance with Section 2 and Section 10 (*"If the previous score contains inconsistencies, reconcile them explicitly instead of silently changing the methodology"*):

- The Phase 02 authoritative 12-category weighted scorecard (`audit/phase-02/18_UPDATED_COMPLETION_SCORECARD.md` and `audit/phase-02/phase-02-summary.json`) sums to **`83.00%`** (`8.50 + 17.50 + 8.00 + 6.25 + 9.25 + 5.00 + 8.00 + 5.75 + 7.75 + 3.00 + 1.50 + 2.50 = 83.00%`, a `+8.00` percentage-point improvement over Phase 01's `75.00%`).
- The Phase 03 prompt header cites `84.90%` (from the Phase 02 target band `83%–86%`).
- **Reconciliation Policy:** Phase 03 preserves the exact 12-category weighted methodology from Phases 00–02 (`83.00%` sum of category weights) and reports both the exact category-sum delta (`83.00% -> Phase 03 actual`) and the prompt reference comparison (`84.90% -> Phase 03 actual`) so zero ambiguity or silent methodology shift occurs.

### 2.2 Verified Phase 02 Baseline Table

| Metric | Prompt Baseline | Verified Repository Baseline | Reconciliation Status |
|---|---:|---:|---|
| Verified completion (category sum / prompt ref) | `84.90%` | `83.00%` (12-category sum) / `84.90%` (prompt ref) | **RECONCILED** |
| Critical defects | `0` | `0` | **EXACT MATCH** |
| Active defects | `11` | `11` | **EXACT MATCH** |
| Original tests passing | `29 / 29` | `29 / 29` | **EXACT MATCH** |
| Existing tests passing | `117 / 117` | `117 / 117` | **EXACT MATCH** |
| Automated test suites | `24` | `24` | **EXACT MATCH** |
| Statement / Branch / Function / Line coverage | `90.92% / 86.72% / 86.39% / 93.37%` | `90.92% / 86.72% / 86.39% / 93.37%` | **EXACT MATCH** |
| Game engine line / branch coverage | `95.91% / 90.94%` | `95.91% / 90.94%` | **EXACT MATCH** |
| Dice service line coverage | `96.10%` | `96.10%` | **EXACT MATCH** |
| Persistence line / branch coverage | `96.32% / 94.65%` | `96.32% / 94.65%` | **EXACT MATCH** |
| Migration line / branch coverage | `100% / 100%` | `100.00% / 100.00%` | **EXACT MATCH** |
| Dice / Match / Persistence simulations | `1.8M / 70,000 / 164,462` | `1.8M / 70,000 / 164,462` (`0` failures) | **EXACT MATCH** |
| Save / Hydrate / Migrate / Resume `p95` | `1.04ms / 1.14ms / 0.62ms / 23.30ms` | `1.0352ms / 1.1404ms / 0.6172ms / 23.30ms` | **EXACT MATCH** |
| Production initial bundle (raw / transfer) | `463.15 kB / 111.88 kB` | `463.15 kB / 111.88 kB` | **EXACT MATCH** |

---

## 3. Reconciliation of Remaining 11 Active Defects & Phase 03 AI Scope

### 3.1 Master Defect Register Breakdown (`32` Entries in `audit/defect-register.json`)

- **Resolved in Phase 01 (`15`):** `REC-001`, `REC-002`, `REC-003`, `REC-005`, `REC-006`, `REC-007`, `REC-008` *(safe-square false capture hotfix)*, `REC-011`, `REC-012`, `REC-013`, `REC-015`, `REC-016`, `REC-022`, `REC-023`, `REC-024`.
- **Resolved in Phase 02 (`5`):** `REC-004`, `REC-009`, `REC-010`, `REC-014`, `REC-018`.
- **Design Decision Required (`1`):** `REC-030` (`57`-step home-entry scale preserved for V1/V2 save compatibility; visual entry-arrow alignment deferred to Phase 05).
- **Remaining 11 Active (`DEFERRED`) Defects Entering Phase 03:**
  1. `REC-017` (Low — Phase 05): Colored start-square safe protection undisclosed in UI and rules.
  2. `REC-019` (Medium — Phase 05): Modal dialogs lack keyboard focus management and `Escape` dismissal.
  3. `REC-020` (Medium — Phase 04): `setTimeout` animation scheduling causes frame jitter and background-tab slowdown.
  4. `REC-021` (High — Phase 05): Landscape `844×390` and `768px`-height viewports suffer pod overlap, `16px` cells, and vertical overflow.
  5. `REC-025` (Medium — Phase 05): PWA manifest uses SVG-only icon without raster PNGs or maskable icon.
  6. `REC-026` (Medium — Phase 04): Unmemoized `O(225 × 3 × 16)` template evaluations in `LudoBoardComponent` per animation tick.
  7. `REC-027` (Medium — Phase 05): WCAG 2.2 AA light-mode muted text contrast (`4.27:1`) and `<24px` mobile/landscape cell targets.
  8. `REC-028` (Medium — Phase 08): Production `index.html` inline `onload` attribute breaks strict CSP and `16` moderate CLI dev advisories.
  9. `REC-029` (Low — Phase 05): Player pods omit captured/home counts documented in README plus dead legacy helpers.
  10. `REC-031` (Medium — Phase 09): Missing release governance files (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`) and cross-shell `test:ci` script.
  11. `REC-032` (High — Phase 06): Zero native Android / Capacitor scaffolding and mobile OS lifecycle bridges.

### 3.2 Phase 03 AI Remediation Scope (`REC-008` Full Tactical Upgrade & 6 Handoff Limitations)

Per `audit/20_PHASE_WISE_IMPLEMENTATION_ROADMAP.md` (`§Phase 03`) and `audit/phase-02/20_PHASE_03_HANDOFF.md` (`§1–§3`):
- In Phase 01 (`P01.3`), `REC-008` received its immediate engine-level hotfix (`engine.previewCaptures()` replacing manual coordinate collision checks so safe-square opponents are never falsely scored as captures).
- However, `BotPlayerService` (`33` lines) remained a 2-factor greedy heuristic (`next + finishBonus + captureBonus`) with **six verified tactical deficiencies** documented in `audit/08_COMPUTER_AI_AUDIT.md` and `audit/phase-02/20_PHASE_03_HANDOFF.md`:
  1. **`AI-LIM-01` (`REC-008` Tactical Completion — Multi-Factor & Multi-Stack Capture Valuation):** Capture scoring ignored captured opponent progress at stake, opponent lead threat, and strategic opportunity cost.
  2. **`AI-LIM-02` (Zero Incoming Threat Prediction & Escape Valuation):** Bot could not detect when its own token was `1..6` squares ahead of an opponent or when a move stepped directly into high capture danger.
  3. **`AI-LIM-03` (Safe-Square & Home-Lane Blindness):** Landing on `SAFE_SQUARES` or entering invincible `HOME_PATHS` (`52..56`) received `0` defensive bonus, and vacating a safe square into danger was rewarded (`+dice`).
  4. **`AI-LIM-04` (Undervalued Yard Release on `6` & Single-Runner Fragility):** Releasing a token from the yard (`-1 -> 0`) scored `0`, losing to any existing board token (`next >= 6`) and starving the bot of active board tokens.
  5. **`AI-LIM-05` (Unseeded `Math.random()` & Non-Deterministic Tie-Breaking):** `easy` mode used `Math.random()` directly, preventing deterministic seeded replay and tournament evaluation.
  6. **`AI-LIM-06` (Zero Mode-Aware Probability Weighting & Lookahead):** Threat evaluation ignored disclosed Asymmetric Advantage (`mild`, `strong`, `custom`) face probabilities (`blueGreen` vs `redYellow`) and lacked probabilistic lookahead (`Hard` / `Expert` expectimax & rollout search).
- Per Section 3 (*"Do not invent historical defect IDs"*), Phase 03 records its full tactical AI 2.0 remediation under `REC-008` (`PHASE_03_AI_2_0_UPGRADE_COMPLETE`) and work packages `P03.1`–`P03.12`, while preserving the 11 remaining non-AI defect IDs (`REC-017`..`REC-032`) unaltered.

---

## 4. Verification of Phase 02 Edge Cases (`P03.0`)

1. **8, 12, and 16 Tokens Across Supported Player Counts (`2P`, `3P`, `4P`):**
   - `GameEngine.start()` and `validatePlayersAndCrossFieldInvariants()` enforce `2 <= players.length <= 4` with `4` tokens per player (`8` total tokens in 2P, `12` in 3P, `16` in 4P). Verified across `2p_classic_medium`, `3p_classic_medium`, and `4p_classic_medium` (`10,000` matches each).
2. **Completed-Match Replay Behavior After Browser Reload:**
   - When a match finishes (`phase === 'GAME_OVER'`), `GameSessionFacade.saveCheckpoint()` persists the terminal V2 snapshot (`lifecycle = 'COMPLETED'`). On reload, `inspectStoredSnapshot()` classifies `GAME_OVER` saves under `completedSnapshot` (`hasResumableMatch() === false`, `hasCompletedMatch() === true`), and `replaySession()` clones the frozen `MatchConfiguration` (`REC-009`) with a fresh `sessionId` and zeroed histories.
3. **Save Schema Compatibility (`V1` & `V2`):**
   - `migratePersistedGame()` upgrades legacy `V1` snapshots to `V2` deterministically (`v1-<fnv1a64>`), and `validatePersistedGameV2()` validates `V2` snapshots while preserving unknown future versions (`version >= 3`) as `UNSUPPORTED_VERSION`.
   - In Phase 03 (`P03.9`), `Difficulty` is extended additively to `'easy' | 'medium' | 'hard' | 'expert'` across `V1`, `V2`, and `ludo-arena-prefs` while preserving 100% backward compatibility with all existing `'easy' | 'medium' | 'hard'` saves.
4. **Actual Scope of Multi-Tab Consistency Guarantees:**
   - Multi-tab OCC (`sessionId` + `revision` + `lastWriterTabId` + `BroadcastChannel` + `window.storage`) guarantees same-browser-profile tab conflict detection and prevents silent overwrite of newer turns or resurrection of discarded saves.
5. **Historical Severity Classifications:**
   - All 32 entries in `audit/defect-register.json` retain their original Phase 00 severity ratings; Phase 02 defect closures (`3` High: `REC-004`, `REC-014`, `REC-018`; `2` High/Medium reconciled: `REC-009` High, `REC-010` Medium) leave `0` Critical, `2` High (`REC-021`, `REC-032`), `7` Medium, and `2` Low active defects.
6. **Final Commit vs Evidence-Generation Commit:**
   - Because Git commit hashes are cryptographic digests of the tree and parent commit, the committed files inside `05d63bb63090411b81225ce9782077940213462e` reference parent SHA `234a8603af047280b7a0026e0499a3d4293b01e0`, while `git rev-parse HEAD` confirms `05d63bb63090411b81225ce9782077940213462e`.
7. **Local CI Execution vs Remote CI Status:**
   - All blocking steps in `.github/workflows/ci.yml` (`npm ci`, `tsc --noEmit` app/spec, `npx ng test --watch=false --coverage`, `npm run build`) execute and pass locally; remote GitHub Actions execution remains untriggered because pushing to `origin` is withheld unless explicitly authorized.
