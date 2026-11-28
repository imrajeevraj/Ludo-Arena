# 22 — Phase 05 Handoff: Complete UI/UX Enhancement & Accessibility Remediation (`Section 14`)

- **Organization:** SMVM Software | **Project:** Ludo Arena
- **Completed Prerequisite Phases:**
  - Phase 00 (`audit/phase-00-baseline`): Baseline Audit (`53.75%`)
  - Phase 01 (`feature/phase-01-core-engine-hardening`): Core Engine Hardening (`75.00%`, `0` critical)
  - Phase 02 (`feature/phase-02-game-state-persistence`): Persistence & V2 Schema (`83.00%`)
  - Phase 03 (`feature/phase-03-computer-ai-2`): Computer AI 2.0 (`84.50%`)
  - Phase 04 (`feature/phase-04-advanced-animation-engine`): Advanced Animation Engine & Rendering Optimization (`REC-020` & `REC-026` resolved, `476.07 kB` initial bundle)
- **Next Target Phase:** **Phase 05 — Complete UI/UX Enhancement, Responsive Architecture & Accessibility**
- **Assigned Defects for Phase 05 (`6` Active + `1` Design Decision):** `REC-021` (High), `REC-019` (Medium), `REC-025` (Medium), `REC-027` (Medium), `REC-017` (Low), `REC-029` (Low), `REC-030` (`DESIGN_DECISION_REQUIRED`)

---

## 1. Phase 04 Architecture Contracts Phase 05 Must Preserve

1. **Bundle Headroom (`23.93 kB` Available Under `500.00 kB`):** Phase 04 eliminated `@angular/forms` (`FormsModule`) and brought the initial bundle down to `476.07 kB` raw (`119.79 kB` transfer). Do NOT re-introduce `FormsModule` or heavy UI frameworks; keep Phase 05 UI styling pure CSS + inline SVG assets.
2. **Board Rendering Layer Separation (`REC-026`):** `LudoBoardComponent` now isolates 60/144Hz animation frames inside `ActiveMotionOverlayComponent` (`0` board `cellRenderMap` recomputations per hop frame) and centralizes all coordinates in `src/app/core/engine/board-geometry.ts`. Preserve this boundary when updating responsive layouts.
3. **Animation Quality Integration (`AnimationQualityService`):** `AnimationQualityService` already exposes `setMode('AUTO' | 'HIGH' | 'BALANCED' | 'LOW' | 'REDUCED_MOTION')` and reactive `prefers-reduced-motion` tracking — Phase 05 Game Settings can expose a clean visual-quality selector wired directly to `AnimationQualityService.setMode()` and `PreferencesService`.
4. **Difficulty Dropdown Compatibility:** Keep `Difficulty` in UI and V2 saves strictly `'easy' | 'medium' | 'hard'` (keep `Expert` unshipped unless independently tuned and approved).

---

## 2. Phase 05 Detailed Implementation Scope

### 2.1 Responsive Layout & Landscape Redesign (`REC-021` — High)
- **Mobile Landscape (`844 × 390`):** Transition `.board-shell` to a side-by-side 3-column grid (left player pods | maximized square board | right player pods), eliminating the current `88 px` vertical overflow, pod overlap, and tiny `16 px` cells.
- **Laptop & Tablet Landscape (`1024 × 768`, `1366 × 768`):** Reconcile vertical chrome height (`calc(100svh - 235px)` currently underestimates by `44 px`) so `verticalOverflowPx === 0` across all `10` viewports (`320×568` to `2560×1440`).
- **Android Safe-Area Preparation (Phase 06 Bridge):** Add CSS `env(safe-area-inset-top/bottom/left/right)` padding utilities on `.app-shell`, `.game-topbar`, and `.game-footer`.

### 2.2 Premium UI Polish Preserving Original Ludo Arena Visual Identity
- **Home Screen:** Refined hierarchy with preserved brand mark, crisp Continue Saved Match / Replay cards, quick Play Offline / Friends / Computer CTAs, and high-contrast light/dark themes.
- **Modern Game Setup:** Clean player-count segmented control, quick presets, clear Blue & Green Advantage disclosure card, inline player profile rows (avatar/color badge, editable name with `maxlength="20"`, human/bot toggle).
- **Player Panels (`REC-029`):** Surface captured-token and finished-token counters cleanly inside `PlayerPanelComponent` (reconciling README claims) and prune dead legacy helpers.
- **Modern Winner Screen:** Enhance `WinnerCelebrationComponent` with podium hierarchy, match statistics summary, and full keyboard accessibility while preserving `0 ms` Play Again / New Setup interactivity.

### 2.3 Accessibility Remediation (`REC-019`, `REC-027`, `REC-017`, `REC-030`)
- **Modal Focus Management (`REC-019`):** Upgrade Rules, Settings, Replace-Save Confirmation, and Winner modals to native `<dialog>` or focus-trap directive with automatic initial focus, `Tab`/`Shift+Tab` trap, `Escape` dismissal, and focus restoration to trigger button on close.
- **WCAG 2.2 AA Contrast & Touch Targets (`REC-027`):** Darken light-mode `--muted` from `#64748b` (`4.27:1`) to `#475569` (`>= 6.8:1`), ensure all interactive buttons/pills meet `>= 44×44 px` touch targets (`>= 24×24 px` minimum), and auto-surface `.move-choices` token pills whenever board cells `< 24 px`.
- **Safe-Square Disclosure (`REC-017`) & Entry-Arrow Reconciliation (`REC-030`):** Document colored start-square safe protection clearly in How to Play + subtle start-square safe emblem, and reconcile the visual home-entry arrow position (`REC-030`) without breaking the `57`-step engine coordinate scale or V1/V2 saves.
- **PWA Raster & Maskable Icons (`REC-025`):** Generate and register `180×180` (`apple-touch-icon`), `192×192`, `512×512`, and `512×512` maskable PNG icons in `public/manifest.webmanifest` and `src/index.html`.

---

## 3. Remaining Post-Phase 05 Defect Assignments
- **Phase 06 (Android / Capacitor):** `REC-032` (Capacitor Android project, hardware back button, native haptics plugin plugging into Phase 04's `HapticProvider`, native storage plugging into Phase 02's `StorageAdapter`).
- **Phase 08 (Security & Hardening):** `REC-028` (strict CSP `autoCsp`, CLI dev advisory remediation).
- **Phase 09 (Release Governance & GA):** `REC-031` (`LICENSE`, `CHANGELOG.md`, `SECURITY.md`, cross-platform CI/CD).
