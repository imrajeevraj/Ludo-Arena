import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { GameEngine, isValidDiceValue } from '../../../app/core/engine/game-engine';
import { Player } from '../../../app/core/models/game.models';
import { DiceProbabilityService } from '../../../app/core/services/dice.service';

function makePlayers(): Player[] {
  return (['red', 'green', 'yellow', 'blue'] as const).map((color, idx) => ({
    id: idx + 1,
    name: `${color} player`,
    color,
    type: 'human',
    tokens: [10, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
}

describe('Phase 00 Regression — Dice Validation & Configuration (REC-002, REC-006, REC-012, REC-013)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('REC-002a: GameEngine.legalMoves rejects zero, negative, >6, fractional, and NaN dice values', () => {
    const engine = new GameEngine();
    engine.start(makePlayers());
    engine.players[0].tokens = [10, -1, -1, -1];

    expect(engine.legalMoves(0)).toEqual([]);
    expect(engine.legalMoves(-1)).toEqual([]);
    expect(engine.legalMoves(7)).toEqual([]);
    expect(engine.legalMoves(57)).toEqual([]);
    expect(engine.legalMoves(2.5)).toEqual([]);
    expect(engine.legalMoves(Number.NaN)).toEqual([]);
  });

  it('REC-002b: GameEngine.move rejects dice values that do not match the authoritative stored roll', () => {
    const engine = new GameEngine();
    engine.start(makePlayers());
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 2; // Authoritative roll is 2 (no legal move from yard)

    expect(() => engine.move(0, 6)).toThrow();
    expect(engine.players[0].tokens[0]).toBe(-1);
  });

  it('REC-006: App.applyDicePreset rejects invalid custom six probabilities without leaving active config diverged from UI state', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setMode('advantage');
    app.setAdvantagePreset('strong'); // 35% / 8%

    app.advantagePreset = 'custom';
    app.customBlueSix = 120; // Invalid (> 99)
    app.customRedSix = 0; // Invalid (< 1)
    app.applyDicePreset();

    // Displayed custom percentage must match active DiceProbabilityService probability (clamped or rejected explicitly)
    const activeBlueSixPct = Math.round(app.diceService.config.blueGreen[6] * 100);
    expect(app.customBlueSix).toBe(activeBlueSixPct);
    expect(app.customBlueSix).toBeGreaterThanOrEqual(1);
    expect(app.customBlueSix).toBeLessThanOrEqual(99);
  });

  it('REC-012: Classic (advantage: false) ignores strategicBonus even when smartBoost is non-zero', () => {
    const dice = new DiceProbabilityService();
    dice.setPreset('strong'); // smartBoost = 0.12
    dice.config = { ...dice.config, advantage: false };

    let state = 1234567;
    dice.setRandomSource(() => {
      state = (state * 48271) % 2147483647;
      return state / 2147483647;
    });

    let sixCount = 0;
    const N = 12_000;
    for (let i = 0; i < N; i++) {
      if (dice.roll('blue', [6]) === 6) sixCount++;
    }
    expect(sixCount / N).toBeCloseTo(1 / 6, 2);
  });

  it('REC-013: Fair preset configures smartBoost = 0 so Classic mode has zero asymmetric boost', () => {
    const dice = new DiceProbabilityService();
    dice.setPreset('fair');
    expect(dice.config.advantage).toBe(false);
    expect(dice.config.smartBoost).toBe(0);
  });

  it('P01.1: Centralized dice and token-index validation rejects Infinity, undefined, null, non-numeric, and out-of-range inputs across all engine helpers', () => {
    const engine = new GameEngine();
    engine.start(makePlayers());
    engine.players[0].tokens = [10, -1, -1, -1];
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 3;

    const invalidDiceInputs: unknown[] = [
      -5,
      0,
      7,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      undefined,
      null,
      '6',
      {},
      []
    ];

    for (const invalid of invalidDiceInputs) {
      expect(isValidDiceValue(invalid)).toBe(false);
      expect(engine.isValidDice(invalid)).toBe(false);
      if (invalid !== undefined) {
        expect(engine.legalMoves(invalid as number)).toEqual([]);
        expect(engine.previewCaptures(0, invalid as number)).toEqual([]);
      }
      expect(engine.getStepPositions(10, invalid as number)).toEqual([]);
      expect(() => engine.rollNoMove(invalid as number)).toThrow();
      expect(() => engine.resolveTurn(invalid as number, 0, false)).toThrow();
      if (invalid !== undefined) {
        expect(() => engine.move(0, invalid as number)).toThrow();
      }
    }

    for (const badTokenIdx of [-1, 4, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(engine.previewCaptures(badTokenIdx, 3)).toEqual([]);
      expect(() => engine.move(badTokenIdx, 3)).toThrow();
    }

    // Engine state remains completely uncorrupted after all rejected calls
    expect(engine.players[0].tokens).toEqual([10, -1, -1, -1]);
    expect(engine.dice).toBe(3);
    expect(engine.phase).toBe('SELECTING_TOKEN');
  });

  it('P01.5: Preset configurations are deep-cloned so mutating active config never corrupts Classic or Strong presets, and invalid custom inputs block startGame()', () => {
    const dice = new DiceProbabilityService();
    // REC-013: All built-in presets disable dormant smartBoost (0) so disclosed static face weights are 100% authoritative
    for (const preset of ['fair', 'mild', 'strong'] as const) {
      dice.setPreset(preset);
      expect(dice.config.smartBoost).toBe(0);
    }
    dice.setPreset('fair');
    dice.config.blueGreen[6] = 0.9;
    dice.setPreset('fair');
    expect(dice.config.blueGreen[6]).toBeCloseTo(1 / 6, 8);

    // Explicit non-zero smartBoost with advantage=false still uses exact 1/6 cumulative boundaries (REC-012)
    dice.config = { ...dice.config, advantage: false, smartBoost: 0.25 };
    dice.setRandomSource(() => 5 / 6 - 0.0001);
    expect(dice.roll('blue', [6])).toBe(5);
    dice.setRandomSource(() => 5 / 6 + 0.0001);
    expect(dice.roll('blue', [6])).toBe(6);

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.setMode('advantage');
    app.setAdvantagePreset('custom');

    // Non-finite / empty input blocks Start Game visibly
    app.customBlueSix = Number.NaN;
    app.applyDicePreset();
    expect(app.customProbabilityError).toBeTruthy();
    expect(app.canStartGame()).toBe(false);
    app.startGame();
    expect(app.screen).toBe('setup');

    // Direct un-applied out-of-range input also safely blocks startGame()
    app.customProbabilityError = null;
    app.customBlueSix = 150;
    app.customRedSix = 10;
    app.startGame();
    expect(app.screen).toBe('setup');
    expect(app.customProbabilityError).toBeTruthy();

    // Valid custom configuration applies cleanly and matches UI disclosure single source of truth
    app.customBlueSix = 40;
    app.customRedSix = 5;
    app.applyDicePreset();
    app.acceptSharedRules(true);
    expect(app.canStartGame()).toBe(true);
    expect(app.activeBlueGreenSixPercent).toBe(40);
    expect(app.activeRedYellowSixPercent).toBe(5);
  });
});
