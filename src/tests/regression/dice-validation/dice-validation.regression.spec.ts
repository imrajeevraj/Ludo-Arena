import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { GameEngine } from '../../../app/core/engine/game-engine';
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
});
