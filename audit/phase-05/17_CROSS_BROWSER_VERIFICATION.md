# 17 — Cross-Browser, 14-Viewport & 27-Workflow Verification (`P05.13`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Machine-Readable Evidence:** `audit/phase-05/browser-verification.json`, `audit/phase-05/evidence/browser/phase05-full-browser-verification.json`

---

## 1. Cross-Browser Verification Matrix

| Browser / Platform | Status | Tested Version / Details | Key Results |
|---|---|---|---|
| **Google Chrome / Chromium** | **`VERIFIED`** | `158.0.8127.37` (Windows `x64`) | `14/14` mandatory + `6/6` intermediate viewports PASS, `27/27` workflows PASS, `0` page errors |
| **Microsoft Edge** | **`VERIFIED`** | Installed Windows `msedge.exe` (Chromium) | `844×390` (`0 px` overflow, `294 px` board, `0` overlaps) & `1366×768` (`0 px` overflow, `624 px` board) PASS |
| **Mozilla Firefox** | **`UNVERIFIED`** | Binary not installed on host | Uses standard W3C CSS Grid, `dvh`/`svh`, and SVG; requires dedicated Firefox QA runner in Phase 08/09 |
| **WebKit / Safari** | **`UNVERIFIED`** | Windows host without macOS/iOS Safari | Added `180×180` PNG `apple-touch-icon` & `-webkit-text-size-adjust: 100%`; physical Safari remains unverified |
| **Physical Android Chrome** | **`UNVERIFIED`** | Deferred to Phase 06 | Desktop Chrome mobile emulation verified (`0 px` overflow); never equated with physical Android hardware |
| **Physical iOS Safari** | **`UNVERIFIED`** | No physical iOS device attached | Explicitly classified unverified per `P05.13` |

---

## 2. All 27 Mandatory End-to-End Browser Workflows (`27 / 27 PASS`)

| # | Workflow | Verdict | Key Verified Evidence |
|---:|---|---|---|
| 1–3 | Home -> 2P Human, 3P Mixed, 4P Pass & Play | **PASS** | `2`, `3`, and `4` player panels rendered accurately |
| 4–6 | Human vs `Easy`, `Medium`, `Hard` AI | **PASS** | Live browser AI turns resolved cleanly back to Human |
| 7 | Custom probability setup & reset (`42%/12%` -> `35%/8%`) | **PASS** | Normalized odds disclosed & `.advantage-tag` rendered |
| 8–10 | Save & Exit, Continue without reload, Resume after reload | **PASS** | Session hydrated deterministically |
| 11 | Replay preserving configuration (`Advantage` 4P) | **PASS** | Preserved mode & players with fresh session |
| 12 | Restart confirmation workflow | **PASS** | Confirmation modal guarded & returned to Setup |
| 13–15 | Settings in Home, Settings in Game, Theme switching | **PASS** | `ludo-arena-save` preserved byte-for-byte (`true`) |
| 16–19 | Mobile portrait (`390×844`), landscape (`844×390`), Tablet (`1024×768`), Desktop (`1920×1080`) | **PASS** | `0 px` horiz/vert overflow across all device classes |
| 20 | Complete Keyboard-Only Match (`Tab` + `Enter`) | **PASS** | Completed & replayed in `< 15` tab stops (`0` clicks) |
| 21 | Reduced-motion gameplay (`prefers-reduced-motion: reduce`) | **PASS** | Settled cleanly without disorienting motion |
| 22 | Storage `SecurityError` & memory-only gameplay + Continue | **PASS** | `.storage-warning-banner` + in-session resume |
| 23 | True Offline PWA startup, SVG assets & `Hard` AI | **PASS** | `setOffline(true)` reload + cached SVGs & lazy AI chunks |
| 24 | Game completion & Winner presentation (`victory-trophy.svg`) | **PASS** | Trophy SVG + `AggregateMatchStats` rendered |
| 25 | Backgrounding & foreground recovery during 6-step hop | **PASS** | Fast-forwarded & persisted cleanly |
| 26 | Viewport resize (`1366×768 -> 768×1024`) during dice roll | **PASS** | Settled without lock or drift |
| 27 | Orientation rotation (`390×844 -> 844×390`) mid-hop | **PASS** | Landed at pos `8` with `0 px` landscape overflow |
