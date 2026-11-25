import { Injectable } from '@angular/core';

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

@Injectable({ providedIn: 'root' })
export class GameAudioService {
  private context: AudioContext | null = null;
  muted = false;
  volume = 0.8;
  hapticsEnabled = true;

  play(sound: GameSound): void {
    if (this.hapticsEnabled && !this.muted) {
      this.triggerHaptic(sound);
    }
    if (this.muted || this.volume <= 0 || typeof AudioContext === 'undefined') return;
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
    } catch (error) {
      console.warn('Game sound could not be played.', error);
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
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.01);
  }

  private triggerHaptic(sound: GameSound): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      if (sound === 'capture') navigator.vibrate([18, 25, 28]);
      else if (sound === 'home' || sound === 'victory') navigator.vibrate([15, 20, 35]);
      else if (sound === 'dice-activate') navigator.vibrate(10);
    } catch {
      // Ignore vibration permission errors on restricted browsers
    }
  }
}
