import type { VisualQualityMode } from '../animation/animation-quality.service';
import type { AnimationSpeed } from '../animation/animation-speed.service';
import {
  MAX_GAMEPLAY_GAIN,
  MIN_GAMEPLAY_GAIN,
  type UserPreferences
} from '../models/preferences.models';
import { hasDangerousPrototypeKeys } from './game-save-validator';

export const VALID_QUALITY_MODES = new Set<VisualQualityMode>([
  'AUTO',
  'HIGH',
  'BALANCED',
  'LOW',
  'REDUCED_MOTION'
]);

export const VALID_ANIMATION_SPEEDS = new Set<AnimationSpeed>([
  'fast',
  'normal',
  'relaxed',
  'cinematic'
]);

export function isValidPreferencesObject(value: unknown): value is UserPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (hasDangerousPrototypeKeys(value)) return false;
  const p = value as Partial<UserPreferences>;
  const validOptionalQuality =
    p.visualQuality === undefined || VALID_QUALITY_MODES.has(p.visualQuality);
  const validOptionalSpeed =
    p.animationSpeed === undefined || VALID_ANIMATION_SPEEDS.has(p.animationSpeed);
  const validOptionalVolume =
    p.volume === undefined ||
    (typeof p.volume === 'number' && Number.isFinite(p.volume) && p.volume >= 0 && p.volume <= 1);
  const validOptionalGameplayGain =
    p.gameplayGain === undefined ||
    (typeof p.gameplayGain === 'number' &&
      Number.isFinite(p.gameplayGain) &&
      p.gameplayGain >= MIN_GAMEPLAY_GAIN &&
      p.gameplayGain <= MAX_GAMEPLAY_GAIN);
  const validOptionalMusicVolume =
    p.musicVolume === undefined ||
    (typeof p.musicVolume === 'number' &&
      Number.isFinite(p.musicVolume) &&
      p.musicVolume >= 0 &&
      p.musicVolume <= 1);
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
    validOptionalSpeed &&
    validOptionalVolume &&
    validOptionalGameplayGain &&
    validOptionalMusicVolume &&
    validOptionalHaptics
  );
}
