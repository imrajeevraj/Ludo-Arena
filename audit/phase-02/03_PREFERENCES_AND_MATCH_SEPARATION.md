# 03 — Preferences and Match Storage Separation (`P02.2` / `REC-014`)

- **Defect Closed:** `REC-014` (*High — Home/Setup settings operations overwrite or create invalid saved matches*)
- **Implemented Modules:**
  - `src/app/core/models/preferences.models.ts`
  - `src/app/core/services/preferences.service.ts`
  - `src/app/core/state/game-session.facade.ts` (`saveCheckpoint` Valid Session Write Guard)
  - `src/app/app.ts` & `src/app/app.html`
- **Verification Suites:**
  - `src/app/core/services/preferences.service.spec.ts`
  - `src/app/core/state/game-session.facade.spec.ts`
  - `src/tests/regression/persistence/persistence-integrity.regression.spec.ts` (`REC-014`)

---

## 1. Independent Storage Domains

Phase 02 establishes strict key-level and service-level separation between user preferences and gameplay snapshots:

| Domain | Storage Key | Schema Version | Owning Service | Lifecycle Scope |
|---|---|---:|---|---|
| **User Preferences** | `ludo-arena-prefs` | `version: 1` | `PreferencesService` | Global user defaults across sessions |
| **Legacy Preference Mirrors** | `ludo-arena-theme`, `ludo-arena-muted` | Scalar strings | `PreferencesService` | Read-migration source & compatibility mirror (`P02.2 §5`) |
| **Match Snapshot** | `ludo-arena-save` | `version: 2` (`V1` migrated) | `GamePersistenceService` / `GameSessionFacade` | Single initialized match (`ACTIVE` / `PAUSED` / `COMPLETED`) |

---

## 2. `UserPreferences` Model & Reactive Signals

```typescript
export interface UserPreferences {
  version: 1;
  theme: 'light' | 'dark';
  muted: boolean;
  defaultDifficulty: 'easy' | 'medium' | 'hard';
  defaultMaxConsecutiveSixes: number;
}
```

`PreferencesService` exposes read-only Angular Signals (`preferences`, `theme`, `isDarkTheme`, `muted`, `defaultDifficulty`, `defaultMaxConsecutiveSixes`) and validates all untrusted JSON inputs (including prototype-pollution key rejection and integer range bounds `0..6` for `defaultMaxConsecutiveSixes`).

---

## 3. Four-Tier Configuration Isolation (`P02.2 §3`)

1. **Global User Defaults (`PreferencesService`):** Persisted in `ludo-arena-prefs`. Editing theme, sound, default difficulty, or default consecutive-sixes rules on the Home or Setup screens updates `ludo-arena-prefs` **without touching `ludo-arena-save`**.
2. **Setup-Screen Draft State (`App` setup fields):** Initialized from `PreferencesService` defaults when entering Setup (`App.setup()`), allowing pre-match customization without affecting any previously saved match.
3. **Active Match Configuration (`GameSessionStore.configuration`):** Deeply frozen `MatchConfiguration` created when a match starts (`createAndStartSession`) or restores (`hydrateValidatedSnapshot`). Mid-match rule edits in Game Settings (`onMaxConsecutiveSixesSettingChange` / `onDifficultySettingChange`) update the active match **only** when `screen === 'game' && sessionStore.lifecycle() === 'ACTIVE'`.
4. **Completed Match Configuration (`GameSessionStore.completedSnapshot`):** Preserved independently so replaying a completed match (`Play Again`) reproduces that match's exact rules even if global user preferences were changed afterward.

---

## 4. Valid Session Write Guard (`P02.2 §4`)

Before `GameSessionFacade.saveCheckpoint()` serializes or writes `ludo-arena-save`, it enforces all six preconditions:

1. `store.lifecycle()` is `'ACTIVE'`, `'PAUSED'`, or `'COMPLETED'` (rejects `'NONE'`, `'CONFIGURING'`, `'DISCARDED'`).
2. `store.sessionId()` is non-null and matches `/^[A-Za-z0-9._:-]{1,128}$/`.
3. `store.configuration()` is present and deeply frozen.
4. `engine.players.length` is between `2` and `4`.
5. `validatePersistedGameV2(snapshot)` passes all structural and cross-field engine invariants.
6. Optimistic revision/ownership checks confirm the write belongs to the current authoritative session.

---

## 5. Idempotent Legacy Preference Migration Policy (`P02.2 §5`)

- On `PreferencesService.loadAndMigrate()`:
  - If a valid `ludo-arena-prefs` (`version: 1`) entry exists, it is authoritative.
  - Otherwise, `PreferencesService` reads and validates `ludo-arena-theme` (`'light' | 'dark'`) and `ludo-arena-muted` (`'true' | 'false'`), constructs a validated `UserPreferences` v1 object, and writes `ludo-arena-prefs` first.
- Per `P02.2 §5` (*"retain them safely under a documented compatibility policy"*), `PreferencesService` keeps `ludo-arena-theme` and `ludo-arena-muted` synchronized after writing `ludo-arena-prefs`, preserving backward compatibility with Phase 01 UI verification tests while keeping `ludo-arena-prefs` authoritative.
