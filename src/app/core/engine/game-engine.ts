import { EnginePhase, Player, PlayerColor, TurnHistoryEntry, VALID_PLAYER_COLORS, ValidDiceValue } from '../models/game.models';
import { AggregateMatchStats } from '../models/session.models';
import { BoundedRingBuffer, MAX_TURN_HISTORY } from './ring-buffer';

export const COMMON_PATH: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

export const START_OFFSETS: Record<PlayerColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
export const SAFE_SQUARES = new Set(['6,1', '2,6', '1,8', '6,12', '8,13', '12,8', '13,6', '8,2']);

const COLOR_SET = new Set<PlayerColor>(VALID_PLAYER_COLORS);
const HOME_PATHS: Record<PlayerColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
};

/**
 * Centralized authoritative dice validator (P01.1 / REC-002).
 * Accepts strictly integer values 1 through 6.
 */
export function isValidDiceValue(value: unknown): value is ValidDiceValue {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

export function isValidTokenPosition(position: unknown): position is number {
  return typeof position === 'number' && Number.isInteger(position) && position >= -1 && position <= 57;
}

export function isValidTokenIndex(index: unknown): index is number {
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 && index <= 3;
}

export class GameEngine {
  players: Player[] = [];
  currentPlayerIndex = 0;
  dice: number | null = null;
  private readonly historyBuffer = new BoundedRingBuffer<TurnHistoryEntry>(MAX_TURN_HISTORY);
  phase: EnginePhase = 'WAITING_FOR_ROLL';
  consecutiveSixes = 0;
  ranking: number[] = [];
  stats: AggregateMatchStats = {
    totalRolls: 0,
    totalMoves: 0,
    totalCaptures: 0,
    totalSixes: 0
  };

  constructor(public maxConsecutiveSixes = 3, public extraTurnOnCapture = true) {}

  get history(): TurnHistoryEntry[] {
    return this.historyBuffer.toArray();
  }

  set history(entries: TurnHistoryEntry[]) {
    this.historyBuffer.replaceAll(Array.isArray(entries) ? entries : []);
  }

  resetHistory(): void {
    this.historyBuffer.clear();
  }

  /**
   * Atomically validates player configuration before mutating any session state (P01.1 / REC-023).
   */
  start(players: Player[]): void {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
      throw new RangeError('Ludo requires between 2 and 4 players');
    }

    const seenIds = new Set<number>();
    const seenColors = new Set<PlayerColor>();
    const validatedPlayers: Player[] = [];

    for (const player of players) {
      if (!player || typeof player !== 'object') {
        throw new TypeError('Invalid player entry');
      }
      if (typeof player.id !== 'number' || !Number.isInteger(player.id) || player.id <= 0) {
        throw new RangeError('Each player must have a positive integer ID');
      }
      if (seenIds.has(player.id)) {
        throw new Error(`Duplicate player ID: ${player.id}`);
      }
      if (!COLOR_SET.has(player.color)) {
        throw new RangeError(`Invalid player color: ${String(player.color)}`);
      }
      if (seenColors.has(player.color)) {
        throw new Error(`Duplicate player color: ${player.color}`);
      }
      if (player.type !== 'human' && player.type !== 'computer') {
        throw new RangeError(`Invalid player type: ${String(player.type)}`);
      }
      const trimmedName = typeof player.name === 'string' ? player.name.trim() : '';
      if (!trimmedName || trimmedName.length > 40) {
        throw new RangeError('Each player name must be between 1 and 40 non-whitespace characters');
      }

      seenIds.add(player.id);
      seenColors.add(player.color);
      validatedPlayers.push({
        ...player,
        name: trimmedName,
        tokens: [-1, -1, -1, -1],
        finished: 0,
        captured: 0
      });
    }

    this.players = validatedPlayers;
    this.currentPlayerIndex = 0;
    this.dice = null;
    this.historyBuffer.clear();
    this.ranking = [];
    this.consecutiveSixes = 0;
    this.stats = {
      totalRolls: 0,
      totalMoves: 0,
      totalCaptures: 0,
      totalSixes: 0
    };
    this.phase = 'WAITING_FOR_ROLL';
  }

  get currentPlayer(): Player {
    return this.players[this.currentPlayerIndex];
  }

  isValidDice(value: unknown): value is ValidDiceValue {
    return isValidDiceValue(value);
  }

  /**
   * Checks whether rolling `dice` triggers the configured consecutive-sixes turn limit (P01.2 / REC-015 / REC-024a).
   */
  wouldExceedConsecutiveSixes(dice: number): boolean {
    if (!isValidDiceValue(dice)) return false;
    return dice === 6 && this.maxConsecutiveSixes > 0 && this.consecutiveSixes >= this.maxConsecutiveSixes - 1;
  }

  getCoordinate(color: PlayerColor, position: number): [number, number] | null {
    if (!COLOR_SET.has(color) || !isValidTokenPosition(position) || position < 0) return null;
    if (position >= 52) {
      const homeOffset = position - 52;
      return HOME_PATHS[color][homeOffset] ?? null;
    }
    return COMMON_PATH[(START_OFFSETS[color] + position) % 52] ?? null;
  }

  getStepPositions(fromPosition: number, dice: number): number[] {
    if (!isValidDiceValue(dice) || !isValidTokenPosition(fromPosition) || fromPosition === 57) {
      return [];
    }
    if (fromPosition < 0) {
      return dice === 6 ? [0] : [];
    }
    if (fromPosition + dice > 57) return [];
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
    dice: number = this.dice ?? Number.NaN,
    player = this.currentPlayer
  ): { playerId: number; tokenIndex: number; color: PlayerColor; position: number; coordinate: [number, number] }[] {
    if (!isValidTokenIndex(tokenIndex) || !isValidDiceValue(dice) || !player) return [];
    if (!this.legalMoves(dice, player).includes(tokenIndex)) return [];
    const old = player.tokens[tokenIndex];
    const next = old < 0 ? 0 : old + dice;
    if (next >= 52) return [];
    const coord = this.getCoordinate(player.color, next);
    if (!coord) return [];
    const [row, col] = coord;
    if (SAFE_SQUARES.has(`${row},${col}`)) return [];
    const captured: {
      playerId: number;
      tokenIndex: number;
      color: PlayerColor;
      position: number;
      coordinate: [number, number];
    }[] = [];
    for (const opponent of this.players) {
      if (opponent.id === player.id) continue;
      for (let i = 0; i < opponent.tokens.length; i++) {
        const oppPos = opponent.tokens[i];
        if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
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

  legalMoves(dice: number = this.dice ?? Number.NaN, player = this.currentPlayer): number[] {
    if (!isValidDiceValue(dice) || !player || !Array.isArray(player.tokens) || player.tokens.length !== 4) {
      return [];
    }
    if (player.finished >= 4 || this.ranking.includes(player.id)) {
      return [];
    }
    const legal: number[] = [];
    for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
      const position = player.tokens[tokenIndex];
      if (!isValidTokenPosition(position) || position === 57) continue;
      if (position < 0) {
        if (dice === 6) legal.push(tokenIndex);
      } else if (position + dice <= 57) {
        legal.push(tokenIndex);
      }
    }
    return legal;
  }

  /**
   * Evaluates an authoritative dice roll from WAITING_FOR_ROLL or ROLLING, enforcing
   * finished-player guards, consecutive-sixes forfeiture, and no-legal-move resolution (P01.2).
   */
  evaluateRoll(dice: number): 'CONSECUTIVE_SIXES_FORFEIT' | 'NO_LEGAL_MOVES' | 'SELECTING_TOKEN' {
    if (this.phase !== 'WAITING_FOR_ROLL' && this.phase !== 'ROLLING') {
      throw new Error(`Cannot evaluate roll in phase ${this.phase}`);
    }
    if (!isValidDiceValue(dice)) {
      throw new RangeError('Dice roll must be an integer between 1 and 6');
    }
    const player = this.currentPlayer;
    if (!player || player.finished >= 4 || this.ranking.includes(player.id)) {
      this.nextTurn();
      return 'NO_LEGAL_MOVES';
    }

    this.dice = dice;

    if (this.wouldExceedConsecutiveSixes(dice)) {
      this.phase = 'RESOLVING_TURN';
      this.resolveTurn(dice, 0, false);
      return 'CONSECUTIVE_SIXES_FORFEIT';
    }

    const moves = this.legalMoves(dice, player);
    if (moves.length === 0) {
      this.phase = 'RESOLVING_TURN';
      this.resolveTurn(dice, 0, false);
      return 'NO_LEGAL_MOVES';
    }

    this.phase = 'SELECTING_TOKEN';
    return 'SELECTING_TOKEN';
  }

  /**
   * Atomically validates and executes a token move using the authoritative stored dice value (P01.1 / REC-002).
   */
  move(tokenIndex: number, dice: number = this.dice as number): { captures: number; finished: boolean } {
    if (this.phase !== 'SELECTING_TOKEN') {
      throw new Error('A token cannot be moved now');
    }
    if (!isValidDiceValue(this.dice)) {
      throw new RangeError('No valid authoritative dice roll is active');
    }
    if (!isValidDiceValue(dice) || dice !== this.dice) {
      throw new RangeError('Requested move dice does not match the authoritative dice roll');
    }
    if (!isValidTokenIndex(tokenIndex)) {
      throw new RangeError('Token index must be an integer between 0 and 3');
    }

    const player = this.currentPlayer;
    if (!player || player.finished >= 4 || this.ranking.includes(player.id)) {
      throw new Error('Current player is not eligible to move');
    }
    if (!this.legalMoves(dice, player).includes(tokenIndex)) {
      throw new Error('Illegal move');
    }

    const old = player.tokens[tokenIndex];
    const next = old < 0 ? 0 : old + dice;
    const destinationCoord = this.getCoordinate(player.color, next);
    if (!destinationCoord) {
      throw new Error('Invalid destination coordinate');
    }

    // All preconditions verified — apply mutations atomically
    player.tokens[tokenIndex] = next;
    player.finished = player.tokens.filter(pos => pos === 57).length;

    let captures = 0;
    if (next < 52) {
      const [row, col] = destinationCoord;
      if (!SAFE_SQUARES.has(`${row},${col}`)) {
        for (const opponent of this.players) {
          if (opponent.id === player.id) continue;
          for (let i = 0; i < opponent.tokens.length; i++) {
            const oppPos = opponent.tokens[i];
            if (!isValidTokenPosition(oppPos) || oppPos < 0 || oppPos >= 52) continue;
            const opponentCell = this.getCoordinate(opponent.color, oppPos);
            if (opponentCell && opponentCell[0] === row && opponentCell[1] === col) {
              opponent.tokens[i] = -1;
              captures++;
            }
          }
        }
        player.captured += captures;
      }
    }

    this.historyBuffer.push({ playerId: player.id, dice, captures, timestamp: Date.now() });
    this.stats.totalMoves = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalMoves + 1);
    this.stats.totalCaptures = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalCaptures + captures);
    if (player.finished === 4 && !this.ranking.includes(player.id)) {
      this.ranking.push(player.id);
    }
    this.phase = 'RESOLVING_TURN';
    return { captures, finished: next === 57 };
  }

  /**
   * Resolves turn precedence deterministically (P01.2 / REC-005 / REC-015 / REC-024a):
   * 1. Validate dice & current state
   * 2. Reconcile player completion & rankings
   * 3. Check match completion -> immediate GAME_OVER
   * 4. Isolate finished current player (never grant bonus turn)
   * 5. Apply consecutive-sixes limit (>= maxConsecutiveSixes)
   * 6. Evaluate eligible bonus turn (rolling 6 or capture)
   * 7. Advance to next eligible player
   */
  resolveTurn(dice: number, captures: number, _reachedHome: boolean): void {
    if (this.phase === 'GAME_OVER') {
      this.dice = null;
      return;
    }
    if (!isValidDiceValue(dice)) {
      throw new RangeError('Cannot resolve turn with an invalid dice value');
    }
    if (!Number.isInteger(captures) || captures < 0) {
      throw new RangeError('Captures count must be a non-negative integer');
    }

    this.stats.totalRolls = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalRolls + 1);
    if (dice === 6) {
      this.stats.totalSixes = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalSixes + 1);
    }

    const player = this.currentPlayer;
    if (player) {
      player.finished = player.tokens.filter(pos => pos === 57).length;
      if (player.finished === 4 && !this.ranking.includes(player.id)) {
        this.ranking.push(player.id);
      }
    }

    // Check match completion or finished active player BEFORE any bonus-turn evaluation (REC-005)
    if (this.isMatchComplete() || !player || player.finished >= 4 || this.ranking.includes(player.id)) {
      this.consecutiveSixes = 0;
      this.nextTurn();
      return;
    }

    if (dice === 6) {
      this.consecutiveSixes = Math.min(Number.MAX_SAFE_INTEGER, this.consecutiveSixes + 1);
    } else {
      this.consecutiveSixes = 0;
    }

    if (this.maxConsecutiveSixes > 0 && this.consecutiveSixes >= this.maxConsecutiveSixes) {
      this.consecutiveSixes = 0;
      this.nextTurn();
      return;
    }

    const extra = dice === 6 || (this.extraTurnOnCapture && captures > 0);
    if (extra) {
      this.phase = 'WAITING_FOR_ROLL';
      this.dice = null;
      return;
    }

    this.nextTurn();
  }

  /**
   * Bounded next-player traversal (P01.1 / REC-007): inspects at most `players.length` candidates.
   */
  nextTurn(): void {
    const count = this.players.length;
    if (count < 2) {
      throw new Error('Cannot advance turn without at least 2 players');
    }

    // Reconcile deduplicated valid rankings
    const validIds = new Set(this.players.map(p => p.id));
    const dedupedRanking: number[] = [];
    for (const id of this.ranking) {
      if (validIds.has(id) && !dedupedRanking.includes(id)) {
        dedupedRanking.push(id);
      }
    }
    for (const p of this.players) {
      p.finished = p.tokens.filter(pos => pos === 57).length;
      if (p.finished === 4 && !dedupedRanking.includes(p.id)) {
        dedupedRanking.push(p.id);
      }
    }
    this.ranking = dedupedRanking;

    if (this.isMatchComplete()) {
      this.finalizeGameOver();
      return;
    }

    const baseIndex =
      Number.isInteger(this.currentPlayerIndex) && this.currentPlayerIndex >= 0 && this.currentPlayerIndex < count
        ? this.currentPlayerIndex
        : 0;

    let nextIndex = -1;
    for (let offset = 1; offset <= count; offset++) {
      const candidateIdx = (baseIndex + offset) % count;
      const candidate = this.players[candidateIdx];
      if (candidate && candidate.finished < 4 && !this.ranking.includes(candidate.id)) {
        nextIndex = candidateIdx;
        break;
      }
    }

    if (nextIndex === -1) {
      this.finalizeGameOver();
      return;
    }

    this.currentPlayerIndex = nextIndex;
    this.consecutiveSixes = 0;
    this.phase = 'WAITING_FOR_ROLL';
    this.dice = null;
  }

  rollNoMove(dice: number): void {
    if (!isValidDiceValue(dice)) {
      throw new RangeError('Dice roll must be an integer between 1 and 6');
    }
    this.dice = dice;
    if (this.legalMoves(dice).length === 0) {
      this.resolveTurn(dice, 0, false);
    }
  }

  private isMatchComplete(): boolean {
    if (this.players.length < 2) return false;
    if (this.ranking.length >= this.players.length - 1) return true;
    const activeEligible = this.players.filter(p => p.finished < 4 && !this.ranking.includes(p.id));
    return activeEligible.length <= 1;
  }

  private finalizeGameOver(): void {
    for (const p of this.players) {
      if (!this.ranking.includes(p.id)) {
        this.ranking.push(p.id);
      }
    }
    this.consecutiveSixes = 0;
    this.dice = null;
    this.phase = 'GAME_OVER';
  }
}
