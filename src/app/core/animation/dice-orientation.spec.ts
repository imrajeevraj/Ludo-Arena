import { describe, expect, it } from 'vitest';
import { ManualFrameClock } from './animation-clock';
import { AnimationQualityService } from './animation-quality.service';
import { AnimationScheduler } from './animation-scheduler';
import { getFrontFacingDieFace } from './easing';
import { DICE_FACE_ROTATIONS, DiceAnimationService } from '../services/dice-animation.service';

describe('P04.3 — 3D Dice Animation Engine (All 36 Face Transitions, Stages & Recovery)', () => {
  it.each([16, 83, 130])('emits one rolling sweep and impact at a %d ms frame cadence', async frameMs => {
    const clock = new ManualFrameClock(0);
    const dice = new DiceAnimationService(new AnimationScheduler(clock));
    const sounds: string[] = [];
    const audio = { play: (sound: string) => sounds.push(sound) } as never;
    dice.setInitialFaces([[1, 3]]);
    dice.prepareRoll(1);
    expect(dice.snapshot()).toMatchObject({
      stage: 'PRESSING', visibleValue: 3, targetValue: 3
    });
    expect(dice.snapshot().scale).toBeLessThan(1);
    const onset = dice.snapshot().rotation;
    clock.advance(20);
    const preview = dice.snapshot();
    expect(preview.rotation.z).toBeGreaterThan(onset.z);
    expect(getFrontFacingDieFace(preview.rotation).face).toBe(3);
    expect(sounds).toEqual([]);

    const playing = dice.animateRoll(1, 6, audio);
    expect(dice.snapshot()).toMatchObject({ rotation: preview.rotation, scale: preview.scale, visibleValue: 3 });
    while (clock.pendingCount()) clock.advance(frameMs);

    expect(await playing).toBe(6);
    expect(sounds).toEqual(['dice-activate', 'dice-tumble', 'dice-settle']);
    expect(getFrontFacingDieFace(dice.getRotationForPlayer(1)).face).toBe(6);
  });

  it('settles accurately on the authoritative target face across all 36 (6x6) starting-to-target face transitions (< 0.01 deg error)', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const quality = new AnimationQualityService();
    const diceAnim = new DiceAnimationService(scheduler, quality);
    diceAnim.setPresentationSeed(20260403);

    let transitionsVerified = 0;

    for (let startFace = 1; startFace <= 6; startFace++) {
      for (let targetFace = 1; targetFace <= 6; targetFace++) {
        diceAnim.setInitialFaces([[1, startFace]]);
        const stagesSeen = new Set<string>();

        const promise = diceAnim.animateRoll(1, targetFace, undefined, false);
        stagesSeen.add(diceAnim.snapshot().stage);

        // Step at 60Hz through the complete 735ms 5-stage timeline
        while (clock.pendingCount() > 0) {
          clock.advance(1000 / 60);
          stagesSeen.add(diceAnim.snapshot().stage);
        }

        const settled = await promise;
        expect(settled).toBe(targetFace);
        expect(diceAnim.getFaceForPlayer(1)).toBe(targetFace);
        expect(diceAnim.snapshot().stage).toBe('IDLE');
        expect(diceAnim.lastOutcome()).toBe('COMPLETED');

        const finalRot = diceAnim.getRotationForPlayer(1);
        const front = getFrontFacingDieFace(finalRot);
        expect(front.face).toBe(targetFace);
        expect(front.angleErrorDeg).toBeLessThan(0.01);

        // Verify all 5 stages executed smoothly
        expect(stagesSeen.has('PRESSING')).toBe(true);
        expect(stagesSeen.has('LIFTING')).toBe(true);
        expect(stagesSeen.has('TUMBLING')).toBe(true);
        expect(stagesSeen.has('ALIGNING')).toBe(true);
        expect(stagesSeen.has('SETTLING')).toBe(true);
        transitionsVerified++;
      }
    }

    expect(transitionsVerified).toBe(36);
    expect(clock.pendingCount()).toBe(0);
    expect(scheduler.activeFrameLoopRunning()).toBe(false);
  });

  it('rejects invalid dice inputs, supports fastForwardActiveRoll, settleFaceImmediately, and cancel without leaving active handles', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const diceAnim = new DiceAnimationService(scheduler);

    await expect(diceAnim.animateRoll(1, 0)).rejects.toThrow(RangeError);
    await expect(diceAnim.animateRoll(1, 7)).rejects.toThrow(RangeError);

    // Fast-forward active roll (background tab recovery)
    const p1 = diceAnim.animateRoll(1, 4);
    clock.advance(100);
    expect(diceAnim.isAnimating()).toBe(true);
    diceAnim.fastForwardActiveRoll();
    expect(await p1).toBe(4);
    expect(diceAnim.isAnimating()).toBe(false);
    expect(getFrontFacingDieFace(diceAnim.getRotationForPlayer(1)).face).toBe(4);

    // Cancel distinguishes CANCELLED outcome and releases lock cleanly
    const p2 = diceAnim.animateRoll(1, 6);
    clock.advance(80);
    diceAnim.cancel();
    await p2;
    expect(diceAnim.lastOutcome()).toBe('CANCELLED');
    expect(diceAnim.isAnimating()).toBe(false);
    expect(scheduler.activeTrackCount()).toBe(0);

    // settleFaceImmediately sets exact canonical rotation
    diceAnim.settleFaceImmediately(2, 5);
    expect(diceAnim.getFaceForPlayer(2)).toBe(5);
    expect(diceAnim.getRotationForPlayer(2)).toEqual(DICE_FACE_ROTATIONS[5]);

    // Active-roll getRotationForPlayer + throwing audio isolation + reset
    const throwingAudio = {
      play: () => {
        throw new Error('Audio device fault');
      }
    } as never;
    const p3 = diceAnim.animateRoll(1, 3, throwingAudio, false);
    clock.advance(200);
    expect(diceAnim.getRotationForPlayer(1)).toEqual(diceAnim.snapshot().rotation);
    clock.flushAll(60, 2000);
    expect(await p3).toBe(3);
    diceAnim.reset();
    expect(diceAnim.getFaceForPlayer(1)).toBe(1);
  });
});
