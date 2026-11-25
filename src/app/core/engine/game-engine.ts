import { Player, PlayerColor, TurnHistoryEntry } from '../models/game.models';

export const COMMON_PATH: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],[6,0]
];

export const START_OFFSETS: Record<PlayerColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
export const SAFE_SQUARES = new Set(['6,1','2,6','1,8','6,12','8,13','12,8','13,6','8,2']);

export class GameEngine {
  players: Player[] = [];
  currentPlayerIndex = 0;
  dice: number | null = null;
  history: TurnHistoryEntry[] = [];
  phase: 'WAITING_FOR_ROLL'|'ROLLING'|'SELECTING_TOKEN'|'MOVING'|'RESOLVING_TURN'|'GAME_OVER' = 'WAITING_FOR_ROLL';
  consecutiveSixes = 0;
  ranking: number[] = [];

  constructor(public maxConsecutiveSixes = 3, public extraTurnOnCapture = true) {}

  start(players: Player[]) {
    this.players = players.map(p => ({ ...p, tokens: [-1,-1,-1,-1], finished: 0, captured: 0 }));
    this.currentPlayerIndex = 0;
    this.dice = null;
    this.history = [];
    this.ranking = [];
    this.consecutiveSixes = 0;
    this.phase = 'WAITING_FOR_ROLL';
  }

  get currentPlayer() { return this.players[this.currentPlayerIndex]; }

  getCoordinate(color: PlayerColor, position: number): [number, number] | null {
    if (position < 0) return null;
    if (position > 57) return null;
    if (position >= 52) {
      const homeOffset = position - 52;
      const paths: Record<PlayerColor,[number,number][]> = {
        red: [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
        green: [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
        yellow: [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]],
        blue: [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]]
      };
      return paths[color][Math.min(homeOffset, 5)] ?? null;
    }
    return COMMON_PATH[(START_OFFSETS[color] + position) % 52];
  }

  getStepPositions(fromPosition: number, dice: number): number[] {
    if (fromPosition < 0) {
      return dice === 6 ? [0] : [];
    }
    if (fromPosition + dice > 57 || dice <= 0) return [];
    const steps: number[] = [];
    for (let step = 1; step <= dice; step++) {
      steps.push(fromPosition + step);
    }
    return steps;
  }

  getStepCoordinates(color: PlayerColor, fromPosition: number, dice: number): [number, number][] {
    return this.getStepPositions(fromPosition, dice)
      .map(pos => this.getCoordinate(color, pos))
      .filter((coord): coord is [number, number] => coord !== null);
  }

  previewCaptures(
    tokenIndex: number,
    dice: number,
    player = this.currentPlayer
  ): { playerId: number; tokenIndex: number; color: PlayerColor; position: number; coordinate: [number, number] }[] {
    if (!player || !this.legalMoves(dice, player).includes(tokenIndex)) return [];
    const old = player.tokens[tokenIndex];
    const next = old < 0 ? 0 : old + dice;
    if (next >= 52) return [];
    const coord = this.getCoordinate(player.color, next);
    if (!coord) return [];
    const [row, col] = coord;
    if (SAFE_SQUARES.has(`${row},${col}`)) return [];
    const captured: { playerId: number; tokenIndex: number; color: PlayerColor; position: number; coordinate: [number, number] }[] = [];
    for (const opponent of this.players) {
      if (opponent.id === player.id) continue;
      for (let i = 0; i < opponent.tokens.length; i++) {
        const oppPos = opponent.tokens[i];
        if (oppPos < 0 || oppPos >= 52) continue;
        const oppCell = this.getCoordinate(opponent.color, oppPos);
        if (oppCell && oppCell[0] === row && oppCell[1] === col) {
          captured.push({
            playerId: opponent.id,
            tokenIndex: i,
            color: opponent.color,
            position: oppPos,
            coordinate: [row, col]
          });
        }
      }
    }
    return captured;
  }

  legalMoves(dice: number, player = this.currentPlayer): number[] {
    return player.tokens.map((position, tokenIndex) => ({ position, tokenIndex })).filter(({position}) => {
      if (position === 57) return false;
      if (position < 0) return dice === 6;
      return position + dice <= 57;
    }).map(x => x.tokenIndex);
  }

  move(tokenIndex: number, dice: number): { captures: number; finished: boolean } {
    if (this.phase !== 'SELECTING_TOKEN') throw new Error('A token cannot be moved now');
    const player = this.currentPlayer;
    if (!this.legalMoves(dice, player).includes(tokenIndex)) throw new Error('Illegal move');
    const old = player.tokens[tokenIndex];
    const next = old < 0 ? 0 : old + dice;
    if (next === 57) player.finished++;
    player.tokens[tokenIndex] = next;
    let captures = 0;
    if (next < 52) {
      const [row, col] = this.getCoordinate(player.color, next)!;
      if (!SAFE_SQUARES.has(`${row},${col}`)) {
        for (const opponent of this.players) {
          if (opponent.id === player.id) continue;
          for (let i = 0; i < opponent.tokens.length; i++) {
            if (opponent.tokens[i] < 0 || opponent.tokens[i] >= 52) continue;
            const opponentCell = this.getCoordinate(opponent.color, opponent.tokens[i])!;
            if (opponentCell[0] === row && opponentCell[1] === col) {
              opponent.tokens[i] = -1;
              captures++;
            }
          }
        }
        player.captured += captures;
      }
    }
    this.history.push({ playerId: player.id, dice, captures, timestamp: Date.now() });
    this.phase = 'RESOLVING_TURN';
    if (player.finished === 4) this.ranking.push(player.id);
    return { captures, finished: next === 57 };
  }

  resolveTurn(dice: number, captures: number, _reachedHome: boolean) {
    const extra = dice === 6 || (this.extraTurnOnCapture && captures > 0);
    if (dice === 6) this.consecutiveSixes++;
    else this.consecutiveSixes = 0;
    if (this.maxConsecutiveSixes > 0 && this.consecutiveSixes >= this.maxConsecutiveSixes) {
      this.consecutiveSixes = 0;
      this.nextTurn();
      return;
    }
    if (extra) {
      this.phase = 'WAITING_FOR_ROLL';
      this.dice = null;
      return;
    }
    this.nextTurn();
  }

  nextTurn() {
    if (this.ranking.length >= this.players.length - 1) {
      const remaining = this.players.find(p => !this.ranking.includes(p.id));
      if (remaining) this.ranking.push(remaining.id);
      this.phase = 'GAME_OVER';
      return;
    }
    do {
      this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
    } while (this.players[this.currentPlayerIndex].finished === 4);
    this.phase = 'WAITING_FOR_ROLL';
    this.dice = null;
  }

  rollNoMove(dice: number) {
    this.dice = dice;
    if (this.legalMoves(dice).length === 0) this.resolveTurn(dice, 0, false);
  }
}
