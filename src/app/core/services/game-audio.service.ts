import { Injectable, Optional } from '@angular/core';
import { AnimationQualityService, HapticEvent } from '../animation/animation-quality.service';
import {
  DEFAULT_GAMEPLAY_GAIN,
  DEFAULT_MASTER_VOLUME,
  DEFAULT_MUSIC_VOLUME,
  MAX_GAMEPLAY_GAIN,
  MIN_GAMEPLAY_GAIN
} from '../models/preferences.models';

export type GameSound =
  | 'roll'
  | 'move'
  | 'capture'
  | 'reverse-capture'
  | 'home'
  | 'dice-activate'
  | 'dice-tumble'
  | 'dice-settle'
  | 'token-takeoff'
  | 'token-land'
  | 'safe-star'
  | 'home-entry'
  | 'extra-turn'
  | 'turn-notify'
  | 'victory'
  | 'ui-tap';

export const SOUND_GAIN_MULTIPLIERS: Readonly<Record<GameSound, number>> = Object.freeze({
  roll: 3.0,
  'dice-activate': 3.0,
  'dice-tumble': 3.0,
  'dice-settle': 2.5,
  move: 2.5,
  'token-takeoff': 2.5,
  'token-land': 2.5,
  capture: 3.0,
  'reverse-capture': 2.5,
  home: 3.0,
  'home-entry': 3.0,
  'safe-star': 2.5,
  'extra-turn': 2.5,
  'turn-notify': 2.0,
  victory: 3.0,
  'ui-tap': 2.0
});

export interface AudioGraphDiagnostics {
  readonly initialized: boolean;
  readonly contextState: AudioContextState | 'uninitialized';
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly gameplayGain: number;
  readonly musicVolume: number;
  readonly hasCompressor: boolean;
  readonly compressorReductionDb: number;
  readonly activeVoices: number;
  readonly playedCount: number;
  readonly suppressedDuplicateCount: number;
  readonly lastEventSound: GameSound | null;
  readonly lastEventPeakLinear: number;
  readonly maxObservedPeakLinear: number;
  readonly clippedVoices: number;
}

const SOUND_TO_HAPTIC: Partial<Record<GameSound, HapticEvent>> = {
  roll: 'DICE_ROLL',
  'dice-activate': 'DICE_ROLL',
  'dice-settle': 'DICE_LANDING',
  'token-land': 'TOKEN_LANDING',
  capture: 'CAPTURE',
  home: 'TOKEN_FINISH',
  victory: 'VICTORY'
};

const RAPID_SOUNDS = new Set<GameSound>(['dice-tumble', 'token-takeoff', 'token-land', 'move']);
const RAPID_DEDUPE_MS = 22;
const DISCRETE_DEDUPE_MS = 60;
const MAX_CONCURRENT_VOICES = 8;
const LIMITER_THRESHOLD_DB = -6;
const LIMITER_RATIO = 12;
const SOFT_CEILING_LINEAR = 0.94;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function applyGainParam(node: GainNode | null, value: number, now = 0): void {
  if (!node) return;
  const param = node.gain as AudioParam | undefined;
  if (!param) return;
  try {
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(value, now);
    }
    param.value = value;
  } catch {
    // Ignore mock/readonly AudioParam edge cases
  }
}

function estimateCompressedLinearPeak(inputLinear: number, hasCompressor: boolean): number {
  if (inputLinear <= 0) return 0;
  if (!hasCompressor) return Math.min(SOFT_CEILING_LINEAR, inputLinear);
  const inputDb = 20 * Math.log10(inputLinear);
  if (inputDb <= LIMITER_THRESHOLD_DB) return Math.min(SOFT_CEILING_LINEAR, inputLinear);
  const compressedDb = LIMITER_THRESHOLD_DB + (inputDb - LIMITER_THRESHOLD_DB) / LIMITER_RATIO;
  return Math.min(SOFT_CEILING_LINEAR, Math.pow(10, compressedDb / 20));
}

@Injectable({ providedIn: 'root' })
export class GameAudioService {
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBusGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private sfxCompressor: DynamicsCompressorNode | null = null;
  private activeVoices = 0;
  private readonly activeOscillators = new Set<OscillatorNode>();
  private readonly lastPlayedAtMs = new Map<GameSound, number>();
  private suppressionDepth = 0;
  private backgrounded = false;

  private _muted = false;
  private _volume = DEFAULT_MASTER_VOLUME;
  private _gameplayGain = DEFAULT_GAMEPLAY_GAIN;
  private _musicVolume = DEFAULT_MUSIC_VOLUME;
  hapticsEnabled = true;

  private playedCount = 0;
  private suppressedDuplicateCount = 0;
  private lastEventSound: GameSound | null = null;
  private lastEventPeakLinear = 0;
  private maxObservedPeakLinear = 0;
  private clippedVoices = 0;

  constructor(@Optional() private readonly quality?: AnimationQualityService) {}

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = Boolean(value);
    this.syncBusGains();
  }

  /** Master Volume (0..1), aliased as `volume` for backward compatibility. */
  get volume(): number {
    return this._volume;
  }

  set volume(value: number) {
    this._volume = clamp(value, 0, 1);
    this.syncBusGains();
  }

  /** Gameplay SFX GainNode amplification multiplier (0..3.0, default 2.5 = 250%). */
  get gameplayGain(): number {
    return this._gameplayGain;
  }

  set gameplayGain(value: number) {
    this._gameplayGain = clamp(value, MIN_GAMEPLAY_GAIN, MAX_GAMEPLAY_GAIN);
    this.syncBusGains();
  }

  /** Independent Background Music bus level (0..1, unaffected by gameplayGain). */
  get musicVolume(): number {
    return this._musicVolume;
  }

  set musicVolume(value: number) {
    this._musicVolume = clamp(value, 0, 1);
    this.syncBusGains();
  }

  getMusicBusNode(): GainNode | null {
    return this.musicBusGain;
  }

  activeVoiceCount(): number {
    return this.activeVoices;
  }

  /**
   * Suppresses gameplay audio emission during state restoration, hydration, or replay setup
   * so replayed/restored events never trigger duplicate or stale sounds.
   */
  withAudioSuppressed<T>(fn: () => T): T {
    this.suppressionDepth++;
    try {
      return fn();
    } finally {
      this.suppressionDepth = Math.max(0, this.suppressionDepth - 1);
    }
  }

  restoreDefaults(): void {
    this._muted = false;
    this._volume = DEFAULT_MASTER_VOLUME;
    this._gameplayGain = DEFAULT_GAMEPLAY_GAIN;
    this._musicVolume = DEFAULT_MUSIC_VOLUME;
    this.syncBusGains();
  }

  getDiagnostics(): AudioGraphDiagnostics {
    return {
      initialized: this.context !== null,
      contextState: this.context?.state ?? 'uninitialized',
      muted: this._muted,
      masterVolume: this._volume,
      gameplayGain: this._gameplayGain,
      musicVolume: this._musicVolume,
      hasCompressor: this.sfxCompressor !== null,
      compressorReductionDb: this.sfxCompressor?.reduction ?? 0,
      activeVoices: this.activeVoices,
      playedCount: this.playedCount,
      suppressedDuplicateCount: this.suppressedDuplicateCount,
      lastEventSound: this.lastEventSound,
      lastEventPeakLinear: this.lastEventPeakLinear,
      maxObservedPeakLinear: this.maxObservedPeakLinear,
      clippedVoices: this.clippedVoices
    };
  }

  /**
   * Pre-warms Web Audio `AudioContext` and bus graph on user gestures so dice/token cues
   * fire immediately without a synchronous audio-graph init spike (`P05.12`).
   */
  warmUp(): void {
    if (this.backgrounded || this._muted || this._volume <= 0 || typeof AudioContext === 'undefined') return;
    try {
      const ctx = this.ensureAudioGraph();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      // Ignore audio init restrictions until supported gesture
    }
  }

  suspendForBackground(): void {
    this.backgrounded = true;
    this.cancelActiveSounds();
    if (this.context && this.context.state === 'running') {
      try {
        void Promise.resolve(this.context.suspend()).catch(() => undefined);
      } catch {
        // Ignore suspend errors on restricted browsers
      }
    }
  }

  resumeFromForeground(): void {
    this.backgrounded = false;
    if (this.context && this.context.state === 'suspended' && !this._muted) {
      try {
        void Promise.resolve(this.context.resume()).catch(() => undefined);
      } catch {
        // Ignore autoplay resume restriction until user gesture
      }
    }
  }

  cancelActiveSounds(): void {
    for (const osc of [...this.activeOscillators]) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeOscillators.clear();
    this.activeVoices = 0;
  }

  play(sound: GameSound): void {
    if (this.backgrounded || this.suppressionDepth > 0) return;

    if (this.hapticsEnabled) {
      const hapticEvent = SOUND_TO_HAPTIC[sound];
      if (hapticEvent) {
        if (this.quality) {
          this.quality.triggerHaptic(hapticEvent, true);
        } else {
          this.triggerFallbackHaptic(sound);
        }
      }
    }
    if (this._muted || this._volume <= 0 || this._gameplayGain <= 0 || typeof AudioContext === 'undefined') {
      return;
    }

    const nowMs = typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
    const minWindow = RAPID_SOUNDS.has(sound) ? RAPID_DEDUPE_MS : DISCRETE_DEDUPE_MS;
    const lastMs = this.lastPlayedAtMs.get(sound);
    if (lastMs !== undefined && nowMs - lastMs >= 0 && nowMs - lastMs < minWindow) {
      this.suppressedDuplicateCount++;
      return;
    }
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    this.lastPlayedAtMs.set(sound, nowMs);

    try {
      const ctx = this.ensureAudioGraph();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void Promise.resolve(ctx.resume()).catch(() => undefined);
      }
      const now = ctx.currentTime;
      const ratio = SOUND_GAIN_MULTIPLIERS[sound] / DEFAULT_GAMEPLAY_GAIN;
      this.playedCount++;
      this.lastEventSound = sound;

      switch (sound) {
        case 'roll':
        case 'dice-activate':
          this.playTone(ctx, now, 340, 520, 0.06, 'triangle', 0.13 * ratio);
          break;
        case 'dice-tumble':
          this.playTone(ctx, now, 280, 340, 0.036, 'triangle', 0.095 * ratio);
          break;
        case 'dice-settle':
          this.playTone(ctx, now, 220, 140, 0.085, 'triangle', 0.145 * ratio);
          break;
        case 'token-takeoff':
          this.playTone(ctx, now, 440, 590, 0.048, 'sine', 0.1 * ratio);
          break;
        case 'move':
        case 'token-land':
          this.playTone(ctx, now, 540, 380, 0.055, 'sine', 0.12 * ratio);
          break;
        case 'safe-star':
          this.playTone(ctx, now, 784, 1046.5, 0.12, 'sine', 0.125 * ratio);
          break;
        case 'home-entry':
          this.playTone(ctx, now, 587.33, 880, 0.11, 'triangle', 0.125 * ratio);
          break;
        case 'capture':
          this.playTone(ctx, now, 720, 220, 0.18, 'sawtooth', 0.135 * ratio);
          this.playTone(ctx, now + 0.04, 520, 880, 0.14, 'triangle', 0.11 * ratio);
          break;
        case 'reverse-capture':
          this.playTone(ctx, now, 660, 250, 0.21, 'triangle', 0.12 * ratio);
          break;
        case 'extra-turn':
          this.playTone(ctx, now, 659.25, 783.99, 0.095, 'triangle', 0.12 * ratio);
          this.playTone(ctx, now + 0.08, 783.99, 987.77, 0.12, 'triangle', 0.125 * ratio);
          break;
        case 'turn-notify':
          this.playTone(ctx, now, 523.25, 659.25, 0.09, 'sine', 0.115 * ratio);
          break;
        case 'home':
          this.playTone(ctx, now, 523.25, 659.25, 0.095, 'triangle', 0.125 * ratio);
          this.playTone(ctx, now + 0.08, 659.25, 783.99, 0.105, 'triangle', 0.13 * ratio);
          this.playTone(ctx, now + 0.16, 783.99, 1046.5, 0.17, 'triangle', 0.14 * ratio);
          break;
        case 'victory':
          this.playTone(ctx, now, 523.25, 523.25, 0.11, 'triangle', 0.13 * ratio);
          this.playTone(ctx, now + 0.11, 659.25, 659.25, 0.11, 'triangle', 0.13 * ratio);
          this.playTone(ctx, now + 0.22, 783.99, 783.99, 0.11, 'triangle', 0.135 * ratio);
          this.playTone(ctx, now + 0.34, 1046.5, 1046.5, 0.27, 'triangle', 0.145 * ratio);
          break;
        case 'ui-tap':
          this.playTone(ctx, now, 620, 780, 0.032, 'sine', 0.105 * ratio);
          break;
      }
    } catch {
      console.warn('Game sound could not be played.');
    }
  }

  private ensureAudioGraph(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!this.context) {
      this.context = new AudioContext();
      if (typeof this.context.createGain === 'function') {
        this.masterGain = this.context.createGain();
        this.sfxBusGain = this.context.createGain();
        this.musicBusGain = this.context.createGain();

        if (typeof this.context.createDynamicsCompressor === 'function') {
          const comp = this.context.createDynamicsCompressor();
          try {
            comp.threshold.setValueAtTime(LIMITER_THRESHOLD_DB, this.context.currentTime);
            comp.knee.setValueAtTime(6, this.context.currentTime);
            comp.ratio.setValueAtTime(LIMITER_RATIO, this.context.currentTime);
            comp.attack.setValueAtTime(0.002, this.context.currentTime);
            comp.release.setValueAtTime(0.12, this.context.currentTime);
          } catch {
            // Ignore mock compressor param edge cases
          }
          this.sfxCompressor = comp;
          this.sfxBusGain.connect(comp);
          comp.connect(this.masterGain);
        } else {
          this.sfxCompressor = null;
          this.sfxBusGain.connect(this.masterGain);
        }

        this.musicBusGain.connect(this.masterGain);
        this.masterGain.connect(this.context.destination);
        this.syncBusGains();
      }
    }
    return this.context;
  }

  private syncBusGains(): void {
    const now = this.context?.currentTime ?? 0;
    applyGainParam(this.masterGain, this._muted ? 0 : this._volume, now);
    applyGainParam(this.sfxBusGain, this._gameplayGain, now);
    applyGainParam(this.musicBusGain, this._musicVolume, now);
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    normalizedPeak: number
  ): void {
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Soft polyphony headroom scaling prevents harsh summation during stacked SFX chords
    const polyphonyScale = this.activeVoices > 0 ? Math.min(1, 1.15 / Math.sqrt(this.activeVoices + 1)) : 1;
    const busFactor = Math.max(0.001, this._gameplayGain * this._volume);
    const maxPreBusPeak = this.sfxCompressor ? 0.38 : SOFT_CEILING_LINEAR / busFactor;
    const voicePeak = clamp(normalizedPeak * polyphonyScale, 0.001, maxPreBusPeak);

    const estimatedOutputPeak = estimateCompressedLinearPeak(
      voicePeak * this._gameplayGain * this._volume,
      this.sfxCompressor !== null
    );
    this.lastEventPeakLinear = estimatedOutputPeak;
    if (estimatedOutputPeak > this.maxObservedPeakLinear) {
      this.maxObservedPeakLinear = estimatedOutputPeak;
    }
    if (estimatedOutputPeak > 1.0) {
      this.clippedVoices++;
    }

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(voicePeak, startTime + Math.min(0.012, durationSec * 0.24));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
    osc.connect(gain);
    gain.connect(this.sfxBusGain ?? ctx.destination);

    this.activeVoices++;
    this.activeOscillators.add(osc);
    osc.onended = () => {
      if (this.activeOscillators.delete(osc)) {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      }
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.01);
  }

  private triggerFallbackHaptic(sound: GameSound): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if ((navigator as { userActivation?: { hasBeenActive?: boolean } }).userActivation?.hasBeenActive === false) {
      return;
    }
    try {
      if (sound === 'capture') navigator.vibrate([18, 25, 28]);
      else if (sound === 'home' || sound === 'victory') navigator.vibrate([15, 20, 35]);
      else if (sound === 'dice-activate') navigator.vibrate(10);
    } catch {
      // Ignore vibration permission errors on restricted browsers
    }
  }
}
