import { Injectable, Optional, computed, signal } from '@angular/core';
import { VisualQualityMode } from '../animation/animation-quality.service';
import type { AnimationSpeed } from '../animation/animation-speed.service';
import { Difficulty } from '../models/game.models';
import {
  DEFAULT_GAMEPLAY_GAIN,
  DEFAULT_MASTER_VOLUME,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_USER_PREFERENCES,
  LEGACY_MUTED_KEY,
  LEGACY_THEME_KEY,
  MAX_GAMEPLAY_GAIN,
  MIN_GAMEPLAY_GAIN,
  PREFS_STORAGE_KEY,
  ThemePreference,
  UserPreferences
} from '../models/preferences.models';
import {
  isValidPreferencesObject,
  VALID_ANIMATION_SPEEDS,
  VALID_QUALITY_MODES
} from '../persistence/preferences-validator';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';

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
  if (parsed.animationSpeed !== undefined && VALID_ANIMATION_SPEEDS.has(parsed.animationSpeed)) {
    clean.animationSpeed = parsed.animationSpeed;
  }
  if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
    clean.volume = Math.min(1, Math.max(0, Number(parsed.volume.toFixed(2))));
  }
  if (typeof parsed.gameplayGain === 'number' && Number.isFinite(parsed.gameplayGain)) {
    clean.gameplayGain = Math.min(
      MAX_GAMEPLAY_GAIN,
      Math.max(MIN_GAMEPLAY_GAIN, Number(parsed.gameplayGain.toFixed(2)))
    );
  }
  if (typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)) {
    clean.musicVolume = Math.min(1, Math.max(0, Number(parsed.musicVolume.toFixed(2))));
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
  readonly animationSpeed = computed<AnimationSpeed>(
    () => this.prefsState().animationSpeed ?? 'relaxed'
  );
  readonly volume = computed<number>(() => this.prefsState().volume ?? DEFAULT_MASTER_VOLUME);
  readonly gameplayGain = computed<number>(
    () => this.prefsState().gameplayGain ?? DEFAULT_GAMEPLAY_GAIN
  );
  readonly musicVolume = computed<number>(
    () => this.prefsState().musicVolume ?? DEFAULT_MUSIC_VOLUME
  );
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

  updateAnimationSpeed(speed: AnimationSpeed): void {
    if (!VALID_ANIMATION_SPEEDS.has(speed)) return;
    const next: UserPreferences = { ...this.prefsState(), animationSpeed: speed };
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

  updateGameplayGain(gain: number): void {
    if (typeof gain !== 'number' || !Number.isFinite(gain)) return;
    const clamped = Math.min(
      MAX_GAMEPLAY_GAIN,
      Math.max(MIN_GAMEPLAY_GAIN, Number(gain.toFixed(2)))
    );
    const next: UserPreferences = { ...this.prefsState(), gameplayGain: clamped };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  updateMusicVolume(volume: number): void {
    if (typeof volume !== 'number' || !Number.isFinite(volume)) return;
    const clamped = Math.min(1, Math.max(0, Number(volume.toFixed(2))));
    const next: UserPreferences = { ...this.prefsState(), musicVolume: clamped };
    this.prefsState.set(next);
    this.persistCurrent(next);
  }

  restoreAudioDefaults(): UserPreferences {
    const next: UserPreferences = {
      ...this.prefsState(),
      muted: false,
      volume: DEFAULT_MASTER_VOLUME,
      gameplayGain: DEFAULT_GAMEPLAY_GAIN,
      musicVolume: DEFAULT_MUSIC_VOLUME
    };
    this.prefsState.set(next);
    this.persistCurrent(next);
    return next;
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
