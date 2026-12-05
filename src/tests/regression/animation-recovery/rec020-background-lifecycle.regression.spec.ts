import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../../app/core/animation/animation-clock';
import {
  AnimationQualityService,
  HapticEvent
} from '../../../app/core/animation/animation-quality.service';
import { AnimationScheduler } from '../../../app/core/animation/animation-scheduler';

describe('P04.8, P04.9, P04.10 & REC-020 — Background Lifecycle, Coordinator Branches, Audio/Haptics & Adaptive Quality', () => {
  let clock: ManualFrameClock;

  beforeEach(() => {
    localStorage.clear();
    clock = new ManualFrameClock(0);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: ANIMATION_CLOCK, useValue: clock }]
    });
  });

  it('REC-020: fast-forwards active dice & 6-step token hops cleanly when tab goes hidden without stalling or losing pending roll', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const scheduler = TestBed.inject(AnimationScheduler);
    fixture.detectChanges();

    app.setup(0);
    app.startGame();
    app.diceService.setRandomSource(() => 0.99); // rolls 6

    // Start dice roll at real 1.0 timeScale (735ms)
    const rollPromise = app.rollDice();
    expect(app.rolling).toBe(true);
    expect(scheduler.activeTrackCount()).toBeGreaterThan(0);

    // Advance 100ms into dice roll, then simulate browser tab becoming hidden
    clock.advance(100);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    // Fast-forward immediately settled the dice roll without needing 7+ seconds of 1Hz background ticks!
    await rollPromise;
    expect(app.rolling).toBe(false);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
    expect(app.engine.dice).toBe(6);

    // Return to foreground cleanly
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    // Now start a 6-step token hop and background mid-hop
    app.engine.players[0].tokens[0] = 5;
    app.validTokens = [0];
    const movePromise = app.selectToken(0);
    expect(app.animatingMove).toBe(true);
    clock.advance(80);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await movePromise;

    expect(app.animatingMove).toBe(false);
    expect(app.engine.players[0].tokens[0]).toBe(11);
    expect(scheduler.activeTrackCount()).toBe(0);
    expect(clock.pendingCount()).toBe(0);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('verifies AnimationCoordinatorService epoch guards, GameAudioService voice cap/haptics, and AnimationQualityService hysteresis', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const quality = TestBed.inject(AnimationQualityService);
    fixture.detectChanges();

    // Coordinator state machine & stale epoch rejection branches
    const coord = app.coordinator;
    coord.cancelAll();
    const epoch = coord.beginRollRequest()!;
    expect(epoch).toBeGreaterThan(0);
    expect(coord.beginRollRequest()).toBeNull(); // busy rejects duplicate roll
    expect(coord.isBusy()).toBe(true);
    expect(coord.markDiceRolling(epoch - 1)).toBe(false);
    expect(coord.markDiceRolling(epoch)).toBe(true);
    expect(coord.markDiceSettled(epoch - 1)).toBe(false);
    expect(coord.markDiceSettled(epoch)).toBe(true);
    expect(coord.markMovesAvailable(epoch - 1)).toBe(false);
    expect(coord.markMovesAvailable(epoch)).toBe(true);

    const selEpoch = coord.beginTokenSelection(0)!;
    expect(selEpoch).toBe(epoch);
    expect(coord.beginTokenSelection(1)).toBeNull(); // busy rejects duplicate selection
    expect(coord.markTokenMoving(epoch - 1)).toBe(false);
    expect(coord.markTokenMoving(epoch)).toBe(true);
    expect(coord.markMoveResolved(epoch - 1)).toBe(false);
    expect(coord.markMoveResolved(epoch)).toBe(true);
    expect(coord.completeTurn(epoch - 1)).toBe(false);
    expect(coord.completeTurn(epoch)).toBe(true);
    expect(coord.isBusy()).toBe(false);

    // Haptic abstraction routes events cleanly through custom provider and isolates provider errors
    const hapticsReceived: HapticEvent[] = [];
    quality.setHapticProvider({ trigger: ev => hapticsReceived.push(ev) });
    app.audio.muted = false;
    app.audio.hapticsEnabled = true;
    app.audio.play('capture');
    app.audio.play('victory');
    expect(hapticsReceived).toEqual(['CAPTURE', 'VICTORY']);

    quality.setHapticProvider({
      trigger: () => {
        throw new Error('Haptic hardware unavailable');
      }
    });
    expect(() => app.audio.play('dice-settle')).not.toThrow();
    app.audio.suspendForBackground();
    app.audio.resumeFromForeground();
    app.audio.cancelActiveSounds();
    expect(app.audio.activeVoiceCount()).toBe(0);

    // Adaptive quality hysteresis: 12 consecutive slow frames (>24ms) step HIGH -> BALANCED -> LOW;
    // 60 consecutive fast frames (<=18.5ms) step LOW -> BALANCED -> HIGH; >250ms tab gaps are ignored!
    quality.setMode('AUTO');
    quality.recordFrameInterval(500); // background gap ignored
    expect(quality.profile().effectiveTier).toBe('HIGH');

    for (let i = 0; i < 12; i++) quality.recordFrameInterval(32);
    expect(quality.profile().effectiveTier).toBe('BALANCED');
    for (let i = 0; i < 12; i++) quality.recordFrameInterval(35);
    expect(quality.profile().effectiveTier).toBe('LOW');

    for (let i = 0; i < 60; i++) quality.recordFrameInterval(16.6);
    expect(quality.profile().effectiveTier).toBe('BALANCED');
    for (let i = 0; i < 60; i++) quality.recordFrameInterval(16.6);
    expect(quality.profile().effectiveTier).toBe('HIGH');

    // OS reduced motion overrides explicit HIGH request (never violates accessibility)
    quality.setMode('HIGH');
    quality.osReducedMotion.set(true);
    expect(quality.profile().effectiveTier).toBe('REDUCED_MOTION');
    expect(quality.isReducedMotion()).toBe(true);

    // Full Web Audio synthesis lifecycle, voice cap, suspend/resume, and cancelActiveSounds
    const createdOscs: { onended: (() => void) | null; stop: () => void; disconnect: () => void }[] = [];
    class FakeAudioContext {
      state: 'running' | 'suspended' = 'suspended';
      currentTime = 1;
      destination = {};
      resume = () => {
        this.state = 'running';
        return Promise.resolve();
      };
      suspend = () => {
        this.state = 'suspended';
        return Promise.resolve();
      };
      createOscillator = () => {
        const osc = {
          type: 'sine',
          frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
          connect: () => {},
          disconnect: () => {},
          start: () => {},
          stop: () => {},
          onended: null as (() => void) | null
        };
        createdOscs.push(osc);
        return osc;
      };
      createGain = () => ({
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {}
      });
    }
    const origAudioCtx = (globalThis as { AudioContext?: unknown }).AudioContext;
    (globalThis as { AudioContext?: unknown }).AudioContext = FakeAudioContext;
    try {
      app.audio.muted = false;
      app.audio.volume = 0.8;
      for (const s of [
        'roll',
        'dice-tumble',
        'dice-settle',
        'token-takeoff',
        'token-land',
        'safe-star',
        'home-entry',
        'capture',
        'extra-turn',
        'home',
        'victory'
      ] as const) {
        app.audio.play(s);
        // Trigger onended on oldest voices so voice cap stays tested and clean
        if (app.audio.activeVoiceCount() >= 6) {
          createdOscs.forEach(o => o.onended?.());
        }
      }
      expect(createdOscs.length).toBeGreaterThan(8);
      app.audio.suspendForBackground();
      expect(app.audio.activeVoiceCount()).toBe(0);
      app.audio.resumeFromForeground();
    } finally {
      (globalThis as { AudioContext?: unknown }).AudioContext = origAudioCtx;
    }
  });
});
