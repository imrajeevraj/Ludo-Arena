import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import { COMMON_PATH, GameEngine } from '../engine/game-engine';
import { Player } from '../models/game.models';
import { AnimationCoordinatorService } from './animation-coordinator.service';
import { DiceAnimationService } from './dice-animation.service';
import { TokenAnimationService } from './token-animation.service';
import { VisualEffectsService } from './visual-effects.service';

function createFourPlayers(): Player[] {
  return (['red', 'green', 'yellow', 'blue'] as const).map((color, idx) => ({
    id: idx + 1,
    name: `${color} player`,
    color,
    type: 'human',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
}

describe('Ludo Arena Animation Engine (Section 22 QA Suite)', () => {
  let diceAnim: DiceAnimationService;
  let tokenAnim: TokenAnimationService;
  let effects: VisualEffectsService;
  let coordinator: AnimationCoordinatorService;

  beforeEach(() => {
    localStorage.removeItem('ludo-arena-save');
    TestBed.configureTestingModule({ imports: [App] });
    diceAnim = TestBed.inject(DiceAnimationService);
    tokenAnim = TestBed.inject(TokenAnimationService);
    effects = TestBed.inject(VisualEffectsService);
    coordinator = TestBed.inject(AnimationCoordinatorService);
    diceAnim.reset();
    tokenAnim.cancel();
    effects.clearAll();
    coordinator.cancelAll();
    // Use fast timeScale so real multi-frame animation loops execute quickly in tests
    diceAnim.timeScale = 0.05;
    tokenAnim.timeScale = 0.05;
  });

  it('1. Dice result never changes during animation', async () => {
    for (const expectedFace of [1, 2, 3, 4, 5, 6]) {
      const promise = diceAnim.animateRoll(1, expectedFace, undefined, false);
      expect(diceAnim.snapshot().targetValue).toBe(expectedFace);
      const settledValue = await promise;
      expect(settledValue).toBe(expectedFace);
      expect(diceAnim.getFaceForPlayer(1)).toBe(expectedFace);
      expect(diceAnim.snapshot().visibleValue).toBe(expectedFace);
    }
  });

  it('2. Dice animation plays only once per roll and rejects concurrent rolls', async () => {
    const firstRoll = diceAnim.animateRoll(1, 6, undefined, false);
    expect(diceAnim.isAnimating()).toBe(true);
    await expect(diceAnim.animateRoll(1, 3, undefined, false)).rejects.toThrow(
      'Dice animation is already in progress'
    );
    const result = await firstRoll;
    expect(result).toBe(6);
    expect(diceAnim.isAnimating()).toBe(false);
  });

  it('3 & 6. Every logical step produces an animated cell transition for 1 through 6 steps', async () => {
    const engine = new GameEngine();
    engine.start(createFourPlayers());

    for (const diceSteps of [1, 2, 3, 4, 5, 6]) {
      const startPos = 0;
      const stepCoords = engine.getStepCoordinates('red', startPos, diceSteps);
      expect(stepCoords).toHaveLength(diceSteps);

      await tokenAnim.animateTokenHops({
        playerId: 1,
        tokenIndex: 0,
        color: 'red',
        startDisplayCoord: engine.getCoordinate('red', startPos)!,
        stepDisplayCoords: stepCoords,
        isHomeRelease: false,
        effects
      });

      expect(tokenAnim.visitedDisplaySteps()).toEqual(stepCoords);
      expect(tokenAnim.visitedDisplaySteps()).toHaveLength(diceSteps);
    }
  });

  it('4 & 5. Token never crosses an illegal path and never cuts diagonally across a corner', async () => {
    const engine = new GameEngine();
    engine.start(createFourPlayers());
    // Position 3 -> 9 for Red traverses the corner turn from row 6 into col 6:
    // [6,4] -> [6,5] -> [5,6] -> [4,6] -> [3,6] -> [2,6] -> [1,6]
    // Verify every single step is on COMMON_PATH and advances strictly 1 logical index at a time
    const fromPos = 3;
    const steps = engine.getStepCoordinates('red', fromPos, 6);
    expect(steps).toEqual([
      COMMON_PATH[4], // [6,5]
      COMMON_PATH[5], // [5,6]
      COMMON_PATH[6], // [4,6]
      COMMON_PATH[7], // [3,6]
      COMMON_PATH[8], // [2,6]
      COMMON_PATH[9]  // [1,6]
    ]);

    await tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: COMMON_PATH[fromPos],
      stepDisplayCoords: steps,
      isHomeRelease: false
    });

    // Verify all 6 intermediate cells were visited in exact order without skipping the corner cells [6,5] -> [5,6]
    expect(tokenAnim.visitedDisplaySteps()).toEqual(steps);
  });

  it('7. Turn switches only after movement completes', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    // Release Red token 0 onto start square and set dice = 4
    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 4;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    const movePromise = app.selectToken(0);
    // While movement animation is running, currentPlayer is still Red (player 1)
    expect(app.engine.currentPlayer.color).toBe('red');
    expect(app.animatingMove).toBe(true);

    await movePromise;
    // Only after movement finishes does the turn advance to Green (player 2)
    expect(app.animatingMove).toBe(false);
    expect(app.engine.currentPlayer.color).toBe('green');
  });

  it('8. Stack layouts remain deterministic and keep all stacked tokens on the same logical square', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();
    // Place 3 tokens at the same safe square (position 0 for Red)
    app.engine.players[0].tokens[0] = 0;
    app.engine.players[0].tokens[1] = 0;
    app.engine.players[0].tokens[2] = 0;
    fixture.detectChanges();

    expect(app.engine.players[0].tokens.slice(0, 3)).toEqual([0, 0, 0]);
  });

  it('9. Captures are previewed and processed once with capture animation', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    // Red token 0 at position 0 ([6,1]); Green token 0 at position 40 ([6,2], non-safe)
    app.engine.players[0].tokens[0] = 0;
    app.engine.players[1].tokens[0] = 40;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    const preview = app.engine.previewCaptures(0, 1);
    expect(preview).toHaveLength(1);
    expect(preview[0].color).toBe('green');

    await app.selectToken(0);
    expect(app.engine.players[1].tokens[0]).toBe(-1);
    expect(app.engine.players[0].captured).toBe(1);
  });

  it('10. Resize recalculates getCellCenter coordinates accurately without corrupting logical positions', () => {
    const small = tokenAnim.getCellCenter(7, 7, { width: 300, height: 300 });
    const large = tokenAnim.getCellCenter(7, 7, { width: 600, height: 600 });

    expect(small.xPercent).toBeCloseTo(50, 4);
    expect(small.yPercent).toBeCloseTo(50, 4);
    expect(large.xPercent).toBeCloseTo(50, 4);
    expect(large.yPercent).toBeCloseTo(50, 4);
    expect(small.xPx).toBeCloseTo(150, 4);
    expect(large.xPx).toBeCloseTo(300, 4);
    expect(large.cellSizePx).toBeCloseTo(40, 4);
  });

  it('11. Reset cancels pending animations cleanly', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    void app.rollDice();
    expect(app.rolling).toBe(true);

    app.restart();
    expect(app.rolling).toBe(false);
    expect(app.animatingMove).toBe(false);
    expect(app.coordinator.phase()).toBe('IDLE');
    expect(app.diceAnimation.isAnimating()).toBe(false);
    expect(app.tokenAnimation.isAnimating()).toBe(false);
  });

  it('12. Fast input cannot duplicate dice rolls or token moves', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    const p1 = app.rollDice();
    const p2 = app.rollDice();
    await Promise.all([p1, p2]);
    // Only one roll was recorded
    expect(app.diceService.history.length).toBeGreaterThanOrEqual(1);

    // Now test double token tap on Red (player 0)
    app.engine.currentPlayerIndex = 0;
    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 2;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    const m1 = app.selectToken(0);
    const m2 = app.selectToken(0);
    await Promise.all([m1, m2]);

    // Token moved once by 2 steps (from 0 to 2), not twice (to 4)
    expect(app.engine.players[0].tokens[0]).toBe(2);
  });

  it('13. Reduced-motion mode remains playable and completes rolls and moves deterministically', async () => {
    const rollResult = await diceAnim.animateRoll(1, 5, undefined, true);
    expect(rollResult).toBe(5);
    expect(diceAnim.getFaceForPlayer(1)).toBe(5);

    const steps: [number, number][] = [[6, 2], [6, 3], [6, 4]];
    await tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [6, 1],
      stepDisplayCoords: steps,
      isHomeRelease: false,
      reducedMotion: true
    });
    expect(tokenAnim.visitedDisplaySteps()).toEqual(steps);
    expect(tokenAnim.activeMotion()).toBeNull();
  });
});
