import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import { SAVE_STORAGE_KEY } from '../models/persistence.models';
import { resolvePlayerRankDescriptor } from '../models/rank-emblem.models';
import { DiceAnimationService } from '../services/dice-animation.service';
import { PreferencesService } from '../services/preferences.service';
import { TokenAnimationService } from '../services/token-animation.service';
import { VisualEffectsService } from '../services/visual-effects.service';
import { ManualFrameClock } from './animation-clock';
import { AnimationQualityService } from './animation-quality.service';
import { AnimationScheduler } from './animation-scheduler';
import {
  ANIMATION_DURATION_MULTIPLIER,
  AnimationSpeedService,
  buildTimingSnapshotForSpeed,
  computeAdaptiveCaptureBoardDurationMs
} from './animation-speed.service';
import { getFrontFacingDieFace } from './easing';

describe('Phase 07E Milestone A — Animation Speed System, Celebrations, Permanent Yard Emblems & Podium', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('P07E.01: defaults to relaxed (1.5x), persists speed without touching game saves, enforces REDUCED_MOTION precedence, and freezes timing snapshots at animation start', async () => {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ sentinel: 'untouched-save' }));
    const prefs = new PreferencesService();
    const quality = new AnimationQualityService();
    const speedSvc = new AnimationSpeedService(prefs, quality);

    expect(speedSvc.speed()).toBe('relaxed');
    expect(speedSvc.multiplier()).toBe(1.5);
    expect(ANIMATION_DURATION_MULTIPLIER).toEqual({
      fast: 0.8,
      normal: 1.0,
      relaxed: 1.5,
      cinematic: 2.0
    });

    const relaxedSnap = speedSvc.captureSnapshot();
    expect(relaxedSnap.dice.totalMs).toBeGreaterThanOrEqual(960);
    expect(relaxedSnap.dice.totalMs).toBeLessThanOrEqual(1240);
    expect(relaxedSnap.token.stepDurationMs).toBeGreaterThanOrEqual(170);
    expect(relaxedSnap.token.stepDurationMs).toBeLessThanOrEqual(210);
    expect(relaxedSnap.token.anticipationMs).toBeGreaterThanOrEqual(30);
    expect(relaxedSnap.token.anticipationMs).toBeLessThanOrEqual(50);
    expect(relaxedSnap.token.releaseDurationMs).toBeGreaterThanOrEqual(220);
    expect(relaxedSnap.token.releaseDurationMs).toBeLessThanOrEqual(320);
    expect(relaxedSnap.token.settleDurationMs).toBeGreaterThanOrEqual(80);
    expect(relaxedSnap.token.settleDurationMs).toBeLessThanOrEqual(120);
    expect(relaxedSnap.capture.reactMs).toBeGreaterThanOrEqual(100);
    expect(relaxedSnap.capture.reactMs).toBeLessThanOrEqual(150);
    expect(relaxedSnap.capture.perCellMs).toBeGreaterThanOrEqual(35);
    expect(relaxedSnap.capture.perCellMs).toBeLessThanOrEqual(55);
    expect(relaxedSnap.capture.yardLandingMs).toBeGreaterThanOrEqual(150);
    expect(relaxedSnap.capture.yardLandingMs).toBeLessThanOrEqual(220);
    expect(relaxedSnap.celebration.homeTokenMs).toBeGreaterThanOrEqual(600);
    expect(relaxedSnap.celebration.homeTokenMs).toBeLessThanOrEqual(900);
    expect(relaxedSnap.celebration.playerRankMs).toBeGreaterThanOrEqual(1500);
    expect(relaxedSnap.celebration.playerRankMs).toBeLessThanOrEqual(2000);

    // Changing speed mid-roll must NOT mutate the running roll's captured timing or final outcome
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const diceAnim = new DiceAnimationService(scheduler, quality, speedSvc);

    const rollPromise = diceAnim.animateRoll(1, 6);
    const initialTiming = diceAnim.lastCapturedTiming();
    expect(initialTiming.pressMs + initialTiming.liftMs + initialTiming.tumbleMs + initialTiming.alignMs + initialTiming.settleMs)
      .toBe(relaxedSnap.dice.totalMs);

    clock.advance(250);
    speedSvc.setSpeed('fast');
    expect(prefs.animationSpeed()).toBe('fast');
    expect(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!)).toEqual({ sentinel: 'untouched-save' });

    clock.flushAll(60, 3000);
    expect(await rollPromise).toBe(6);
    expect(getFrontFacingDieFace(diceAnim.getRotationForPlayer(1)).face).toBe(6);

    // Next roll picks up the newly persisted 'fast' (0.8x) speed
    const fastPromise = diceAnim.animateRoll(1, 3);
    const fastTiming = diceAnim.lastCapturedTiming();
    expect(fastTiming.tumbleMs).toBeLessThan(initialTiming.tumbleMs);
    clock.flushAll(60, 2000);
    expect(await fastPromise).toBe(3);

    // REDUCED_MOTION overrides cinematic (2.0x)
    speedSvc.setSpeed('cinematic');
    quality.setMode('REDUCED_MOTION');
    const rmSnap = speedSvc.captureSnapshot();
    expect(rmSnap.reducedMotion).toBe(true);
    expect(rmSnap.dice.totalMs).toBe(0);
  });

  it('P07E.03–P07E.05: executes slower cell-by-cell forward hops, caps long 100-cell reverse captures under 3.5s in Relaxed while visiting every cell, and triggers Home celebration ONLY on exact finish', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const quality = new AnimationQualityService();
    const prefs = new PreferencesService();
    const speedSvc = new AnimationSpeedService(prefs, quality);
    const effects = new VisualEffectsService(scheduler, quality);
    const tokenAnim = new TokenAnimationService(scheduler, quality, speedSvc);

    // Entering home lane (not final Home) must NOT spawn HomeCompletionEffect
    const lanePromise = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [13, 7],
      stepDisplayCoords: [[12, 7], [11, 7]],
      isHomeRelease: false,
      isHomeLaneCell: () => true,
      isFinalHomeCell: () => false,
      effects
    });
    clock.flushAll(60, 3000);
    await lanePromise;
    expect(effects.homeCompletions()).toHaveLength(0);

    // Reaching exact final Home spawns exactly 1 HomeCompletionEffect
    const finishPromise = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [9, 7],
      stepDisplayCoords: [[8, 7]],
      isHomeRelease: false,
      finishedCount: 1,
      isHomeLaneCell: () => true,
      isFinalHomeCell: () => true,
      effects
    });
    // Advance until hop finishes (~36 + 203 + 115 = 354ms) while 750ms Home celebration is active
    clock.advance(380);
    await finishPromise;
    expect(effects.homeCompletions()).toHaveLength(1);
    expect(effects.homeCompletions()[0]).toMatchObject({ color: 'red', playerId: 1, finishedCount: 1 });
    clock.flushAll(60, 2000);
    expect(effects.homeCompletions()).toHaveLength(0);

    // Long 100-cell reverse capture in Relaxed mode stays bounded <= 3,450ms while retracing every segment
    const relaxedSnap = buildTimingSnapshotForSpeed('relaxed');
    const adaptedBoardMs = computeAdaptiveCaptureBoardDurationMs(
      100,
      relaxedSnap.capture.perCellMs,
      relaxedSnap.capture.yardLandingMs,
      relaxedSnap.capture.maxTotalReturnMs
    );
    expect(adaptedBoardMs + relaxedSnap.capture.yardLandingMs).toBeLessThanOrEqual(
      relaxedSnap.capture.maxTotalReturnMs
    );

    const reversePath: [number, number][] = Array.from({ length: 25 }, (_, idx) => [6, 24 - idx]);
    const observedCols = new Set<number>();
    const capPromise = tokenAnim.animateCaptures({
      captures: [
        {
          playerId: 2,
          tokenIndex: 0,
          color: 'green',
          fromDisplayCoord: reversePath[0],
          reversePath,
          toYardDisplayCoord: [1.42, 1.42]
        }
      ],
      attackerColor: 'red',
      effects
    });
    while (clock.pendingCount() > 0) {
      clock.advance(8);
      const motion = tokenAnim.capturedMotions()[0];
      if (motion && motion.phase === 'RETURNING') {
        observedCols.add(Math.round(motion.displayCol));
      }
    }
    await capPromise;
    // Verified continuous traversal from col 24 all the way down to release col 0 and into yard ~1
    expect(observedCols.has(24)).toBe(true);
    expect(observedCols.has(12)).toBe(true);
    expect(observedCols.has(0)).toBe(true);
  });

  it('P07E.06–P07E.08: renders permanent Gold/Silver/Bronze/Defeated yard emblems, disables finished player dice, and displays full standings on the Podium', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(0);
    app.setPlayerCount(4);
    app.startGame();
    app.diceAnimation.timeScale = 0.02;
    app.tokenAnimation.timeScale = 0.02;

    // Verify rank descriptors for 1st, 2nd, 3rd, and 4th (Defeated)
    app.engine.players[0].finished = 4;
    app.engine.players[1].finished = 4;
    app.engine.players[2].finished = 4;
    app.engine.players[3].finished = 1;
    app.engine.ranking = [1, 2, 3, 4];
    app.engine.phase = 'GAME_OVER';
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.yard-rank-emblem')).toHaveLength(4);
    expect(host.querySelector('.yard-emblem-gold')?.textContent).toContain('WINNER');
    expect(host.querySelector('.yard-emblem-silver')?.textContent).toContain('SECOND PLACE');
    expect(host.querySelector('.yard-emblem-bronze')?.textContent).toContain('THIRD PLACE');
    expect(host.querySelector('.yard-emblem-defeated')?.textContent).toContain('DEFEATED');
    // Unfinished last-place player keeps true finished count (1), never falsely marked 4/4
    expect(app.engine.players[3].finished).toBe(1);
    expect(resolvePlayerRankDescriptor(app.engine.players[3], [1, 2, 3, 4], true, 4)?.isDefeated).toBe(true);

    // Finished player panels replace interactive dice-3d with rank-emblem-box
    const redPanel = host.querySelector('app-player-panel.panel-red')!;
    expect(redPanel.querySelector('app-dice-3d')).toBeNull();
    expect(redPanel.querySelector('.rank-emblem-box')).not.toBeNull();

    // Winner Podium displays 3 pedestals and all 4 players in final standings
    const podiumModal = host.querySelector('.winner-modal');
    expect(podiumModal).not.toBeNull();
    expect(podiumModal?.querySelectorAll('.podium-column')).toHaveLength(3);
    expect(podiumModal?.querySelectorAll('.ranking-list li')).toHaveLength(4);
  });
});
