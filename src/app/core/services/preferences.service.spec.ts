import { beforeEach, describe, expect, it } from 'vitest';
import { SAVE_STORAGE_KEY } from '../models/persistence.models';
import {
  DEFAULT_USER_PREFERENCES,
  LEGACY_MUTED_KEY,
  LEGACY_THEME_KEY,
  PREFS_STORAGE_KEY
} from '../models/preferences.models';
import { BrowserStorageAdapter } from '../persistence/browser-storage.adapter';
import { MemoryStorageAdapter } from '../persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';
import { PreferencesService } from './preferences.service';

describe('P02.2 — PreferencesService & Match Storage Isolation (REC-014)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('initializes defaults cleanly and persists updates to ludo-arena-prefs without touching ludo-arena-save', () => {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ sentinel: 'preserved' }));
    const prefs = new PreferencesService();

    expect(prefs.preferences()).toEqual(DEFAULT_USER_PREFERENCES);
    prefs.toggleTheme();
    prefs.toggleMuted();
    prefs.updateDefaultDifficulty('hard');
    prefs.updateDefaultMaxConsecutiveSixes(0);

    expect(prefs.isDarkTheme()).toBe(true);
    expect(prefs.muted()).toBe(true);
    expect(prefs.defaultDifficulty()).toBe('hard');
    expect(prefs.defaultMaxConsecutiveSixes()).toBe(0);

    const storedPrefs = JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY)!);
    expect(storedPrefs).toEqual({
      version: 1,
      theme: 'dark',
      muted: true,
      defaultDifficulty: 'hard',
      defaultMaxConsecutiveSixes: 0
    });
    // Match save key was never modified!
    expect(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!)).toEqual({ sentinel: 'preserved' });
  });

  it('idempotently migrates legacy ludo-arena-theme and ludo-arena-muted keys and rejects invalid legacy values', () => {
    localStorage.setItem(LEGACY_THEME_KEY, 'dark');
    localStorage.setItem(LEGACY_MUTED_KEY, 'true');

    const prefs = new PreferencesService();
    expect(prefs.theme()).toBe('dark');
    expect(prefs.muted()).toBe(true);
    expect(JSON.parse(localStorage.getItem(PREFS_STORAGE_KEY)!)).toEqual({
      version: 1,
      theme: 'dark',
      muted: true,
      defaultDifficulty: 'medium',
      defaultMaxConsecutiveSixes: 3
    });

    // Calling loadAndMigrate repeatedly is 100% idempotent
    const secondPass = prefs.loadAndMigrate();
    expect(secondPass).toEqual(prefs.preferences());

    // Corrupt ludo-arena-prefs + bogus legacy values fall back safely to defaults
    localStorage.setItem(PREFS_STORAGE_KEY, '{not-json');
    localStorage.setItem(LEGACY_THEME_KEY, 'neon-purple');
    localStorage.setItem(LEGACY_MUTED_KEY, 'maybe');
    const recovered = prefs.loadAndMigrate();
    expect(recovered).toEqual(DEFAULT_USER_PREFERENCES);
  });

  it('ignores out-of-range inputs, supports resetPreferences, syncs external tab changes, and works in memory-only mode', () => {
    const prefs = new PreferencesService();
    prefs.updateTheme('invalid' as 'dark');
    prefs.updateDefaultDifficulty('impossible' as 'hard');
    prefs.updateDefaultMaxConsecutiveSixes(-2);
    prefs.updateDefaultMaxConsecutiveSixes(99);
    expect(prefs.preferences()).toEqual(DEFAULT_USER_PREFERENCES);

    // Simulate external tab write to ludo-arena-prefs
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        theme: 'dark',
        muted: false,
        defaultDifficulty: 'easy',
        defaultMaxConsecutiveSixes: 3
      })
    );
    prefs.syncFromExternalStorage();
    expect(prefs.theme()).toBe('dark');
    expect(prefs.defaultDifficulty()).toBe('easy');

    // Reset restores factory defaults
    expect(prefs.resetPreferences()).toEqual(DEFAULT_USER_PREFERENCES);

    // Works seamlessly when BrowserStorageAdapter is completely unavailable
    const memOnlyStorage = new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => undefined),
      new MemoryStorageAdapter()
    );
    const offlinePrefs = new PreferencesService(memOnlyStorage);
    expect(offlinePrefs.toggleTheme()).toBe('dark');
    expect(offlinePrefs.isDarkTheme()).toBe(true);
  });
});
