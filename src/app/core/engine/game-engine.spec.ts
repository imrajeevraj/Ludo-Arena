import { describe, expect, it } from 'vitest';
import { COMMON_PATH, GameEngine } from './game-engine';
import { Player } from '../models/game.models';
import { DiceService } from '../services/dice.service';
import { BotPlayerService } from '../services/bot-player.service';

function players(): Player[] {
  return ['red','green','yellow','blue'].map((color, i) => ({
    id:i+1, name:color, color:color as Player['color'], type:'human', tokens:[-1,-1,-1,-1], finished:0, captured:0
  }));
}

describe('GameEngine', () => {
  it('uses a unique 52-square loop and each color starts in its matching quadrant', () => {
    expect(COMMON_PATH).toHaveLength(52);
    expect(new Set(COMMON_PATH.map(([row,col]) => `${row},${col}`)).size).toBe(52);
    const engine = new GameEngine();
    expect(engine.getCoordinate('red',0)).toEqual([6,1]);
    expect(engine.getCoordinate('green',0)).toEqual([1,8]);
    expect(engine.getCoordinate('blue',0)).toEqual([13,6]);
    expect(engine.getCoordinate('yellow',0)).toEqual([8,13]);
    expect(engine.getCoordinate('red',52)).toEqual([7,1]);
    expect(engine.getCoordinate('red',57)).toEqual([7,6]);
    expect(engine.getCoordinate('green',57)).toEqual([6,7]);
    expect(engine.getCoordinate('blue',57)).toEqual([8,7]);
    expect(engine.getCoordinate('yellow',57)).toEqual([7,8]);
    expect(engine.getCoordinate('red',58)).toBeNull();
  });

  it('requires 6 to release a token', () => {
    const engine = new GameEngine();
    engine.start(players());
    expect(engine.legalMoves(5)).toEqual([]);
    expect(engine.legalMoves(6)).toEqual([0,1,2,3]);
  });

  it('moves released tokens and requires exact home finish', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 6;
    expect(engine.move(0, 6)).toEqual({ captures:0, finished:false });
    expect(engine.currentPlayer.tokens[0]).toBe(0);
    engine.currentPlayer.tokens[0] = 56;
    expect(engine.legalMoves(2)).toEqual([]);
    expect(engine.legalMoves(1)).toEqual([0]);
  });

  it('captures an opponent outside a safe square', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.currentPlayer.tokens[0] = 0;
    engine.players[1].tokens[0] = 40;
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 1;
    expect(engine.move(0, 1)).toEqual({ captures:1, finished:false });
    expect(engine.players[1].tokens[0]).toBe(-1);
    expect(engine.currentPlayer.captured).toBe(1);
  });

  it('does not capture on protected safe squares', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.currentPlayer.tokens[0] = 7;
    engine.players[1].tokens[0] = 47;
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 1;
    expect(engine.move(0, 1)).toEqual({ captures:0, finished:false });
    expect(engine.players[1].tokens[0]).toBe(47);
  });

  it('switches turns automatically', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.nextTurn();
    expect(engine.currentPlayer.color).toBe('green');
  });

  it('switches after three consecutive sixes', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.resolveTurn(6, 0, false);
    engine.resolveTurn(6, 0, false);
    expect(engine.currentPlayer.color).toBe('red');
    engine.resolveTurn(6, 0, false);
    expect(engine.currentPlayer.color).toBe('green');
  });

  it('ranks a player only after all four tokens finish', () => {
    const engine = new GameEngine();
    engine.start(players());
    engine.currentPlayer.tokens = [57,57,57,56];
    engine.currentPlayer.finished = 3;
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 1;
    expect(engine.move(3, 1)).toEqual({ captures:0, finished:true });
    engine.resolveTurn(1, 0, true);
    expect(engine.ranking).toEqual([1]);
    expect(engine.phase).toBe('WAITING_FOR_ROLL');
  });
});

describe('BotPlayerService', () => {
  it.each(['easy','medium','hard'] as const)('chooses a legal move on %s difficulty', difficulty => {
    const engine = new GameEngine();
    engine.start(players());
    engine.phase = 'SELECTING_TOKEN';
    engine.dice = 6;
    const move = new BotPlayerService().chooseMove(engine, difficulty);
    expect(engine.legalMoves(6)).toContain(move);
  });
});

describe('DiceService distributions', () => {
  it('matches the strong distribution for 100,000 rolls per color', () => {
    const dice = new DiceService();
    dice.setPreset('strong');
    let seed = 17;
    dice.setRandomSource(() => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; });
    for (const [color, sixChance, otherChance] of [
      ['blue',.35,.13],['green',.35,.13],['red',.08,.184],['yellow',.08,.184]
    ] as const) {
      const counts = [0,0,0,0,0,0,0];
      for (let i=0;i<100000;i++) counts[dice.roll(color)]++;
      for (let face=1; face<=5; face++) {
        expect(counts[face] / 100000).toBeCloseTo(otherChance, 2);
      }
      expect(counts[6] / 100000).toBeCloseTo(sixChance, 2);
    }
  });

  it('uses equal probabilities in classic mode for all four colors', () => {
    const dice = new DiceService();
    dice.setPreset('fair');
    let seed = 23;
    dice.setRandomSource(() => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; });
    for (const color of ['red','green','yellow','blue'] as const) {
      const counts = [0,0,0,0,0,0,0];
      for (let i=0;i<100000;i++) counts[dice.roll(color)]++;
      for (let value=1; value<=6; value++) {
        expect(counts[value] / 100000).toBeCloseTo(1 / 6, 2);
      }
    }
  });

  it('normalizes and validates custom distributions', () => {
    const dice = new DiceService();
    dice.setCustom({1:1,2:1,3:1,4:1,5:1,6:5}, {1:2,2:2,3:2,4:2,5:2,6:1});
    expect(dice.config.blueGreen[6]).toBeCloseTo(.5);
    expect(dice.config.redYellow[6]).toBeCloseTo(1/11);
    expect(() => dice.setCustom({1:0,2:0,3:0,4:0,5:0,6:0}, {1:1,2:1,3:1,4:1,5:1,6:1})).toThrow();
  });
});
