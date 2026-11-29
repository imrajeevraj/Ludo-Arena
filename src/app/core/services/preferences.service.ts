import { Injectable, Optional, computed, signal } from '@angular/core';
import { VisualQualityMode } from '../animation/animation-quality.service';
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

const VALID_QUALITY_MODES = new Set<VisualQualityMode>([
  'AUTO',
  'HIGH',
  'BALANCED',
  'LOW',
  'REDUCED_MOTION'
]);

function isValidPreferencesObject(value: unknown): value is UserPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (hasDangerousPrototypeKeys(value)) return false;
  const p = value as Partial<UserPreferences>;
  const validOptionalQuality =
    p.visualQuality === undefined || VALID_QUALITY_MODES.has(p.visualQuality);
  const validOptionalVolume =
    p.volume === undefined ||
    (typeof p.volume === 'number' && Number.isFinite(p.volume) && p.volume >= 0 && p.volume <= 1);
  const validOptionalHaptics =
    p.hapticsEnabled === undefined || typeof p.hapticsEnabled === 'boolean';
  return (
    p.version === 1 &&
    (p.theme === 'light' || p.theme === 'dark') &&
    typeof p.muted === 'boolean' &&
    (p.defaultDifficulty === 'easy' ||
      p.defaultDifficulty === 'medium' ||
      p.defaultDifficulty === 'hard') &&
    typeof p.defaultMaxConsecutiveSixes === 'number' &&
    Number.isInteger(p.defaultMaxConsecutiveSixes) &&
    p.defaultMaxConsecutiveSixes >= 0 &&
    p.defaultMaxConsecutiveSixes <= 6 &&
    validOptionalQuality &&
    validOptionalVolume &&
    validOptionalHaptics
  );
}

function sanitizeCleanPrefs(parsed: UserPreferences): UserPreferences {
  const clean: UserPreferences = {
    version: 1,
    theme: parsed.theme,
    muted: parsed.muted,
    defaultDifficulty: parsed.defaultDifficulty,
    defaultMaxConsecutiveSixes: parsed.defaultMaxConsecutiveSixes
  };
  if (parsed.visualQuality !== undefined && VALID_QUALITY_MODES.has(parsed.visualQuality)) {
    clean.visualQuality = parsed.visualQuality;
  }
  if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
    clean.volume = Math.min(1, Math.max(0, Number(parsed.volume.toFixed(2))));
  }
  if (typeof parsed.hapticsEnabled === 'boolean') {
    clean.hapticsEnabled = parsed.hapticsEnabled;
  }
  return clean;
}

@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly storage: ResilientStorageAdapter;
  private readonly prefsState = signal<UserPreferences>({ ...DEFAULT_USER_PREFERENCES });

  readonly preferences = this.prefsState.asReadonly();
  readonly theme = computed<ThemePreference>(() => this.prefsState().theme);
  readonly isDarkTheme = computed<boolean>(() => this.prefsState().theme === 'dark');
  readonly muted = computed<boolean>(() => this.prefsState().muted);
  readonly defaultDifficulty = computed<Difficulty>(() => this.prefsState().defaultDifficulty);
  readonly defaultMaxConsecutiveSixes = computed<number>(
    () => this.prefsState().defaultMaxConsecutiveSixes
  );
  readonly visualQuality = computed<VisualQualityMode>(
    () => this.prefsState().visualQuality ?? 'AUTO'
  );
  readonly volume = computed<number>(() => this.prefsState().volume ?? 0.8);
  readonly hapticsEnabled = computed<boolean>(() => this.prefsState().hapticsEnabled ?? true);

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
          const clean = sanitizeCleanPrefs(parsed);
          this.prefsState.set(clean);
          return clean;
        }
      } catch {
        // Corrupt preferences JSON -> fall through to legacy check / safe defaults
      }
    }

    const legacyThemeRes = this.storage.getItem(LEGACY_THEME_KEY);
    const legacyMutedRes = this.storage.getItem(LEGACY_MUTED_KEY);
    const hasLegacyTheme =
      legacyThemeRes.ok && (legacyThemeRes.value === 'dark' || legacyThemeRes.value === 'light');
    const hasLegacyMuted =
      legacyMutedRes.ok && (legacyMutedRes.value === 'true' || legacyMutedRes.value === 'false');

    const migrated: UserPreferences = {
      version: 1,
      theme: hasLegacyTheme
        ? (legacyThemeRes.value as ThemePreference)
        : DEFAULT_USER_PREFERENCES.theme,
      muted: hasLegacyMuted ? legacyMutedRes.value === 'true' : DEFAULT_USER_PREFERENCES.muted,
      defaultDifficulty: DEFAULT_USER_PREFERENCES.defaultDifficulty,
      defaultMaxConsecutiveSixes: DEFAULT_USER_PREFERENCES.defaultMaxConsecutiveSixes
    };

    this.prefsState.set(migrated);

    if (hasLegacyTheme || hasLegacyMuted) {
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

  updateVisualQuality(mode: VisualQualityMode): void {
    if (!VALID_QUALITY_MODES.has(mode)) return;
    const next: UserPreferences = { ...this.prefsState(), visualQuality: mode };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  updateVolume(volume: number): void {
    if (typeof volume !== 'number' || !Number.isFinite(volume)) return;
    const clamped = Math.min(1, Math.max(0, Number(volume.toFixed(2))));
    const next: UserPreferences = { ...this.prefsState(), volume: clamped };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  updateHapticsEnabled(enabled: boolean): void {
    const next: UserPreferences = { ...this.prefsState(), hapticsEnabled: Boolean(enabled) };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  toggleHaptics(): boolean {
    const nextEnabled = !this.hapticsEnabled();
    this.updateHapticsEnabled(nextEnabled);
    return nextEnabled;
  }

  resetPreferences(): UserPreferences {
    const reset: UserPreferences = { ...DEFAULT_USER_PREFERENCES };
    this.prefsState.set(reset);
    this.persistCurrent(reset);
    return reset;
  }

  syncFromExternalStorage(): void {
    const raw = this.storage.getItem(PREFS_STORAGE_KEY);
    if (!raw.ok || raw.value === null) return;
    try {
      const parsed = JSON.parse(raw.value) as unknown;
      if (isValidPreferencesObject(parsed)) {
        this.prefsState.set(sanitizeCleanPrefs(parsed));
      }
    } catch {
      // Ignore malformed external write
    }
  }

  private persistCurrent(prefs: UserPreferences): boolean {
    try {
      const serialized = JSON.stringify(prefs);
      const res = this.storage.setItem(PREFS_STORAGE_KEY, serialized);
      this.storage.setItem(LEGACY_THEME_KEY, prefs.theme);
      this.storage.setItem(LEGACY_MUTED_KEY, String(prefs.muted));
      return res.ok && res.durable;
    } catch {
      return false;
    }
  }
}
