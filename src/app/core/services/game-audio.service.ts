import { Injectable, Optional } from '@angular/core';
import { AnimationQualityService, HapticEvent } from '../animation/animation-quality.service';

export type GameSound =
  | 'roll'
  | 'move'
  | 'capture'
  | 'home'
  | 'dice-activate'
  | 'dice-tumble'
  | 'dice-settle'
  | 'token-takeoff'
  | 'token-land'
  | 'safe-star'
  | 'home-entry'
  | 'extra-turn'
  | 'victory';

const SOUND_TO_HAPTIC: Partial<Record<GameSound, HapticEvent>> = {
  roll: 'DICE_ROLL',
  'dice-activate': 'DICE_ROLL',
  'dice-settle': 'DICE_LANDING',
  'token-land': 'TOKEN_LANDING',
  capture: 'CAPTURE',
  home: 'TOKEN_FINISH',
  victory: 'VICTORY'
};

const MAX_CONCURRENT_VOICES = 8;

@Injectable({ providedIn: 'root' })
export class GameAudioService {
  private context: AudioContext | null = null;
  private activeVoices = 0;
  private readonly activeOscillators = new Set<OscillatorNode>();
  muted = false;
  volume = 0.8;
  hapticsEnabled = true;

  constructor(@Optional() private readonly quality?: AnimationQualityService) {}

  activeVoiceCount(): number {
    return this.activeVoices;
  }

  /**
   * Pre-warms Web Audio `AudioContext` on non-animating user gestures (e.g., entering Setup or starting a match)
   * so the first dice roll or token hop never incurs a synchronous 30–45ms OS audio-graph init spike (`P05.12`).
   */
  warmUp(): void {
    if (this.muted || this.volume <= 0 || typeof AudioContext === 'undefined') return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') {
        void this.context.resume().catch(() => undefined);
      }
    } catch {
      // Ignore audio init restrictions until supported gesture
    }
  }

  suspendForBackground(): void {
    this.cancelActiveSounds();
    if (this.context && this.context.state === 'running') {
      try {
        void this.context.suspend();
      } catch {
        // Ignore suspend errors on restricted browsers
      }
    }
  }

  resumeFromForeground(): void {
    if (this.context && this.context.state === 'suspended' && !this.muted) {
      try {
        void this.context.resume();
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
    if (this.muted || this.volume <= 0 || typeof AudioContext === 'undefined') return;
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;

    try {
      this.context ??= new AudioContext();
      const ctx = this.context;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;

      switch (sound) {
        case 'roll':
        case 'dice-activate':
          this.playTone(ctx, now, 340, 520, 0.055, 'triangle', 0.11);
          break;
        case 'dice-tumble':
          this.playTone(ctx, now, 280, 320, 0.032, 'sine', 0.06);
          break;
        case 'dice-settle':
          this.playTone(ctx, now, 210, 145, 0.075, 'triangle', 0.13);
          break;
        case 'token-takeoff':
          this.playTone(ctx, now, 440, 590, 0.045, 'sine', 0.075);
          break;
        case 'move':
        case 'token-land':
          this.playTone(ctx, now, 540, 380, 0.05, 'sine', 0.095);
          break;
        case 'safe-star':
          this.playTone(ctx, now, 784, 1046.5, 0.11, 'sine', 0.11);
          break;
        case 'home-entry':
          this.playTone(ctx, now, 587.33, 880, 0.1, 'sine', 0.11);
          break;
        case 'capture':
          this.playTone(ctx, now, 720, 220, 0.18, 'sawtooth', 0.13);
          this.playTone(ctx, now + 0.04, 520, 880, 0.14, 'triangle', 0.1);
          break;
        case 'extra-turn':
          this.playTone(ctx, now, 659.25, 783.99, 0.09, 'sine', 0.1);
          this.playTone(ctx, now + 0.08, 783.99, 987.77, 0.11, 'sine', 0.1);
          break;
        case 'home':
          this.playTone(ctx, now, 523.25, 659.25, 0.09, 'triangle', 0.12);
          this.playTone(ctx, now + 0.08, 659.25, 783.99, 0.1, 'triangle', 0.12);
          this.playTone(ctx, now + 0.16, 783.99, 1046.5, 0.16, 'triangle', 0.13);
          break;
        case 'victory':
          this.playTone(ctx, now, 523.25, 523.25, 0.11, 'triangle', 0.13);
          this.playTone(ctx, now + 0.11, 659.25, 659.25, 0.11, 'triangle', 0.13);
          this.playTone(ctx, now + 0.22, 783.99, 783.99, 0.11, 'triangle', 0.13);
          this.playTone(ctx, now + 0.34, 1046.5, 1046.5, 0.26, 'triangle', 0.15);
          break;
      }
    } catch {
      console.warn('Game sound could not be played.');
    }
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const scaledPeak = Math.max(0.001, peakGain * this.volume);
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(scaledPeak, startTime + Math.min(0.014, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);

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
