import { VisualQualityMode } from '../animation/animation-quality.service';
import type { AnimationSpeed } from '../animation/animation-speed.service';
import { Difficulty } from './game.models';

export const PREFS_STORAGE_KEY = 'ludo-arena-prefs';
export const LEGACY_THEME_KEY = 'ludo-arena-theme';
export const LEGACY_MUTED_KEY = 'ludo-arena-muted';

export type ThemePreference = 'light' | 'dark';

export const DEFAULT_MASTER_VOLUME = 0.8;
export const DEFAULT_GAMEPLAY_GAIN = 2.5;
export const DEFAULT_MUSIC_VOLUME = 0.4;
export const MIN_GAMEPLAY_GAIN = 0;
export const MAX_GAMEPLAY_GAIN = 3;

export interface UserPreferences {
  version: 1;
  theme: ThemePreference;
  muted: boolean;
  defaultDifficulty: Difficulty;
  defaultMaxConsecutiveSixes: number;
  visualQuality?: VisualQualityMode;
  animationSpeed?: AnimationSpeed;
  volume?: number;
  gameplayGain?: number;
  musicVolume?: number;
  hapticsEnabled?: boolean;
}

export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferences> = Object.freeze({
  version: 1,
  theme: 'light',
  muted: false,
  defaultDifficulty: 'medium',
  defaultMaxConsecutiveSixes: 3
});
