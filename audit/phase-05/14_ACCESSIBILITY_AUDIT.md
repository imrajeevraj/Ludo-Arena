# 14 — Comprehensive Accessibility Audit — WCAG 2.2 Level AA Target (`P05.10`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Primary Remediated Defects:** `REC-019` (`RESOLVED`), `REC-027` (`RESOLVED`), `REC-017` (`RESOLVED`)
- **Machine-Readable Evidence:** `audit/phase-05/accessibility-results.json`, `audit/phase-05/evidence/browser/phase05-full-browser-verification.json`

---

## 1. WCAG 2.2 AA Criterion-by-Criterion Evaluation

> **Methodological Honesty:** Conformance is evaluated via live Chromium DOM/computed-style checks, CDP vision-deficiency emulation, unit focus/keyboard regression specs, and automated keyboard-only browser workflows. Physical assistive-technology runtime testing (NVDA, JAWS, VoiceOver, TalkBack) was not available in this headless CI/Windows build environment and is explicitly documented as `UNVERIFIED` below.

| Criterion | Title | Before (`Phase 04`) | After (`Phase 05`) | Evidence |
|---|---|---|---|---|
| **1.1.1 Non-text Content (A)** | Decorative SVGs & Accessible Names | PASS | **PASS** | Decorative SVGs carry `alt=""` / `aria-hidden="true"`; all icon controls expose `[attr.aria-label]` |
| **1.3.1 Info & Relationships (A)** | Landmarks & Board Role | PARTIAL (`role="grid"` violation) | **PASS** | Changed `.board` from invalid `role="grid"` to `role="group"`; semantic `<main>`, `<header>`, `<nav>`, `<footer>`, `role="dialog"` |
| **1.4.1 Use of Color (A)** | Color-Independent Recognition | PARTIAL | **PASS** | Token numerals `1..4`, distinct avatar crest shapes, safe-start shield shapes, text turn pills (`YOUR TURN` / `PICK TOKEN` / `THINKING...`), and CDP protanopia/deuteranopia/tritanopia/achromatopsia checks |
| **1.4.3 Contrast Minimum (AA)** | Text Contrast (`>= 4.5:1`) | **FAIL (`4.27:1` `REC-027`)** | **PASS (`>= 6.70:1` Light, `>= 9.15:1` Dark)** | Light `--color-text-secondary: #435269` measures **`6.91:1`** on Home; Dark `#B6C5DA` measures **`9.15:1`–`10.2:1`**; Primary CTAs measure **`6.70:1`** (Light) and **`15.86:1`** (Dark) |
| **1.4.4 / 1.4.10 Reflow & Zoom (AA)** | `100%–200%` Zoom & `320px` Reflow | PARTIAL (`REC-021`) | **PASS** | Verified `0 px` horizontal overflow at `100%`, `125%`, `150%`, `200%` zoom and `320×568` (`400%` reflow of `1280px`); browser zoom never disabled |
| **2.1.1 / 2.1.2 Keyboard & No Trap (A)** | Full Keyboard Operability & `Escape` | **FAIL (`REC-019`)** | **PASS** | `AccessibleDialogDirective` provides `Escape` dismissal and cyclic `Tab`/`Shift+Tab`; `.move-choices` provides `<15` tab-stop gameplay without 225 grid stops |
| **2.3.3 Animation from Interactions** | `prefers-reduced-motion: reduce` | PASS | **PASS** | Preserved CSS + `AnimationQualityService` OS media listener + manual `REDUCED_MOTION` setting (`~70 ms` settle) |
| **2.4.3 / 2.4.7 Focus Order & Visible (AA)** | Dialog Focus & `:focus-visible` Ring | **FAIL (`REC-019`)** | **PASS** | Initial focus moves to `[data-dialog-autofocus]`, background gets `aria-hidden="true"`, focus restores to trigger on close; `3px` high-contrast `:focus-visible` ring |
| **2.5.8 Target Size Minimum (AA)** | Pointer Targets (`>= 24×24 CSS px`) | **FAIL (`16px` `REC-027`)** | **PASS** | Primary shell/setup/modal controls measure `44×44 px` (`30–40 px >= 24 px` on compact game chrome), and `.move-choices` pills (`>= 28–40 px`) are now rendered for **all** `>= 1` legal token moves |
| **4.1.3 Status Messages (AA)** | Polite/Alert Live Regions | PASS | **PASS** | `aria-live="polite"` on `.announcement` & `.move-choices-slot`; `role="alert"` on validation errors & multi-tab conflicts |

## 2. Documented Accessibility Limitations

- Live screen-reader audio output verification with NVDA/JAWS (Windows), VoiceOver (macOS/iOS), and TalkBack (Android) remains **`UNVERIFIED`** until manual assistive-technology QA in Phase 06/08.
