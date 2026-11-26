# 12 — Accessibility Audit (WCAG 2.2 AA Target)

- **Verification ID:** `VER-A11Y-001`
- **Audited Source Commit:** `efbc038009f891fa463a60f184ae7afaa676abb5`
- **Evaluation Standard:** WCAG 2.2 Level AA (automated DOM/computed-style checks in Chrome `158.0.8127.37` + manual template/keyboard inspection; conformance is **not** claimed from automated checks alone)
- **Evidence Files:**
  - `audit/evidence/accessibility/browser-accessibility-and-responsive.json`
  - `src/app/app.html`, `src/app/app.css`, `src/app/features/game/*.ts`
- **Overall Verdict:** `PARTIAL` (`NON-CONFORMANT` with WCAG 2.2 AA until `REC-019` and `REC-027` are resolved)

---

## 1. WCAG 2.2 AA Evaluation Summary

| Criterion | Area | Status | Evidence & Finding |
|---|---|---|---|
| **1.1.1 Non-text Content (A)** | Decorative SVGs & Accessible Names | PASS | Decorative SVGs (`brand-mark`, `center-home`, `token-svg`, `cell-star`, `capture-layer`, `effects-layer`) carry `aria-hidden="true"`. Interactive icon buttons have `[attr.aria-label]` (`Save and exit`, `How to play`, `New game`, `Game settings`, `Roll dice for <Name>, showing <N>`). |
| **1.3.1 Info and Relationships (A)** | Landmarks, Headings, Forms, Grid | PARTIAL | Uses `<main>`, `<header>`, `<nav>`, `<h1>`/`<h2>`, associated `<label>`/`sr-only` inputs, and `role="region"` on player panels. **Issue:** `.board` uses `role="grid"` (`ludo-board.component.ts:96`) containing flat `<button>` children without required `role="row"` and `role="gridcell"` hierarchy (ARIA 1.2 authoring violation). |
| **1.4.1 Use of Color (A)** | Color-Independent Status | PASS | Active turn is indicated via animated directional arrow (`<app-turn-indicator>`), pulsing halo ring (`<app-token-highlight>`), text announcement (`"Red Player's turn"`), and token text pills (`Token 1`), not color alone. |
| **1.4.3 Contrast Minimum (AA — 4.5:1 / 3:1)** | Text Contrast (Light & Dark) | **FAIL (`REC-027`)** | Light-theme `--muted` (`#64748b`, `rgb(100, 116, 139)`) on `.app-shell` gradient (`#edf3fc` / `#e6eef9`) measures **`4.27:1`** on `.subtitle` (`17px` normal weight) and **`~4.14:1`** on `.home-links button` (`13px` bold), below the required **`4.5:1`** threshold. Dark-theme `--muted` (`#a9b8cb` on `#141f34`) passes at **`8.16:1`**, primary button (`#fff` on `#2672e8`) passes at **`4.51:1`**, and setup advantage callout (`#553b13` on `#fff7e7`) passes at **`9.75:1`**. |
| **1.4.4 / 1.4.10 Resize & Reflow (AA)** | `320px` Width & Zoom | PARTIAL (`REC-021`) | Zero horizontal scroll at `320px` width on Home, Setup, and Game (`scrollWidth = 320px`), **but** landscape `844×390` overlaps dice controls and clips bottom controls. |
| **2.1.1 / 2.1.2 Keyboard & No Trap (A)** | Keyboard Operability & Modal Dismissal | **FAIL (`REC-019`)** | All controls are native `<button>`, `<input>`, `<select>` elements reachable via `Tab`/`Enter`/`Space`, **except** opening `How to Play`, `Game Settings`, or `Winner Celebration` modals: (1) **`Escape` key does not close any modal** (`rulesModalClosesOnEscape = false`, `winnerModalClosesOnEscape = false`); (2) **`Tab` focus is not trapped** (`focusTrappedInsideModal = false`), allowing keyboard users to activate obscured game buttons behind the modal backdrop! |
| **2.4.3 / 2.4.7 Focus Order & Visible (A/AA)** | Focus Management & Focus Ring | **FAIL (`REC-019`)** | Opening a modal leaves `document.activeElement` on the background trigger button (`initialFocusMovedInsideModal = false`) and does not restore focus on close. Native browser focus ring (`rgb(16, 16, 16) auto 1px`) is preserved (no `outline: none` suppression), though dark-navy `.game-screen` backgrounds need a high-contrast light `:focus-visible` ring (`2px solid #fde047`). |
| **2.5.8 Target Size Minimum (AA — 24×24 CSS px)** | Pointer / Touch Targets | **FAIL (`REC-027`)** | On `320×568` Small Mobile, selectable board cells measure **`21.33 × 21.33 px`** (`< 24px`); on `844×390` Mobile Landscape, board cells measure **`16.00 × 16.00 px`** and yard slot buttons measure **`23.4 × 23.4 px`** (`< 24px`). Topbar `.game-icon-btn` (`28–34px`) and `.fullscreen-btn` (`30×30px`) meet WCAG 2.5.8 AA (`24px`) but fall below mobile ergonomic best practice (`44×44px`). |
| **2.3.3 / Reduced Motion** | `prefers-reduced-motion` | PASS | Verified both in CSS (`app.css:84`, component `@media (prefers-reduced-motion: reduce)`) and JS (`app.ts:574-578`). |
| **4.1.3 Status Messages (AA)** | Screen-Reader Live Regions | PASS | `<p class="announcement" aria-live="polite">{{ announcement }}</p>` (`app.html:134`) announces turn changes, dice outcomes, captures, and victories; hidden `revision()` counter uses `aria-live="off"` (`app.html:2`) to avoid noise. |

---

## 2. Prioritized Accessibility Remediation Plan (Assigned to Phase 05)

1. **Modal Dialog Pattern (`REC-019`):** Implement a reusable accessible dialog directive or native `<dialog>` element providing automatic focus entry onto the close/heading element, cyclic `Tab`/`Shift+Tab` focus containment (or `inert` on background content), `Escape` key dismissal on Rules/Settings, and focus restoration to the invoking button.
2. **Color Contrast (`REC-027`):** Darken light-theme `--muted` in `src/app/app.css:2` from `#64748b` to `#475569` (achieves **`6.8:1`** on `#edf3fc`, comfortably exceeding WCAG AA `4.5:1`).
3. **Custom High-Visibility `:focus-visible` Styling:** Add explicit `:focus-visible { outline: 3px solid #fde047; outline-offset: 2px; }` on dark game controls and `#2563eb` on light surfaces.
4. **Board Grid ARIA Semantics:** Change `.board` from `role="grid"` to `role="group"` (since 2D arrow-key grid navigation is not implemented and cells are disabled buttons unless legal) so screen readers do not expect `row`/`gridcell` roles.
5. **Touch Target Sizing (`REC-021`, `REC-027`):** Fix landscape layout so board cells remain `>= 24px` and expand `.move-choices` / topbar tap hit-areas to `>= 40–44px`.
