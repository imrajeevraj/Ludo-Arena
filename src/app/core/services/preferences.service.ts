import { Injectable, Optional, computed, signal } from '@angular/core';
import { Difficulty } from '../models/game.models';
import {
  DEFAULT_USER_PREFERENCES,
  LEGACY_MUTED_KEY,
  LEGACY_THEME_KEY,
  PREFS_STORAGE_KEY,
  ThemePreference,
  UserPreferences
} from '../models/preferences.models';
import { hasDangerousPrototypeKeys } from '../persistence/game-save-validator';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';

function isValidPreferencesObject(value: unknown): value is UserPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (hasDangerousPrototypeKeys(value)) return false;
  const p = value as Partial<UserPreferences>;
  return (
    p.version === 1 &&
    (p.theme === 'light' || p.theme === 'dark') &&
    typeof p.muted === 'boolean' &&
    (p.defaultDifficulty === 'easy' || p.defaultDifficulty === 'medium' || p.defaultDifficulty === 'hard') &&
    typeof p.defaultMaxConsecutiveSixes === 'number' &&
    Number.isInteger(p.defaultMaxConsecutiveSixes) &&
    p.defaultMaxConsecutiveSixes >= 0 &&
    p.defaultMaxConsecutiveSixes <= 6
  );
}

/**
 * Dedicated user-preferences service (`ludo-arena-prefs`) cleanly isolated from match storage (`ludo-arena-save`)
 * per P02.2 / REC-014.
 *
 * Legacy Compatibility Policy (P02.2 §5):
 * - `ludo-arena-prefs` (`version: 1`) is the primary authoritative preference store.
 * - When `ludo-arena-prefs` is absent, valid legacy `ludo-arena-theme` and `ludo-arena-muted` entries are
 *   idempotently migrated into `ludo-arena-prefs` first.
 * - Legacy keys (`ludo-arena-theme`, `ludo-arena-muted`) are safely retained as synchronized compatibility
 *   mirrors after writing `ludo-arena-prefs`, preserving backward compatibility with Phase 01 UI verification
 *   without ever touching `ludo-arena-save`.
 */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly storage: ResilientStorageAdapter;
  private readonly prefsState = signal<UserPreferences>({ ...DEFAULT_USER_PREFERENCES });

  readonly preferences = this.prefsState.asReadonly();
  readonly theme = computed<ThemePreference>(() => this.prefsState().theme);
  readonly isDarkTheme = computed<boolean>(() => this.prefsState().theme === 'dark');
  readonly muted = computed<boolean>(() => this.prefsState().muted);
  readonly defaultDifficulty = computed<Difficulty>(() => this.prefsState().defaultDifficulty);
  readonly defaultMaxConsecutiveSixes = computed<number>(() => this.prefsState().defaultMaxConsecutiveSixes);

  constructor(@Optional() storage?: ResilientStorageAdapter) {
    this.storage = storage ?? new ResilientStorageAdapter();
    this.loadAndMigrate();
  }

  loadAndMigrate(): UserPreferences {
    const existingRaw = this.storage.getItem(PREFS_STORAGE_KEY);
    if (existingRaw.ok && existingRaw.value !== null) {
      try {
        const parsed = JSON.parse(existingRaw.value) as unknown;
        if (isValidPreferencesObject(parsed)) {
          const clean: UserPreferences = {
            version: 1,
            theme: parsed.theme,
            muted: parsed.muted,
            defaultDifficulty: parsed.defaultDifficulty,
            defaultMaxConsecutiveSixes: parsed.defaultMaxConsecutiveSixes
          };
          this.prefsState.set(clean);
          return clean;
        }
      } catch {
        // Corrupt preferences JSON -> fall through to legacy check / safe defaults
      }
    }

    // Legacy key migration (`ludo-arena-theme` & `ludo-arena-muted`)
    const legacyThemeRes = this.storage.getItem(LEGACY_THEME_KEY);
    const legacyMutedRes = this.storage.getItem(LEGACY_MUTED_KEY);
    const hasLegacyTheme =
      legacyThemeRes.ok && (legacyThemeRes.value === 'dark' || legacyThemeRes.value === 'light');
    const hasLegacyMuted =
      legacyMutedRes.ok && (legacyMutedRes.value === 'true' || legacyMutedRes.value === 'false');

    const migrated: UserPreferences = {
      version: 1,
      theme: hasLegacyTheme ? (legacyThemeRes.value as ThemePreference) : DEFAULT_USER_PREFERENCES.theme,
      muted: hasLegacyMuted ? legacyMutedRes.value === 'true' : DEFAULT_USER_PREFERENCES.muted,
      defaultDifficulty: DEFAULT_USER_PREFERENCES.defaultDifficulty,
      defaultMaxConsecutiveSixes: DEFAULT_USER_PREFERENCES.defaultMaxConsecutiveSixes
    };

    this.prefsState.set(migrated);

    if (hasLegacyTheme || hasLegacyMuted) {
      // Write new `ludo-arena-prefs` first (P02.2 §5)
      this.persistCurrent(migrated);
    }

    return migrated;
  }

  updateTheme(theme: ThemePreference): void {
    if (theme !== 'light' && theme !== 'dark') return;
    const next: UserPreferences = { ...this.prefsState(), theme };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  toggleTheme(): ThemePreference {
    const nextTheme: ThemePreference = this.prefsState().theme === 'dark' ? 'light' : 'dark';
    this.updateTheme(nextTheme);
    return nextTheme;
  }

  updateMuted(muted: boolean): void {
    const next: UserPreferences = { ...this.prefsState(), muted: Boolean(muted) };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  toggleMuted(): boolean {
    const nextMuted = !this.prefsState().muted;
    this.updateMuted(nextMuted);
    return nextMuted;
  }

  updateDefaultDifficulty(difficulty: Difficulty): void {
    if (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') return;
    const next: UserPreferences = { ...this.prefsState(), defaultDifficulty: difficulty };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  updateDefaultMaxConsecutiveSixes(limit: number): void {
    if (!Number.isInteger(limit) || limit < 0 || limit > 6) return;
    const next: UserPreferences = { ...this.prefsState(), defaultMaxConsecutiveSixes: limit };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  resetPreferences(): UserPreferences {
    const reset: UserPreferences = { ...DEFAULT_USER_PREFERENCES };
    this.prefsState.set(reset);
    this.persistCurrent(reset);
    return reset;
  }

  /**
   * Refreshes reactive preferences when another browser tab updates `ludo-arena-prefs` (P02.8 §5).
   */
  syncFromExternalStorage(): void {
    const raw = this.storage.getItem(PREFS_STORAGE_KEY);
    if (!raw.ok || raw.value === null) return;
    try {
      const parsed = JSON.parse(raw.value) as unknown;
      if (isValidPreferencesObject(parsed)) {
        this.prefsState.set({ ...parsed });
      }
    } catch {
      // Ignore malformed external write
    }
  }

  private persistCurrent(prefs: UserPreferences): boolean {
    try {
      const serialized = JSON.stringify(prefs);
      // 1. Write primary versioned preferences object first
      const res = this.storage.setItem(PREFS_STORAGE_KEY, serialized);
      // 2. Retain legacy keys safely as synchronized read-only compatibility mirrors (P02.2 §5)
      this.storage.setItem(LEGACY_THEME_KEY, prefs.theme);
      this.storage.setItem(LEGACY_MUTED_KEY, String(prefs.muted));
      return res.ok && res.durable;
    } catch {
      return false;
    }
  }
}
