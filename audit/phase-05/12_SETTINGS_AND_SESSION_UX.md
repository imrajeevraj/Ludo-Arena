# 12 — Settings, Rules & Session Management UX (`P05.8` & `REC-019`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/app.html`, `src/app/app.ts`, `src/styles.css`, `src/app/core/services/preferences.service.ts`, `src/app/shared/directives/accessible-dialog.directive.ts`

---

## 1. Categorized Game Settings Interface

The Settings dialog (`role="dialog"`, `aria-modal="true"`, `appAccessibleDialog`) is organized into five clear, functional sections:

1. **Appearance:** Theme toggle (`Ivory Arena` Light vs `Midnight Arena` Dark) and Animation Quality selector (`AUTO`, `HIGH`, `BALANCED`, `LOW`, `REDUCED_MOTION`) wired directly to `AnimationQualityService` and persisted in `ludo-arena-prefs`.
2. **Audio:** Sound Effects toggle (`On` / `Muted`) and Sound Volume selector (`100%`, `80%`, `50%`, `25%`) wired to `GameAudioService.volume` and `PreferencesService`.
3. **Gameplay:** Default Computer Difficulty (`Easy`, `Medium`, `Hard`) and Consecutive-Sixes Rule (`Three sixes ends turn` vs `No three-sixes rule`), updating both `ludo-arena-prefs` and any active `GameSessionFacade` match.
4. **Session:** Context-sensitive session actions:
   - During active gameplay: `Save & Exit` and `Restart Match` (guarded by confirmation dialog).
   - On Home/Setup when a saved match exists: `Continue Saved Match` and `Discard Saved Match` (guarded by confirmation dialog).
5. **About:** Displays `Ludo Arena v1.5.0-beta · SMVM Software`, live PWA offline readiness, storage durability mode, and a direct `View Rules Guide →` shortcut.

## 2. Strict Preference & Save Isolation (`REC-014` Preserved)

Verified in `theme-and-session-ux.spec.ts` and Browser Workflow 15 that toggling themes, volume, or visual quality writes exclusively to `ludo-arena-prefs` (and legacy compatibility keys) with **zero byte modifications** to `ludo-arena-save`.

## 3. Illustrated Official Arena Rules Guide (`REC-017` Closed)

Includes vector legend chips (`safe-shield-star.svg`, `mode-classic.svg`) and six concise, authoritative rule items covering yard release on `6`, 52-square clockwise movement + colored entry-arrow turn-in (`pos 51 -> 52`), **all 8 protected safe squares (4 white stars + 4 colored starts)**, captures & bonus rolls, three consecutive `6`s turn forfeiture, and fair Classic vs badged Advantage probabilities.
