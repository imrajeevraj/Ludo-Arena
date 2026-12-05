# 20 — Phase-Wise Implementation Roadmap

- **Audited Baseline Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Baseline Verified Completion:** `53.75%`

---

## Architectural Evolution Evaluation (Section 11)

Based on verified Phase 00 evidence, a wholesale rewrite is **unnecessary and counterproductive** (Rule 6), whereas **targeted modular decomposition** is essential:

1. **Centralized Game-Session Orchestration (`GameSessionService`):** Extract the 682-line `App` controller's turn orchestration, bot scheduling, and animation fault handling into an injectable `GameSessionService` exposing read-only Angular Signals (eliminating manual `revision()` counter hacks).
2. **Shared Board Geometry Module (`board-geometry.ts`):** Consolidate `toDisplay` / `toDisplayCoord` and `getYardSlotDisplayCoord` (currently duplicated between `App` and `LudoBoardComponent`) into a single pure geometry module.
3. **Screen Decomposition:** Split `App` into `HomeScreenComponent`, `GameSetupComponent`, `GameScreenComponent`, and `SettingsDialogComponent`.
4. **Strict Persisted-State Schema (`GameSaveValidator`):** Enforce cross-field invariants (`finished` count, `SELECTING_TOKEN` legal-move availability, unique rankings) and separate `ludo-arena-prefs` from active match snapshots (`ludo-arena-save`).
5. **Platform Abstraction (`PlatformBridgeService`):** Abstract storage (`localStorage` vs `@capacitor/preferences`), haptics, fullscreen, audio suspend/resume, and hardware back-button navigation ahead of Phase 06 Android integration.

---

## Dependency-Aware 10-Phase Engineering Roadmap

### Phase 01 — Core Engine Hardening & Turn Authorization
- **Dependencies:** Phase 00 baseline complete.
- **Defects Addressed:** `REC-001`, `REC-002`, `REC-003`, `REC-005`, `REC-006`, `REC-011`, `REC-012`, `REC-013`, `REC-015`, `REC-022`, `REC-023`, `REC-024a`, `REC-030` *(design sign-off)*, plus bounded loop guard for `REC-007` in `GameEngine.nextTurn()`.
- **Required Modules:** `game-engine.ts`, `dice.service.ts`, `turn-manager.service.ts`, `animation-coordinator.service.ts`, `app.ts`, `ludo-board.component.ts`.
- **Expected Deliverables:** Authoritative dice validation (`1..6` integer + `dice === this.dice`), immediate `GAME_OVER` / turn advance when 4th token finishes on `6`, strict `fromComputer` authorization on `selectToken` + disabled board cells on bot turns, `try/catch/finally` animation fault recovery, post-capture epoch guard, custom dice clamping/validation, and `smartBoost` cleanup.
- **Implementation Risks:** Changing home-entry geometry (`REC-030`) alters track length (`56` vs `57`); keep `57` unless product explicitly approves v2 schema bump.
- **Acceptance Criteria & Exit Gate:** All `16` Phase 01 regression tests (`dice-validation`, `player-ranking`, `bot-authorization` `REC-001a/b`, `animation-recovery`, `turn-management` `REC-015/024a`) turn **GREEN**, `70,000`-match simulation reports `rec005PhantomTurns = 0`, and `0` regressions in Baseline A.

### Phase 02 — Game State Orchestration & Persistence Integrity
- **Dependencies:** Phase 01.
- **Defects Addressed:** `REC-004`, `REC-007`, `REC-009`, `REC-010`, `REC-014`, `REC-016`, `REC-018`, `REC-024b`.
- **Required Modules:** `game-persistence.service.ts`, new `game-save-validator.ts`, new `game-session.service.ts`, `app.ts`, `app.html`.
- **Expected Deliverables:** `Continue Saved Match` flow on Home screen without reload; full cross-field `PersistedGame` v2 validator; `ludo-arena-prefs` separated from match saves; `Storage` `SecurityError`/`QuotaExceededError` in-memory fallback; `replayMatch()` preserving restored setups; bounded `history` ring buffers (`<= 250` entries) and `diceService.resetHistory()`.
- **Implementation Risks:** Migrating v1 saves cleanly without breaking existing local saves.
- **Acceptance Criteria & Exit Gate:** All `9` `persistence-integrity.regression.spec.ts` tests + `REC-024b` pass (`0` failing tests across entire repository; CI switches regression suite from `continue-on-error` to blocking!).

### Phase 03 — Computer AI 2.0
- **Dependencies:** Phase 01 (`previewCaptures` & engine invariants).
- **Defects Addressed:** `REC-008` (plus tactical upgrades).
- **Required Modules:** `bot-player.service.ts`, `dice.service.ts` (shared seeded RNG option).
- **Expected Deliverables:** Fix `SAFE_SQUARES` false capture bonus via `engine.previewCaptures()`; multi-token stack capture weighting; yard-release priority on `6`; safe-square landing bonus; threat/danger avoidance heuristic (`1..6` cells ahead of opponents); seeded RNG injection for deterministic AI tests.
- **Implementation Risks:** Over-defensive tuning stalling match length; validate via `10,000`-match tournament harness.
- **Acceptance Criteria & Exit Gate:** `REC-008` regression test passes, `rec008FalseSafeSquareCapturesChosen === 0`, and win-rate hierarchy satisfies `Hard > Medium > Easy` by statistically significant margins (`p < 0.01`).

### Phase 04 — Advanced Animation Engine & Rendering Optimization
- **Dependencies:** Phase 01, Phase 02.
- **Defects Addressed:** `REC-020`, `REC-026`.
- **Required Modules:** `dice-animation.service.ts`, `token-animation.service.ts`, `ludo-board.component.ts`, `shared/board-geometry.ts`.
- **Expected Deliverables:** Replace `setTimeout` frame loops with `requestAnimationFrame` + `document.visibilitychange` fast-forward/pause; track `triggerFinishPop` timer in `cancel()`; memoize `LudoBoardComponent` cell token map in a `computed()` dictionary and isolate `<app-hopping-token>` overlay; extract shared `board-geometry.ts`.
- **Implementation Risks:** Ensuring Vitest fake/fast-scaled timers continue executing deterministically under `requestAnimationFrame` fallback.
- **Acceptance Criteria & Exit Gate:** `LudoBoardComponent` change-detection cell scans drop by `>95%` during hops; `60 FPS` pacing on GPU-enabled Chrome; zero leaked timers on `cancel()`.

### Phase 05 — Complete UI/UX, Responsive Landscape & WCAG 2.2 AA Enhancement
- **Dependencies:** Phase 02, Phase 04.
- **Defects Addressed:** `REC-017`, `REC-019`, `REC-021`, `REC-025`, `REC-027`, `REC-029`.
- **Required Modules:** `HomeScreenComponent`, `GameSetupComponent`, `SettingsDialogComponent`, `ludo-board.component.css`, `player-panel.component.{ts,css}`, `public/manifest.webmanifest`, `public/icons/*.png`.
- **Expected Deliverables:** Side-flanking 3-column landscape layout (`844×390`, `1024×768`, `1366×768` zero vertical overflow & zero pod overlap); accessible `<dialog>` focus trap + `Escape` + focus restoration; WCAG AA contrast (`#475569` muted text `>= 6.8:1`); captured/finished badges on player pods; token `1..4` pips for stacked selection; `192`/`512`/`maskable`/`180` PNG icons.
- **Implementation Risks:** Keeping landscape layout compact on `320px`-height ultra-short mobile viewports.
- **Acceptance Criteria & Exit Gate:** All `10` mandatory viewports pass with `hasHorizontalOverflow === false`, `hasVerticalOverflow === false`, `singleCellPx >= 22px`, WCAG 2.2 AA contrast + keyboard audit passes, and Lighthouse PWA installability passes.

### Phase 06 — Native Android Application (Capacitor)
- **Dependencies:** Phase 02, Phase 04, Phase 05.
- **Defects Addressed:** `REC-032`.
- **Required Modules:** `capacitor.config.ts` (`com.smvmsoftware.ludoarena`), `android/`, `PlatformBridgeService` (`@capacitor/app`, `@capacitor/preferences`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`).
- **Expected Deliverables:** Android Gradle project targeting API 35+, edge-to-edge `env(safe-area-inset-*)` support, hardware back-button modal/exit stack, `AudioContext` + bot timer pause on `appStateChange`, disabled `ngsw` on native platform, adaptive launcher icons, signed debug APK & release AAB build pipeline.
- **Implementation Risks:** Android 15 mandatory edge-to-edge insets and WebView audio autoplay restrictions.
- **Acceptance Criteria & Exit Gate:** `./gradlew bundleRelease` and `assembleDebug` succeed; verified on Android emulator/device across orientation locks, back-button presses, background/foreground cycles, and airplane mode.

### Phase 07 — Local Statistics & Player Progression
- **Dependencies:** Phase 02, Phase 05.
- **Objectives & Deliverables:** Persistent player profiles, match history summary (wins by mode/difficulty, captures, sixes rate, fastest victory), achievements, and optional data export/reset under versioned storage.
- **Exit Gate:** Schema-validated stats persistence with zero impact on match turn latency (`< 5 ms` p95).

### Phase 08 — Production Security, CSP & Comprehensive QA
- **Dependencies:** Phase 05, Phase 06.
- **Defects Addressed:** `REC-028` (`SEC-004`, `SEC-005`).
- **Objectives & Deliverables:** Enable Angular `security.autoCsp` (or external CSS without inline `onload`), HTTP security headers (`Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), `@angular/cli` transitive dependency upgrades, fuzz testing on persisted state, and full Playwright E2E regression suite (`tests/e2e/{gameplay,responsive,offline}`).
- **Exit Gate:** `0` high/critical `npm audit` findings, strict CSP zero violations in browser console, `>= 85%` branch coverage on `core/`.

### Phase 09 — CI/CD, Governance & Production Release Engineering
- **Dependencies:** Phase 06, Phase 08.
- **Defects Addressed:** `REC-031`.
- **Objectives & Deliverables:** Promote `.github/workflows/ci.yml` to strict required PR gate (including Playwright E2E + bundle-budget + Lighthouse CI + Android APK/AAB build job), add `LICENSE`, `CHANGELOG.md`, `SECURITY.md`, semantic release tagging (`v1.0.0`), web hosting deployment CD, and Play Console internal-track upload.
- **Exit Gate:** Reproducible tagged release artifacts for both Web PWA and Android AAB passing all automated release gates.

### Phase 10 — Optional Server-Authoritative Online Multiplayer
- **Dependencies:** Phase 01–09 complete and stable in production.
- **Objectives & Deliverables:** Server-authoritative Node/Go match engine, WebSocket room/turn protocol, authenticated player seats, reconnection state sync, turn timers, and server-side CSPRNG enforcing Classic fairness in matchmaking.
- **Exit Gate:** Load, latency, desync-recovery, and anti-tamper penetration tests passed.
