# 05 — Complete Home Screen Redesign (`P05.3`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/app.html`, `src/app/app.ts`, `src/app/app.css`
- **Visual Evidence:** `audit/phase-05/evidence/after/01-home-light-1366x768.png`, `04-home-dark-1366x768.png`, `08-save-exit-continue-home-1366x768.png`

---

## 1. Information Hierarchy & Mode Clarity

The redesigned Home screen provides an immediate, commercial-grade game launch experience using only genuine implemented functionality:

1. **Top Bar (`.home-topbar`):** Ludo Arena brand crest pill on desktop plus `44×44 px` quick controls for Sound (`toggleSound()`), Theme (`toggleTheme()`), How to Play (`openRules()`), and Game Settings (`openSettings()`).
2. **Hero Stage (`.hero-stage`):** Original `ludo-arena-logo.svg` crest artwork, `PLAY • PLAN • CONQUER` eyebrow, high-contrast `Ludo Arena` wordmark, and clear local/offline positioning.
3. **Resumable & Completed Match Cards (`.resume-card`):**
   - When `resumableSummary()` is present: displays `SAVED MATCH READY`, explicit storage durability badge (`Saved on Device` vs `Session Memory Only`), player count, dice mode, active player turn, primary `Continue Game` CTA, and `Discard` confirmation button.
   - When `unsupportedSaveVersion()` is present: displays non-destructive schema alert (`vXX`) with explicit discard action.
   - When `hasCompletedMatch()` is present: offers instant one-tap `Replay Last Match`.
4. **Distinct Launch Actions (`.home-actions`):**
   - **Play Offline / New Custom Match** (`setup(0)`): Full 2–4 player custom match configuration.
   - **Play with Friends** (`setupFriendsPassAndPlay()`): Pre-selects 4-player all-human local Pass & Play on the same device (eliminating the previous duplicate button ambiguity without implying online multiplayer).
   - **Play vs Computer** (`setup(1)`): Pre-configures solo human vs tactical AI opponent.
5. **Conditional PWA Install & Honest Readiness Footer:**
   - Displays `Install App` only when `PwaInstallService.showInstallAction()` is genuinely supported (`beforeinstallprompt` or iOS Safari manual hint), never when already running in standalone mode.
   - `.home-status-strip` reports real `Offline-Ready PWA` / `Offline Mode Active` and `Local Save Enabled` / `Memory-Only Session` status without fake online player counts, coins, or XP.
