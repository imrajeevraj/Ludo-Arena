# 13 — Winner Celebration & Replay Experience (`P05.9`)

- **Organization:** SMVM Software | **Project:** Ludo Arena — Phase 05
- **Implementation File:** `src/app/features/game/winner-celebration.component.ts`
- **Visual Evidence:** `audit/phase-05/evidence/after/15-winner-screen-1366x768.png`, `audit/phase-05/evidence/screenshots/mobile-landscape/winner-844x390.png`

---

## 1. Original Victory Presentation & Factual Match Telemetry

- **Original Golden Chalice Artwork:** Replaced the platform-dependent `🏆` `<text>` glyph with the original vector `public/assets/effects/victory-trophy.svg` paired with the winning player's SVG crest avatar (`avatar-<color>.svg`).
- **Verified Aggregate Match Statistics (`AggregateMatchStats`):** Displays `Total Rolls`, `Captures`, and `Sixes Rolled` sourced directly from `engine.stats` (saturating whole-match counters introduced in Phase 02 — never truncated by the 250-entry turn history ring buffer, and zero fictional coins, XP, or ranking points).
- **Complete Standings (`orderedStandings`):** Displays `#1..#N` rankings with color dots, player names, and individual `X/4 Home · ⚔ Y` metrics, appending any unranked trailing player in multi-player games cleanly.
- **Immediate, Accessible Post-Match Actions:**
  - `Play Again` (`data-dialog-autofocus`, invokes `replayMatch()` preserving frozen `MatchConfiguration`, custom names/colors/probabilities/difficulty, and generating a fresh `sessionId` without overwriting global `ludo-arena-prefs`).
  - `New Setup` (`restart()`).
  - `Return Home` (`backHome()`).
  - `Inspect final board` (`×` button or `Escape` key via `appAccessibleDialog`), dismissing the overlay to view the final board while surfacing a `Results & Replay` button in `.game-footer` to reopen the summary at any time.
