import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../../app/core/engine/game-engine';
import { Player, PlayerColor } from '../../../app/core/models/game.models';
import { BotPlayerService } from '../../../app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../../app/core/services/dice.service';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playHeadlessMatch(colors: PlayerColor[], dice: DiceProbabilityService, bot: BotPlayerService): number[] {
  const players: Player[] = colors.map((color, idx) => ({
    id: idx + 1,
    name: color,
    color,
    type: 'computer',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
  const engine = new GameEngine(3, true);
  engine.start(players);

  let guard = 0;
  while ((engine.phase as string) !== 'GAME_OVER' && guard < 3000) {
    guard++;
    const rolled = dice.roll(engine.currentPlayer.color);
    engine.dice = rolled;
    if (rolled === 6 && engine.consecutiveSixes === 2) {
      engine.resolveTurn(rolled, 0, false);
      continue;
    }
    const legal = engine.legalMoves(rolled);
    if (!legal.length) {
      engine.resolveTurn(rolled, 0, false);
      continue;
    }
    engine.phase = 'SELECTING_TOKEN';
    const choice = bot.chooseMove(engine, 'medium');
    expect(legal).toContain(choice);
    const out = engine.move(choice, rolled);
    engine.resolveTurn(rolled, out.captures, out.finished);
  }

  expect(engine.phase).toBe('GAME_OVER');
  return engine.ranking;
}

describe('Phase 00 Simulation — Deterministic Multi-Player Full Matches (P00.6, P00.7)', () => {
  it('completes 2-player, 3-player, and 4-player matches with valid unique rankings', () => {
    const rng = mulberry32(8888);
    const dice = new DiceProbabilityService();
    dice.setPreset('fair');
    dice.setRandomSource(rng);
    const bot = new BotPlayerService();

    const r2 = playHeadlessMatch(['red', 'yellow'], dice, bot);
    expect(new Set(r2).size).toBe(2);

    const r3 = playHeadlessMatch(['red', 'green', 'yellow'], dice, bot);
    expect(new Set(r3).size).toBe(3);

    const r4 = playHeadlessMatch(['red', 'green', 'yellow', 'blue'], dice, bot);
    expect(new Set(r4).size).toBe(4);
  });
});
