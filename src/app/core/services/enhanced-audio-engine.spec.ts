import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import {
  DEFAULT_GAMEPLAY_GAIN,
  DEFAULT_MASTER_VOLUME,
  DEFAULT_MUSIC_VOLUME,
  PREFS_STORAGE_KEY
} from '../models/preferences.models';
import { isValidPreferencesObject } from '../persistence/preferences-validator';
import {
  GameAudioService,
  GameSound,
  SOUND_GAIN_MULTIPLIERS
} from './game-audio.service';
import { PreferencesService } from './preferences.service';

class MockAudioParam {
  value = 1;
  readonly events: { type: 'set' | 'ramp'; value: number; time: number }[] = [];
  setValueAtTime = vi.fn((value: number, time: number) => {
    this.value = value;
    this.events.push({ type: 'set', value, time });
  });
  exponentialRampToValueAtTime = vi.fn((value: number, time: number) => {
    this.value = value;
    this.events.push({ type: 'ramp', value, time });
  });
  cancelAndHoldAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
}

class MockGainNode {
  readonly gain = new MockAudioParam();
  readonly connections: unknown[] = [];
  connect = vi.fn((dest: unknown) => {
    this.connections.push(dest);
  });
  disconnect = vi.fn();
}

class MockCompressorNode {
  readonly threshold = new MockAudioParam();
  readonly knee = new MockAudioParam();
  readonly ratio = new MockAudioParam();
  readonly attack = new MockAudioParam();
  readonly release = new MockAudioParam();
  reduction = -2.4;
  readonly connections: unknown[] = [];
  connect = vi.fn((dest: unknown) => {
    this.connections.push(dest);
  });
  disconnect = vi.fn();
}

class MockOscillatorNode {
  type: OscillatorType = 'sine';
  readonly frequency = new MockAudioParam();
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class RichMockAudioContext {
  static lastInstance: RichMockAudioContext | null = null;
  state: AudioContextState = 'suspended';
  currentTime = 1.0;
  readonly destination = { id: 'destination' };
  readonly gains: MockGainNode[] = [];
  readonly compressors: MockCompressorNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];

  constructor() {
    RichMockAudioContext.lastInstance = this;
  }

  resume = vi.fn(async () => {
    this.state = 'running';
  });

  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });

  createGain = vi.fn(() => {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  });

  createDynamicsCompressor = vi.fn(() => {
    const comp = new MockCompressorNode();
    this.compressors.push(comp);
    return comp;
  });

  createOscillator = vi.fn(() => {
    const osc = new MockOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  });
}

describe('Enhanced Web Audio Engine & Persistent Audio Settings', () => {
  const originalAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;

  beforeEach(() => {
    localStorage.clear();
    RichMockAudioContext.lastInstance = null;
    (globalThis as { AudioContext?: unknown }).AudioContext = RichMockAudioContext;
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    (globalThis as { AudioContext?: unknown }).AudioContext = originalAudioContext;
  });

  it('fades a sounding voice on restart, drops future notes, and suspends without residual voices', () => {
    const audio = new GameAudioService();
    audio.hapticsEnabled = false;
    audio.play('victory');
    const ctx = RichMockAudioContext.lastInstance!;
    const [first, ...future] = ctx.oscillators;
    const firstVoiceGain = ctx.gains[3].gain;
    audio.cancelActiveSounds();

    expect(firstVoiceGain.cancelAndHoldAtTime).toHaveBeenCalledWith(ctx.currentTime);
    expect(firstVoiceGain.linearRampToValueAtTime).toHaveBeenCalledWith(0, ctx.currentTime + 0.01);
    expect(first.stop).toHaveBeenLastCalledWith(ctx.currentTime + 0.01);
    for (const note of future) expect(note.stop).toHaveBeenLastCalledWith();
    expect(audio.activeVoiceCount()).toBe(0);

    audio.play('dice-tumble');
    audio.suspendForBackground();
    expect(first.stop).toHaveBeenLastCalledWith();
    expect(ctx.oscillators.at(-1)?.stop).toHaveBeenLastCalledWith();
    expect(audio.activeVoiceCount()).toBe(0);
  });

  it('routes gameplay SFX through a GainNode (>1.0) and DynamicsCompressorNode limiter while keeping music independent', () => {
    const audio = new GameAudioService();
    audio.hapticsEnabled = false;
    audio.warmUp();

    const ctx = RichMockAudioContext.lastInstance!;
    expect(ctx).not.toBeNull();
    expect(ctx.state).toBe('running');
    // masterGain, sfxBusGain, musicBusGain
    expect(ctx.gains).toHaveLength(3);
    expect(ctx.compressors).toHaveLength(1);

    const [masterGain, sfxBusGain, musicBusGain] = ctx.gains;
    const compressor = ctx.compressors[0];

    // Verify Web Audio graph topology: sfxBus -> compressor -> master -> destination & musicBus -> master
    expect(sfxBusGain.connections).toContain(compressor);
    expect(compressor.connections).toContain(masterGain);
    expect(musicBusGain.connections).toContain(masterGain);
    expect(masterGain.connections).toContain(ctx.destination);

    // Verify default settings: 80% master, 250% gameplay gain (2.5x via GainNode!), 40% music
    expect(masterGain.gain.value).toBeCloseTo(DEFAULT_MASTER_VOLUME, 2);
    expect(sfxBusGain.gain.value).toBeCloseTo(DEFAULT_GAMEPLAY_GAIN, 2);
    expect(musicBusGain.gain.value).toBeCloseTo(DEFAULT_MUSIC_VOLUME, 2);
    expect(compressor.threshold.value).toBe(-6);
    expect(compressor.ratio.value).toBe(12);

    // Changing gameplay gain to 300% (3.0x) amplifies sfxBusGain beyond 1.0 without altering musicBusGain
    audio.gameplayGain = 3.0;
    expect(sfxBusGain.gain.value).toBeCloseTo(3.0, 2);
    expect(musicBusGain.gain.value).toBeCloseTo(DEFAULT_MUSIC_VOLUME, 2);

    // Changing background music volume never alters gameplay sfxBusGain
    audio.musicVolume = 0.75;
    expect(musicBusGain.gain.value).toBeCloseTo(0.75, 2);
    expect(sfxBusGain.gain.value).toBeCloseTo(3.0, 2);
    expect(audio.getMusicBusNode()).toBe(musicBusGain);

    // Zero gameplay gain silences SFX cleanly; NaN values clamp safely
    audio.gameplayGain = 0;
    const countBeforeSilent = audio.getDiagnostics().playedCount;
    audio.play('roll');
    expect(audio.getDiagnostics().playedCount).toBe(countBeforeSilent);
    audio.gameplayGain = Number.NaN;
    expect(audio.gameplayGain).toBe(0);
    audio.restoreDefaults();
    expect(audio.gameplayGain).toBe(DEFAULT_GAMEPLAY_GAIN);
    expect(audio.musicVolume).toBe(DEFAULT_MUSIC_VOLUME);
    expect(audio.volume).toBe(DEFAULT_MASTER_VOLUME);
  });

  it('plays all 16 cues at target gain ratios without clipping even at 300% gain + 100% master + overlapping voices', () => {
    const audio = new GameAudioService();
    audio.hapticsEnabled = false;
    audio.volume = 1.0;
    audio.gameplayGain = 3.0;

    const allSounds: GameSound[] = [
      'roll',
      'dice-activate',
      'dice-tumble',
      'dice-settle',
      'move',
      'token-takeoff',
      'token-land',
      'capture',
      'reverse-capture',
      'home',
      'home-entry',
      'safe-star',
      'extra-turn',
      'turn-notify',
      'victory',
      'ui-tap'
    ];

    expect(SOUND_GAIN_MULTIPLIERS['dice-activate']).toBe(3.0);
    expect(SOUND_GAIN_MULTIPLIERS['dice-settle']).toBe(2.5);
    expect(SOUND_GAIN_MULTIPLIERS['token-land']).toBe(2.5);
    expect(SOUND_GAIN_MULTIPLIERS.capture).toBe(3.0);
    expect(SOUND_GAIN_MULTIPLIERS['reverse-capture']).toBe(2.5);
    expect(SOUND_GAIN_MULTIPLIERS.home).toBe(3.0);
    expect(SOUND_GAIN_MULTIPLIERS['extra-turn']).toBe(2.5);
    expect(SOUND_GAIN_MULTIPLIERS['turn-notify']).toBe(2.0);
    expect(SOUND_GAIN_MULTIPLIERS.victory).toBe(3.0);
    expect(SOUND_GAIN_MULTIPLIERS['ui-tap']).toBe(2.0);

    for (const sound of allSounds) {
      audio.cancelActiveSounds();
      audio.play(sound);
      const diag = audio.getDiagnostics();
      expect(diag.lastEventSound).toBe(sound);
      expect(diag.lastEventPeakLinear).toBeGreaterThan(0.18);
      expect(diag.lastEventPeakLinear).toBeLessThanOrEqual(0.94);
    }

    // Trigger rapid overlapping SFX burst without cancelling voices
    audio.cancelActiveSounds();
    audio.play('capture');
    audio.play('reverse-capture');
    audio.play('victory');
    const finalDiag = audio.getDiagnostics();
    expect(finalDiag.hasCompressor).toBe(true);
    expect(finalDiag.clippedVoices).toBe(0);
    expect(finalDiag.maxObservedPeakLinear).toBeLessThanOrEqual(0.94);
  });

  it('prevents duplicate audio from rapid re-triggers and suppresses audio during state restoration', () => {
    const audio = new GameAudioService();
    audio.hapticsEnabled = false;

    audio.play('capture');
    const firstPlayed = audio.getDiagnostics().playedCount;
    // Duplicate within dedupe window must be suppressed
    audio.play('capture');
    expect(audio.getDiagnostics().playedCount).toBe(firstPlayed);
    expect(audio.getDiagnostics().suppressedDuplicateCount).toBeGreaterThanOrEqual(1);

    // State restoration suppression prevents any audio emission
    const beforeRestore = audio.getDiagnostics().playedCount;
    audio.withAudioSuppressed(() => {
      audio.play('victory');
      audio.play('turn-notify');
      audio.play('dice-settle');
    });
    expect(audio.getDiagnostics().playedCount).toBe(beforeRestore);
  });

  it('migrates legacy v1 preferences cleanly, persists all audio settings, and restores defaults via Settings UI', async () => {
    // Legacy v1 preferences missing gameplayGain and musicVolume
    localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        theme: 'dark',
        muted: false,
        defaultDifficulty: 'hard',
        defaultMaxConsecutiveSixes: 3,
        volume: 0.7
      })
    );

    const prefs = new PreferencesService();
    expect(prefs.volume()).toBe(0.7);
    expect(prefs.gameplayGain()).toBe(DEFAULT_GAMEPLAY_GAIN);
    expect(prefs.musicVolume()).toBe(DEFAULT_MUSIC_VOLUME);

    // Validator rejects out-of-range gameplayGain or musicVolume
    expect(
      isValidPreferencesObject({
        version: 1,
        theme: 'light',
        muted: false,
        defaultDifficulty: 'medium',
        defaultMaxConsecutiveSixes: 3,
        gameplayGain: 3.5
      })
    ).toBe(false);
    expect(
      isValidPreferencesObject({
        version: 1,
        theme: 'light',
        muted: false,
        defaultDifficulty: 'medium',
        defaultMaxConsecutiveSixes: 3,
        musicVolume: -0.1
      })
    ).toBe(false);

    // Exercise App Settings UI controls & persistence
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    app.openSettings();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const gainSlider = host.querySelector<HTMLInputElement>('input[name="gameplayGain"]')!;
    const musicSlider = host.querySelector<HTMLInputElement>('input[name="musicVolume"]')!;
    expect(gainSlider).not.toBeNull();
    expect(musicSlider).not.toBeNull();

    gainSlider.value = '290';
    gainSlider.dispatchEvent(new Event('input'));
    musicSlider.value = '65';
    musicSlider.dispatchEvent(new Event('input'));
    app.onAudioVolumeChange('90');
    app.toggleSound();
    fixture.detectChanges();

    expect(app.gameplayGainPercent).toBe(290);
    expect(app.audio.gameplayGain).toBeCloseTo(2.9, 2);
    expect(app.musicVolumePercent).toBe(65);
    expect(app.audio.musicVolume).toBeCloseTo(0.65, 2);
    expect(app.audioVolumePercent).toBe(90);
    expect(app.muted).toBe(true);

    // Reload preferences and confirm durability
    const reloaded = new PreferencesService();
    expect(reloaded.gameplayGain()).toBeCloseTo(2.9, 2);
    expect(reloaded.musicVolume()).toBeCloseTo(0.65, 2);
    expect(reloaded.volume()).toBeCloseTo(0.9, 2);
    expect(reloaded.muted()).toBe(true);

    // Restore Audio Defaults resets audio without touching theme or difficulty
    app.restoreAudioDefaults();
    fixture.detectChanges();
    expect(app.muted).toBe(false);
    expect(app.audioVolumePercent).toBe(80);
    expect(app.gameplayGainPercent).toBe(250);
    expect(app.musicVolumePercent).toBe(40);
    expect(app.darkTheme).toBe(true);
    expect(app.difficulty).toBe('hard');
  });
});
