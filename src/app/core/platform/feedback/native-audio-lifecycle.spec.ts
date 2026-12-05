import { describe, expect, it } from 'vitest';
import { AnimationQualityService, HapticEvent } from '../../animation/animation-quality.service';
import { GameAudioService } from '../../services/game-audio.service';

describe('P06.8 — Native Audio Lifecycle, Independent Sound/Haptic Controls & Session Cancellation', () => {
  it('keeps haptics active when sound is muted (if hapticsEnabled=true), suspends/cancels oscillators on background, and resumes cleanly', () => {
    const quality = new AnimationQualityService();
    const hapticEvents: HapticEvent[] = [];
    quality.setHapticProvider({ trigger: ev => hapticEvents.push(ev) });

    const audio = new GameAudioService(quality);
    audio.muted = true;
    audio.hapticsEnabled = true;

    // Sound is muted, yet independent haptics still trigger!
    audio.play('capture');
    expect(hapticEvents).toEqual(['CAPTURE']);

    // Turning hapticsEnabled off stops haptics even when sound is unmuted
    audio.hapticsEnabled = false;
    audio.muted = false;

    const origAudioCtx = (globalThis as { AudioContext?: unknown }).AudioContext;
    let ctxState: 'suspended' | 'running' = 'suspended';
    class MockAudioCtx {
      get state() {
        return ctxState;
      }
      currentTime = 0;
      destination = {};
      resume = async () => {
        ctxState = 'running';
      };
      suspend = async () => {
        ctxState = 'suspended';
      };
      createOscillator = () => ({
        type: 'triangle',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
        onended: null
      });
      createGain = () => ({
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {}
      });
    }
    (globalThis as { AudioContext?: unknown }).AudioContext = MockAudioCtx;

    try {
      audio.warmUp();
      expect(ctxState).toBe('running');

      audio.play('victory');
      expect(hapticEvents).toEqual(['CAPTURE']); // still 1 because hapticsEnabled = false
      expect(audio.activeVoiceCount()).toBe(4);

      // Backgrounding cancels active oscillators and suspends AudioContext
      audio.suspendForBackground();
      expect(audio.activeVoiceCount()).toBe(0);
      expect(ctxState).toBe('suspended');

      // Finishing the visual timeline in the background must not restart sound or haptics.
      audio.hapticsEnabled = true;
      audio.warmUp();
      audio.play('dice-settle');
      audio.play('token-land');
      expect(ctxState).toBe('suspended');
      expect(audio.activeVoiceCount()).toBe(0);
      expect(hapticEvents).toEqual(['CAPTURE']);

      // Foregrounding while muted keeps AudioContext suspended
      audio.muted = true;
      audio.resumeFromForeground();
      expect(ctxState).toBe('suspended');

      // Foregrounding while unmuted resumes AudioContext
      audio.muted = false;
      audio.resumeFromForeground();
      expect(ctxState).toBe('running');
    } finally {
      (globalThis as { AudioContext?: unknown }).AudioContext = origAudioCtx;
      quality.ngOnDestroy();
    }
  });
});
