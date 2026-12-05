# 02 — Premium Gaming Design System & Dual-Theme Architecture (`P05.1`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Primary Implementation Files:** `src/styles.css`, `src/app/app.css`
- **Machine-Readable Companion Inventory:** `audit/phase-05/design-token-inventory.json`

---

## 1. Visual Direction: Midnight Arena & Ivory Arena

Phase 05 establishes an original tabletop gaming aesthetic designed around two purpose-crafted themes rather than a naive color inversion:

1. **Dark Theme — *Midnight Arena* (`.app-shell.dark-theme` & Active Board Stage):**
   - Deep navy gaming canvas (`#0C1528` -> `#070D1A`), elevated card surfaces (`#1A2943` / `#223451`), warm Arena Gold accents (`#F3C56C` / `#FDE047`), crisp primary typography (`#EDF2FA`), and WCAG AA-verified secondary text (`#B6C5DA`, **`9.15:1`** contrast on `#0C1528`).
2. **Light Theme — *Ivory Arena* (Default `:root` / `.app-shell`):**
   - Warm parchment-ivory game canvas (`#F3EFE6` -> `#E5ECF7`), pure white cards (`#FFFFFF`) with slate borders (`#CBD5E1`), royal cobalt primary CTAs (`#1D4ED8` -> `#3730A3`), deep ink typography (`#131E32`), and darkened secondary text (`#435269`, **`6.91:1`** measured contrast on Home surface — remediating `REC-027`'s `4.27:1` failure).

---

## 2. Centralized Semantic CSS Token Architecture

All typography, spacing, corner radii, touch targets, safe-area insets, motion curves, z-index layers, and color tokens are centralized in `src/styles.css`:

- **Typography (`--font-sans`):** Offline-safe system UI stack (`Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) with zero remote Google Fonts network dependency, scaled via `--text-xs` (`12px`) through `--text-hero` (`clamp(2.5rem, 6.5vw, 4.5rem)`).
- **Spacing & Radii:** `--space-2xs` (`4px`) to `--space-xl` (`32px`); `--radius-sm` (`10px`), `--radius-button` (`14px`), `--radius-card` (`20px`), `--radius-modal` (`24px`), `--radius-pill` (`999px`).
- **Interactive Ergonomics & Cutout Readiness:** `--touch-target: 44px`; `--safe-top/right/bottom/left` bound to `env(safe-area-inset-*, 0px)`.
- **High-Visibility Focus Indicators:** Global `:focus-visible` ring (`3px solid var(--color-focus-ring); outline-offset: 2px`), switching automatically from `#1D4ED8` on light surfaces to `#FDE047` on dark and board surfaces.
- **Shared Primitive Deduplication (`P05.12`):** Shared button, banner, and modal rules live once in `src/styles.css`, keeping `src/app/app.css` well under Angular's `10.75 kB` per-component style budget (`0` build warnings).
