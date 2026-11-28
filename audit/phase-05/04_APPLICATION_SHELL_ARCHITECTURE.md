# 04 — Responsive Application Shell & Navigation Architecture (`P05.2`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation Files:** `src/app/app.ts`, `src/app/app.html`, `src/app/app.css`, `src/styles.css`, `src/index.html`, `src/app/app.config.ts`

---

## 1. Shell Architecture & State Ownership

- **Single Source of Session Truth:** The application shell consumes session state strictly through `GameSessionFacade`, `GameSessionStore`, `PreferencesService`, `AnimationCoordinatorService`, and `PwaInstallService` without duplicating match state inside presentation components.
- **Unused Router Removal (`REC-029` & `P05.12`):** Removed unused `provideRouter(routes)` and `src/app/app.routes.ts` from `src/app/app.config.ts`, eliminating `@angular/router` from the eager initial bundle (`-36.81 kB` net initial bundle reduction even after adding all Phase 05 features).
- **Removal of Global `overflow-x: hidden` Suppression (`P05.2`):** Removed `overflow-x: hidden` from `html, body` in `src/styles.css` so layout integrity is achieved through genuine CSS Grid/Flexbox containment rather than clipping overflow.
- **Dynamic Viewport & Display Cutout Readiness:** Configured `viewport-fit=cover` in `src/index.html` (without `maximum-scale` or `user-scalable=no`, preserving `100%–400%` browser zoom) and applied `100svh`/`100dvh` units plus `--safe-top/right/bottom/left` (`env(safe-area-inset-*, 0px)`) padding across `.home-screen`, `.setup-screen`, and `.game-screen` in preparation for Phase 06 Android integration.
- **Predictable Non-Destructive Navigation:**
  - `Back` from Setup (`backHome()`) refreshes stored summaries without overwriting or deleting an existing saved match.
  - `Save & Exit` from active gameplay checkpoints the current session (`pauseSession`) and surfaces honest storage durability status (`Game saved.` vs memory-only warning).
  - Starting a new match or discarding/restarting a session prompts an accessible confirmation dialog before replacing progress.
