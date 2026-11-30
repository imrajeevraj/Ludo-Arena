import { GameEngine } from './game-engine';
import { boardRoute, LEGACY_RULESET, TRADITIONAL_RULESET } from './board-routes';
import { CLOCKWISE_COLORS, getHomeEntryDisplayCells, toDisplayCoord } from './board-geometry';
import { Player, PlayerColor } from '../models/game.models';
import { createAIStateSnapshot } from '../ai/engine/ai-state-snapshot';
import { SimulationEngine } from '../ai/simulation/simulation-engine';

function newEngine(color: PlayerColor = 'red') {
  const engine = new GameEngine(3, true, TRADITIONAL_RULESET);
  const colors = [color, ...CLOCKWISE_COLORS.filter(c => c !== color)];
  engine.start(colors.map((c, i): Player => ({
    id: i + 1, name: c, color: c, type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
  })));
  return engine;
}

describe('Traditional match rules', () => {
  it.each(CLOCKWISE_COLORS)('distinguishes the active token count from legal choices for %s', color => {
    const scenarios = [
      ...[1, 2, 3, 4, 5].map(dice => ({ tokens: [12, -1, -1, -1], dice, automatic: 0 })),
      { tokens: [12, -1, -1, -1], dice: 6, automatic: undefined },
      { tokens: [12, 54, -1, -1], dice: 4, automatic: undefined },
      { tokens: [12, 18, 24, -1], dice: 3, automatic: undefined },
      { tokens: [12, 18, 24, 30], dice: 2, automatic: undefined },
      { tokens: [56, 56, 56, 51], dice: 5, automatic: 3 },
      { tokens: [56, 56, 56, 54], dice: 5, automatic: undefined },
      { tokens: [56, 56, 56, -1], dice: 6, automatic: undefined },
      { tokens: [-1, -1, -1, -1], dice: 3, automatic: undefined },
      { tokens: [-1, -1, -1, -1], dice: 6, automatic: undefined }
    ];
    for (const { tokens, dice, automatic } of scenarios) {
      const engine = newEngine(color);
      engine.currentPlayer.tokens = tokens;
      engine.currentPlayer.finished = tokens.filter(p => p === engine.route.finish).length;
      const roll = engine.evaluateRoll(dice);
      expect(engine.automaticToken()).toBe(automatic);
      if (tokens.includes(12) && tokens.includes(54)) expect(engine.legalMoves()).toEqual([0]);
      if (tokens.includes(54) && tokens.includes(56)) expect(roll).toBe('NO_LEGAL_MOVES');
    }
    const bot = newEngine(color);
    bot.currentPlayer.type = 'computer';
    bot.currentPlayer.tokens[0] = 12;
    bot.evaluateRoll(4);
    expect(bot.automaticToken()).toBeUndefined();
  });

  it('branches from each middle outer cell straight into its lane in every orientation', () => {
    const engine = newEngine();
    const legacy = boardRoute(LEGACY_RULESET);
    const route = engine.route;
    expect(route.finish).toBe(56);
    for (const anchor of CLOCKWISE_COLORS) {
      const entries = getHomeEntryDisplayCells(anchor, engine.ruleset);
      expect(entries.map(entry => [entry.row, entry.col].join()).sort()).toEqual(['0,7', '14,7', '7,0', '7,14']);
      for (const entry of entries) {
        const project = (position: number) => toDisplayCoord(anchor, ...route.coordinates[entry.color][position]);
        expect(project(50)).toEqual([entry.row, entry.col]);
        expect(project(51)).toEqual([entry.targetLaneRow, entry.targetLaneCol]);
        expect(Math.abs(entry.row - entry.targetLaneRow) + Math.abs(entry.col - entry.targetLaneCol)).toBe(1);
        expect(engine.getStepCoordinates(entry.color, 50, 1)).toEqual([legacy.coordinates[entry.color][52]]);
        expect(route.coordinates[entry.color][51]).not.toEqual(legacy.coordinates[entry.color][51]);
        expect(engine.getStepPositions(55, 1)).toEqual([56]);
        expect(engine.getStepPositions(55, 2)).toEqual([]);
      }
    }
    expect(new Set(Object.values(route.coordinates).flatMap(track => track.slice(0, route.homeStart)).map(cell => cell.join())).size).toBe(52);
  });

  it.each([
    { position: 5, dice: 3, stay: false },
    { position: 5, dice: 6, stay: true },
    { position: 50, dice: 1, stay: false },
    { position: 53, dice: 3, stay: true },
    { position: 50, dice: 6, stay: true },
    { position: 53, dice: 3, stay: false, other: 3 },
    { position: 12, dice: 6, stay: true, captures: 2 },
    { position: 13, dice: 5, stay: true, captures: 2 }
  ])('keeps one resolved bonus and agrees with simulation for $position + $dice', ({ position, dice, stay, other, captures }) => {
    const engine = newEngine();
    engine.currentPlayer.tokens = [position, ...Array(3).fill(other ? 56 : -1)];
    engine.currentPlayer.finished = other ?? 0;
    if (captures) engine.players[1].tokens = [5, 5, -1, -1];
    expect(engine.evaluateRoll(dice)).toBe('SELECTING_TOKEN');
    const simulated = SimulationEngine.applyMoveAndResolveTurn(createAIStateSnapshot(engine), 0);
    const moved = engine.move(0, dice);
    engine.resolveTurn(dice, moved.captures, moved.finished);
    expect(moved.captures).toBe(captures ?? 0);
    expect(engine.currentPlayerIndex).toBe(stay ? 0 : 1);
    expect(engine.stats.totalRolls).toBe(1);
    expect(engine.stats.totalMoves).toBe(1);
    expect(createAIStateSnapshot(engine)).toEqual(simulated.state);
  });

  it('forfeits a prohibited six before a move and preserves the protected release square', () => {
    const engine = newEngine();
    engine.currentPlayer.tokens[0] = 10;
    engine.consecutiveSixes = 2;
    expect(engine.evaluateRoll(6)).toBe('CONSECUTIVE_SIXES_FORFEIT');
    expect(engine.players[0].tokens[0]).toBe(10);
    expect(engine.stats.totalMoves).toBe(0);
    engine.currentPlayerIndex = 0;
    engine.players[0].tokens[0] = 12;
    engine.players[1].tokens[0] = 0;
    expect(engine.evaluateRoll(1)).toBe('SELECTING_TOKEN');
    expect(engine.move(0, 1).captures).toBe(0);
    expect(engine.players[1].tokens[0]).toBe(0);
  });
});
