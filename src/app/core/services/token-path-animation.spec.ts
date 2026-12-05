import { describe, expect, it } from 'vitest';
import { ManualFrameClock } from '../animation/animation-clock';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { AnimationScheduler } from '../animation/animation-scheduler';
import { GameEngine } from '../engine/game-engine';
import { HEXAGONAL_ARENA_BOARD, pointToOverlayCoord, radialCell } from '../engine/board-definitions';
import { boardTypeForPlayerCount, colorsForBoardType, VALID_DICE_FACES } from '../models/game.models';
import {
  getPlayerYardSlotDisplayCoord,
  isDisplayCenterCell,
  isDisplayHomeLaneCell,
  isDisplayStarCell,
  toDisplayCoord
} from '../engine/board-geometry';
import { TokenAnimationService } from './token-animation.service';
import { VisualEffectsService } from './visual-effects.service';

describe('P04.4 & P04.5 — Token Path Movement, Multi-Capture Return & Tracked Visual Effects', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])('follows every intermediate cell and exact finish at %d seats', async seats => {
    const board = boardTypeForPlayerCount(seats);
    const engine = new GameEngine(3, true, 'traditional-v2', board);
    engine.start(colorsForBoardType(board).slice(0, seats).map((color, index) => ({
      id: index + 1, color, name: color, type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
    })), board);
    const color = engine.currentPlayer.color;
    const display = ([row, col]: [number, number]) => board === 'classic-square'
      ? toDisplayCoord(color, row, col)
      : pointToOverlayCoord(radialCell(engine.boardDefinition, row, col)!.point);
    const clock = new ManualFrameClock(0);
    const animation = new TokenAnimationService(new AnimationScheduler(clock));
    for (const face of VALID_DICE_FACES) {
      for (const from of [3, engine.route.homeStart - 1, engine.route.finish - face]) {
        const path = engine.getStepCoordinates(color, from, face).map(display);
        const start = display(engine.getCoordinate(color, from)!);
        const move = animation.animateTokenHops({
          playerId: 1, tokenIndex: 0, color, isHomeRelease: false,
          startDisplayCoord: start, stepDisplayCoords: path
        });
        while (clock.pendingCount()) {
          clock.advance(1000 / 60);
          const motion = animation.activeMotion();
          if (!motion || motion.phase === 'SETTLING') continue;
          const [row, col] = motion.stepIndex === 0 ? start : path[motion.stepIndex - 1];
          const [targetRow, targetCol] = path[motion.stepIndex];
          const cross = (motion.displayRow - row) * (targetCol - col) -
            (motion.displayCol - col) * (targetRow - row);
          expect(Math.abs(cross)).toBeLessThan(1e-8);
        }
        await move;
        expect(path).toHaveLength(face);
        expect(path.at(-1)).toEqual(display(engine.getCoordinate(color, from + face)!));
        expect(animation.visitedDisplaySteps()).toEqual(path);
      }
    }
  });

  it.each([false, true])('centers the radial Home effect on its fractional cell with reduced motion %s', async reducedMotion => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const effects = new VisualEffectsService(scheduler);
    const animation = new TokenAnimationService(scheduler);
    const seat = HEXAGONAL_ARENA_BOARD.seats[0];
    const finish = pointToOverlayCoord(seat.finishCell.point);
    const completion = animation.animateTokenHops({
      playerId: 1, tokenIndex: 3, color: seat.color, isHomeRelease: false, finishedCount: 4,
      startDisplayCoord: pointToOverlayCoord(seat.homeLane.at(-1)!.point),
      stepDisplayCoords: [finish], isFinalHomeCell: (row, col) => row === finish[0] && col === finish[1],
      effects, reducedMotion
    });
    if (!reducedMotion) clock.stepFrames(20, 60);
    await completion;
    expect(effects.homeCompletions()).toHaveLength(1);
    expect(effects.homeCompletions()[0]).toMatchObject({ row: finish[0], col: finish[1], finishedCount: 4 });
  });

  it('animates yard release, safe-star, home-lane, and finish pop with tracked finish timers cleared cleanly on cancel (REC-020)', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const quality = new AnimationQualityService();
    const effects = new VisualEffectsService(scheduler, quality);
    const tokenAnim = new TokenAnimationService(scheduler, quality);

    // 1. Yard release arc
    const startYard = getPlayerYardSlotDisplayCoord('red', 'red', 0);
    const releaseTarget = toDisplayCoord('red', 6, 1);
    const relPromise = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: startYard,
      stepDisplayCoords: [releaseTarget],
      isHomeRelease: true,
      isSafeStarCell: isDisplayStarCell,
      isHomeLaneCell: isDisplayHomeLaneCell,
      isFinalHomeCell: isDisplayCenterCell,
      effects
    });
    expect(tokenAnim.activeTokenKey()).toBe('1-0');
    clock.flushAll(60, 2000);
    await relPromise;
    expect(tokenAnim.activeTokenKey()).toBeNull();
    expect(tokenAnim.visitedDisplaySteps()).toEqual([releaseTarget]);

    // 2. Final home finish triggers tracked finishPop handle, cleared atomically on cancel()
    const homeSteps: [number, number][] = [
      toDisplayCoord('red', 7, 5),
      toDisplayCoord('red', 7, 6)
    ];
    const finPromise = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: toDisplayCoord('red', 7, 4),
      stepDisplayCoords: homeSteps,
      isHomeRelease: false,
      isSafeStarCell: isDisplayStarCell,
      isHomeLaneCell: isDisplayHomeLaneCell,
      isFinalHomeCell: isDisplayCenterCell,
      effects
    });
    clock.stepFrames(24, 60); // 400ms completes 2*135ms hops + 85ms settle (355ms) while 650ms finish pop stays active
    await finPromise;
    expect(tokenAnim.finishingTokens().has('1-0')).toBe(true);
    expect(tokenAnim.activeFinishPopCount()).toBe(1);

    // Cancelling clears tracked finishPop handle and finishingTokens set with 0 leaked timers
    tokenAnim.cancel();
    effects.clearAll();
    expect(tokenAnim.activeFinishPopCount()).toBe(0);
    expect(tokenAnim.finishingTokens().size).toBe(0);
    expect(effects.activeHandleCount()).toBe(0);
    expect(scheduler.activeTrackCount()).toBe(0);
    expect(clock.pendingCount()).toBe(0);
  });

  it('animates multiple simultaneous captured tokens back to their exact respective home yard slots and respects VisualEffects budgets', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const quality = new AnimationQualityService();
    const effects = new VisualEffectsService(scheduler, quality);
    const tokenAnim = new TokenAnimationService(scheduler, quality);

    const yardA = getPlayerYardSlotDisplayCoord('red', 'green', 0);
    const yardB = getPlayerYardSlotDisplayCoord('red', 'green', 1);
    const impact = toDisplayCoord('red', 6, 3);

    const capPromise = tokenAnim.animateCaptures({
      captures: [
        { playerId: 2, tokenIndex: 0, color: 'green', fromDisplayCoord: impact, reversePath: [impact, toDisplayCoord('red', 6, 2), toDisplayCoord('red', 6, 1)], toYardDisplayCoord: yardA },
        { playerId: 2, tokenIndex: 1, color: 'green', fromDisplayCoord: impact, reversePath: [impact, toDisplayCoord('red', 6, 2), toDisplayCoord('red', 6, 1)], toYardDisplayCoord: yardB }
      ],
      attackerColor: 'red',
      effects
    });

    expect(tokenAnim.capturedTokenKeys().has('2-0')).toBe(true);
    expect(tokenAnim.capturedTokenKeys().has('2-1')).toBe(true);

    // Mid-react phase
    clock.advance(60);
    expect(tokenAnim.capturedMotions().length).toBe(2);
    expect(tokenAnim.capturedMotions()[0].phase).toBe('REACTING');

    // Mid-return phase
    clock.advance(100);
    expect(tokenAnim.capturedMotions()[0].phase).toBe('RETURNING');

    clock.flushAll(60, 2000);
    await capPromise;
    expect(tokenAnim.capturedMotions().length).toBe(0);
    expect(tokenAnim.capturedTokenKeys().size).toBe(0);
    expect(tokenAnim.lastOutcome()).toBe('COMPLETED');

    // Quality budget enforcement: REDUCED_MOTION suppresses trails (maxTrails = 0) & bounds bursts/pulses
    quality.setMode('REDUCED_MOTION');
    effects.spawnTrail(6, 2, 'red', 200);
    expect(effects.trails().length).toBe(0);
    effects.setUnderGlow({ row: 6, col: 2, color: 'red', intensity: 1 });
    expect(effects.underGlow()).toBeNull();
    effects.spawnLandingPulse(6, 2, 'red', 'final', 200);
    effects.spawnLandingPulse(6, 3, 'red', 'final', 200);
    expect(effects.landingPulses().length).toBe(1);
    effects.spawnCaptureBurst(6, 2, 'red', 'green', 300);
    effects.spawnCaptureBurst(6, 3, 'red', 'blue', 300);
    expect(effects.captureBursts().length).toBe(1);

    effects.clearAll();
    expect(effects.activeHandleCount()).toBe(0);
    expect(scheduler.activeTrackCount()).toBe(0);

    // Engine path parity across all 4 colors for 1..6 steps
    const engine = new GameEngine();
    engine.start([
      { id: 1, name: 'R', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'G', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 3, name: 'Y', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 4, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ]);
    for (const color of ['red', 'green', 'yellow', 'blue'] as const) {
      const steps = engine.getStepCoordinates(color, 49, 5);
      expect(steps).toHaveLength(5);
      expect(steps[steps.length - 1]).toEqual(engine.getCoordinate(color, 54));
    }

    // Verify reduced-motion paths, fastForwardActiveMotion, and error propagation cleanup
    quality.setMode('HIGH');
    const rmHop = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [7, 5],
      stepDisplayCoords: [[7, 6]],
      isHomeRelease: false,
      isFinalHomeCell: () => true,
      reducedMotion: true
    });
    await rmHop;
    expect(tokenAnim.isAnimating()).toBe(false);

    await tokenAnim.animateCaptures({
      captures: [
        { playerId: 2, tokenIndex: 0, color: 'green', fromDisplayCoord: [6, 3], reversePath: [[6, 3], [6, 2], [6, 1]], toYardDisplayCoord: yardA }
      ],
      attackerColor: 'red',
      reducedMotion: true
    });
    expect(tokenAnim.capturedMotions().length).toBe(0);

    // Fast-forward an active token hop mid-flight
    const ffHop = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 1,
      color: 'red',
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [[12, 6], [11, 6]],
      isHomeRelease: false,
      effects
    });
    clock.advance(40);
    expect(tokenAnim.isAnimating()).toBe(true);
    tokenAnim.fastForwardActiveMotion();
    await ffHop;
    expect(tokenAnim.isAnimating()).toBe(false);

    // Error during hop effects cleans up activeMotion/activeTokenKey and rethrows cleanly
    const throwingEffects = {
      spawnTrail: () => {},
      setUnderGlow: () => {
        throw new Error('Overlay fault');
      },
      spawnLandingPulse: () => {},
      spawnCaptureBurst: () => {}
    } as never;
    await expect(
      tokenAnim.animateTokenHops({
        playerId: 1,
        tokenIndex: 2,
        color: 'red',
        startDisplayCoord: [13, 6],
        stepDisplayCoords: [[12, 6]],
        isHomeRelease: false,
        effects: throwingEffects
      })
    ).rejects.toThrow('Overlay fault');
    expect(tokenAnim.activeTokenKey()).toBeNull();
  });
});
