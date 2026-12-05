# 28 — Phase 07 Implementation Handoff: Statistics & Player Progression (`Section 14`)

- **Organization:** SMVM Software | **Project:** Ludo Arena
- **Target Phase:** **Phase 07 — Local Statistics & Player Progression**
- **Prerequisite Baseline:** `feature/phase-06-native-android` (Web PWA + Native Android Capacitor `7.6.11`, `DurableCheckpoint` `fsync` atomic storage + `BrowserStorageAdapter`, `AggregateMatchStats` already tracked per match).

---

## 1. Existing Foundation Available for Phase 07

1. **Per-Match `AggregateMatchStats` (`src/app/core/models/session.models.ts` & `GameEngine.stats`):**
   - Already tracks `totalRolls`, `totalMoves`, `totalCaptures`, and `totalSixes` per match with saturating counters independent of the 250-entry `BoundedRingBuffer` history cap, and surfaces them on `WinnerCelebrationComponent`.
2. **Cross-Platform Durable Storage Seam (`PRIMARY_STORAGE_ADAPTER`):**
   - `ResilientStorageAdapter` seamlessly backs onto `NativeStorageAdapter` (`DurableCheckpoint` `fsync` + legacy `SharedPreferences` on Android) and `BrowserStorageAdapter` (`localStorage` on Web/PWA). Adding `'ludo-arena-stats'` (`STATS_STORAGE_KEY`) to `PRELOADED_KEYS` in `NativeStorageAdapter` gives instant synchronous read + durable serialized native write parity across Web and Android!

---

## 2. Phase 07 Architectural Requirements & Guardrails

1. **Strict Separation of Classic vs. Disclosed Advantage Statistics (Non-Negotiable):**
   - Career win rates, six-roll frequencies, and leaderboards **must partition `gameMode: 'classic'` separately from `gameMode: 'advantage'`** (`mild`, `strong`, `custom`) so asymmetric probability modes never skew Classic fairness metrics.
   - Partition **Human vs. Computer (`Easy` / `Medium` / `Hard`)** statistics separately from all-human pass-and-play matches.
2. **Versioned Schema & Bounded Retention Policy (`PersistedCareerStatsV1`):**
   - Cap recent completed-match history to a bounded ring buffer (e.g., `MAX_COMPLETED_MATCH_RECORDS = 100`, `< 32 kB` serialized JSON) while maintaining compact lifetime aggregate counters per local profile (`matchesPlayed`, `wins`, `rankDistribution: [1st, 2nd, 3rd, 4th]`, `tokensFinished`, `capturesMade`, `fastestWinTurns`).
   - Validate all loaded payloads against prototype-pollution keys and finite integer bounds; preserve unknown future schema versions non-destructively.
3. **Local Player Profiles, Achievements & Progression (Zero Gambling / Zero Monetization):**
   - Purely skill/milestone local achievements (e.g., *First Victory*, *Tactical Sweep — Win vs Hard AI in Classic Mode*, *Safe Haven*, *Zero Losses Finish*) and local cosmetic rank badges — **strictly zero real-money gaming, wagering, loot boxes, ads, or external telemetry**.
4. **Privacy, Accessibility & Performance Targets:**
   - Provide explicit user-controlled **Reset Statistics** confirmation independent of active match saves (`ludo-arena-save`) and preferences (`ludo-arena-prefs`).
   - Render statistics views across all 14 mandatory viewports + Android portrait/landscape with WCAG 2.2 AA contrast, keyboard/dialog accessibility, and `< 5 ms` `p95` match-completion recording overhead.

Deduplicate completion by session ID and commit a history entry with its lifetime counters in a single versioned payload. Assign stable local profile IDs independent of editable display names. Filter history by profile, date, mode and opponent. Specify migration fixtures and retry an interrupted archive without double-counting the winner. Test retention at its boundary and equivalent web and Android restore results before exposing the statistics view.
