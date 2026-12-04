import {
  BoardType,
  EnginePhase,
  Player,
  PlayerColor,
  TurnHistoryEntry,
  OCTAGONAL_PLAYER_COLORS,
  ValidDiceValue,
  boardTypeForPlayerCount,
  colorsForBoardType,
  isSupportedPlayerCount
} from '../models/game.models';
import { AggregateMatchStats, emptySeatMetrics, MoveOrigin, SeatMetrics } from '../models/session.models';
import { getBoardDefinition } from './board-definitions';
import { BoundedRingBuffer, MAX_TURN_HISTORY } from './ring-buffer';

import { boardRoute, earnsBonusRoll, LEGACY_RULESET, TRADITIONAL_RULESET, RulesetVersion, SAFE_SQUARES } from './board-routes';
export { COMMON_PATH, START_OFFSETS, SAFE_SQUARES } from './board-routes';

const COLOR_SET = new Set<PlayerColor>(OCTAGONAL_PLAYER_COLORS);

/**
 * Centralized authoritative dice validator (P01.1 / REC-002).
 * Accepts strictly integer values 1 through 6.
 */
export function isValidDiceValue(value: unknown): value is ValidDiceValue {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

export function isValidTokenPosition(position: unknown, finish = boardRoute().finish): position is number {
  return typeof position === 'number' && Number.isInteger(position) && position >= -1 && position <= finish;
}

export function isValidTokenIndex(index: unknown): index is number {
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 && index <= 3;
}

export interface ForfeitOutcome {
  readonly ok: boolean;
  readonly reason?: 'MATCH_ALREADY_OVER' | 'PLAYER_NOT_FOUND' | 'ALREADY_FORFEITED' | 'ALREADY_FINISHED';
  readonly player?: Player;
  readonly wasCurrentPlayer: boolean;
  readonly matchEnded: boolean;
  readonly completionReason?: 'forfeit' | 'abandoned';
  readonly removedTokensCount: number;
  readonly legalMovesAfter: number[];
}

export class GameEngine {
  players: Player[] = [];
  currentPlayerIndex = 0;
  dice: number | null = null;
  private readonly historyBuffer = new BoundedRingBuffer<TurnHistoryEntry>(MAX_TURN_HISTORY);
  phase: EnginePhase = 'WAITING_FOR_ROLL';
  consecutiveSixes = 0;
  ranking: number[] = [];
  accounting: SeatMetrics[] = [];
  stats: AggregateMatchStats = {
    totalRolls: 0,
    totalMoves: 0,
    totalCaptures: 0,
    totalSixes: 0
  };

  constructor(
    public maxConsecutiveSixes = 3,
    public extraTurnOnCapture = true,
    public ruleset: RulesetVersion = LEGACY_RULESET,
    public boardId: BoardType = 'classic-square',
    public boardVersion = getBoardDefinition(boardId).version
  ) {}

  get route() {
    return boardRoute(this.ruleset, this.boardId, this.boardVersion);
  }

  get boardDefinition() {
    return getBoardDefinition(this.boardId, this.boardVersion);
  }

  automaticToken(): number | undefined {
    if (this.ruleset === LEGACY_RULESET || this.phase !== 'SELECTING_TOKEN' ||
        !isValidDiceValue(this.dice) || this.dice === 6 ||
        !this.isPlayerActiveEligible(this.currentPlayer) ||
        this.currentPlayer.type !== 'human') return undefined;
    const active = this.currentPlayer.tokens.flatMap((position, index) =>
      position >= 0 && position < this.route.finish ? [index] : []);
    return active.length === 1 && this.legalMoves().includes(active[0]) ? active[0] : undefined;
  }

  isPlayerActiveEligible(player: Player | undefined): boolean {
    return Boolean(
      player &&
        player.status !== 'forfeited' &&
        player.finished < 4 &&
        !this.ranking.includes(player.id)
    );
  }

  activeEligiblePlayers(): Player[] {
    return this.players.filter(p => this.isPlayerActiveEligible(p));
  }

  /**
   * Atomically forfeits an active participant mid-match:
   * - Marks the player as `forfeited` without changing board geometry or deleting committed history.
   * - Removes all unfinished tokens from active board occupancy (preventing blockades/captures).
   * - Clears active dice / bonus streak if they held the current turn.
   * - Finalizes GAME_OVER cleanly when <= 1 eligible active participant remains, placing forfeited
   *   participants strictly after finished and surviving participants.
   * - Otherwise advances the turn (if they were current) or recalculates legal moves for the active player.
   */
  forfeitPlayer(playerId: number): ForfeitOutcome {
    if (this.phase === 'GAME_OVER') {
      return {
        ok: false,
        reason: 'MATCH_ALREADY_OVER',
        wasCurrentPlayer: false,
        matchEnded: false,
        removedTokensCount: 0,
        legalMovesAfter: []
      };
    }

    const player = this.players.find(p => p.id === playerId);
    if (!player) {
      return {
        ok: false,
        reason: 'PLAYER_NOT_FOUND',
        wasCurrentPlayer: false,
        matchEnded: false,
        removedTokensCount: 0,
        legalMovesAfter: []
      };
    }

    if (player.status === 'forfeited') {
      return {
        ok: false,
        reason: 'ALREADY_FORFEITED',
        player,
        wasCurrentPlayer: false,
        matchEnded: false,
        removedTokensCount: 0,
        legalMovesAfter: []
      };
    }

    if (player.finished >= 4 || this.ranking.includes(player.id)) {
      return {
        ok: false,
        reason: 'ALREADY_FINISHED',
        player,
        wasCurrentPlayer: false,
        matchEnded: false,
        removedTokensCount: 0,
        legalMovesAfter: []
      };
    }

    const wasCurrentPlayer = this.currentPlayer?.id === player.id;
    let removedTokensCount = 0;
    const finishPos = this.route.finish;
    for (let i = 0; i < player.tokens.length; i++) {
      if (player.tokens[i] !== finishPos) {
        if (player.tokens[i] >= 0) {
          removedTokensCount++;
        }
        player.tokens[i] = -1;
      }
    }
    player.finished = player.tokens.filter(pos => pos === finishPos).length;
    player.status = 'forfeited';

    if (wasCurrentPlayer) {
      this.dice = null;
      this.consecutiveSixes = 0;
    }

    const remainingEligible = this.activeEligiblePlayers();
    if (remainingEligible.length <= 1) {
      const hasNonForfeited = this.players.some(p => p.status !== 'forfeited');
      this.finalizeGameOver();
      return {
        ok: true,
        player,
        wasCurrentPlayer,
        matchEnded: true,
        completionReason: hasNonForfeited ? 'forfeit' : 'abandoned',
        removedTokensCount,
        legalMovesAfter: []
      };
    }

    if (wasCurrentPlayer) {
      this.nextTurn();
      return {
        ok: true,
        player,
        wasCurrentPlayer: true,
        matchEnded: (this.phase as EnginePhase) === 'GAME_OVER',
        removedTokensCount,
        legalMovesAfter: []
      };
    }

    let legalMovesAfter: number[] = [];
    if (this.phase === 'SELECTING_TOKEN' && isValidDiceValue(this.dice)) {
      legalMovesAfter = this.legalMoves(this.dice, this.currentPlayer);
      if (legalMovesAfter.length === 0) {
        this.nextTurn();
      }
    }

    return {
      ok: true,
      player,
      wasCurrentPlayer: false,
      matchEnded: (this.phase as EnginePhase) === 'GAME_OVER',
      removedTokensCount,
      legalMovesAfter
    };
  }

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
  start(players: Player[], explicitBoardId?: BoardType): void {
    if (!Array.isArray(players) || !isSupportedPlayerCount(players.length)) {
      throw new RangeError('Ludo requires between 2 and 8 players');
    }

    const resolvedBoardId = explicitBoardId ?? boardTypeForPlayerCount(players.length);
    if (resolvedBoardId !== boardTypeForPlayerCount(players.length)) {
      throw new RangeError('Player count does not match the board');
    }
    const allowedBoardColors = new Set<PlayerColor>(colorsForBoardType(resolvedBoardId));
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
      if (!COLOR_SET.has(player.color) || !allowedBoardColors.has(player.color)) {
        throw new RangeError(`Invalid player color for ${resolvedBoardId}: ${String(player.color)}`);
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
        captured: 0,
        status: 'active'
      });
    }

    this.boardId = resolvedBoardId;
    this.boardVersion = getBoardDefinition(resolvedBoardId).version;
    if (resolvedBoardId !== 'classic-square') this.ruleset = TRADITIONAL_RULESET;
    this.players = validatedPlayers;
    this.accounting = validatedPlayers.map(emptySeatMetrics);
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
    if (!COLOR_SET.has(color) || !isValidTokenPosition(position, this.route.finish)) return null;
    return this.route.coordinates[color][position] ?? null;
  }

  getStepPositions(fromPosition: number, dice: number): number[] {
    if (!isValidDiceValue(dice) || !isValidTokenPosition(fromPosition, this.route.finish) || fromPosition === this.route.finish) {
      return [];
    }
    if (fromPosition < 0) {
      return dice === 6 ? [0] : [];
    }
    if (fromPosition + dice > this.route.finish) return [];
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

  getReverseTrack(color: PlayerColor, position: number): [number, number][] {
    if (!isValidTokenPosition(position, this.route.homeStart - 1) || position < 0) return [];
    return this.route.coordinates[color].slice(0, position + 1).reverse();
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
    if (next >= this.route.homeStart) return [];
    const coord = this.getCoordinate(player.color, next);
    if (!coord) return [];
    const [row, col] = coord;
    if (this.route.safeCoordSet.has(`${row},${col}`) || this.route.protectedCells[player.color]?.[next]) return [];
    const captured: {
      playerId: number;
      tokenIndex: number;
      color: PlayerColor;
      position: number;
      coordinate: [number, number];
    }[] = [];
    for (const opponent of this.players) {
      if (opponent.id === player.id || opponent.status === 'forfeited') continue;
      for (let i = 0; i < opponent.tokens.length; i++) {
        const oppPos = opponent.tokens[i];
        if (!isValidTokenPosition(oppPos, this.route.finish) || oppPos < 0 || oppPos >= this.route.homeStart) continue;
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
    if (!this.isPlayerActiveEligible(player)) {
      return [];
    }
    const legal: number[] = [];
    for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
      const position = player.tokens[tokenIndex];
      if (!isValidTokenPosition(position, this.route.finish) || position === this.route.finish) continue;
      if (position < 0) {
        if (dice === 6) legal.push(tokenIndex);
      } else if (position + dice <= this.route.finish) {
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
    if (!this.isPlayerActiveEligible(player)) {
      this.nextTurn();
      return 'NO_LEGAL_MOVES';
    }

    const metrics = this.accounting[this.currentPlayerIndex];
    if (metrics) {
      metrics.rolls++;
      if (dice === 6) metrics.sixes++;
    }
    this.dice = dice;

    if (this.wouldExceedConsecutiveSixes(dice)) {
      this.phase = 'RESOLVING_TURN';
      this.resolveTurn(dice, 0, false, false);
      return 'CONSECUTIVE_SIXES_FORFEIT';
    }

    const moves = this.legalMoves(dice, player);
    if (moves.length === 0) {
      this.phase = 'RESOLVING_TURN';
      this.resolveTurn(dice, 0, false, false);
      return 'NO_LEGAL_MOVES';
    }

    this.phase = 'SELECTING_TOKEN';
    return 'SELECTING_TOKEN';
  }

  /**
   * Atomically validates and executes a token move using the authoritative stored dice value (P01.1 / REC-002).
   */
  move(tokenIndex: number, dice: number = this.dice as number, origin?: MoveOrigin): { captures: number; finished: boolean } {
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
    if (!this.isPlayerActiveEligible(player)) {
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

    const source = origin ?? player.type;
    if ((source === 'computer') !== (player.type === 'computer') ||
        (source === 'automatic' && this.automaticToken() !== tokenIndex)) {
      throw new Error('Invalid move origin');
    }

    const captured = this.previewCaptures(tokenIndex, dice, player);

    // All preconditions verified â€” apply mutations atomically
    player.tokens[tokenIndex] = next;
    player.finished = player.tokens.filter(pos => pos === this.route.finish).length;

    const captures = captured.length;
    for (const target of captured) {
      const opponent = this.players.find(p => p.id === target.playerId)!;
      opponent.tokens[target.tokenIndex] = -1;
    }
    player.captured += captures;
    const metrics = this.accounting[this.currentPlayerIndex];
    if (metrics) {
      metrics[source === 'human' ? 'manual' : source]++;
      if (old < 0) metrics.releases++;
      else metrics.distance += next - old;
      if (captures) metrics.captureMoves++;
      metrics.captures += captures;
      if (next === this.route.finish) metrics.finishes++;
      for (const target of captured) {
        const victim = this.accounting[this.players.findIndex(p => p.id === target.playerId)];
        if (victim) victim.captured++;
      }
    }

    this.historyBuffer.push({ playerId: player.id, dice, captures, timestamp: Date.now() });
    this.stats.totalMoves = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalMoves + 1);
    this.stats.totalCaptures = Math.min(Number.MAX_SAFE_INTEGER, this.stats.totalCaptures + captures);
    if (player.finished === 4 && !this.ranking.includes(player.id)) {
      player.status = 'finished';
      this.ranking.push(player.id);
    }
    this.phase = 'RESOLVING_TURN';
    return { captures, finished: next === this.route.finish };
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
  resolveTurn(dice: number, captures: number, reachedHome: boolean, moveCommitted = true): void {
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
    if (player && player.status !== 'forfeited') {
      player.finished = player.tokens.filter(pos => pos === this.route.finish).length;
      if (player.finished === 4 && !this.ranking.includes(player.id)) {
        player.status = 'finished';
        this.ranking.push(player.id);
      }
    }

    // Check match completion or finished/forfeited active player BEFORE any bonus-turn evaluation (REC-005)
    if (this.isMatchComplete() || !this.isPlayerActiveEligible(player)) {
      this.consecutiveSixes = 0;
      this.nextTurn();
      return;
    }

    // An invalid/unusable roll (including an unplayable 6) never grants a bonus roll or extends a streak
    if (!moveCommitted) {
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

    const extra = earnsBonusRoll(this.ruleset, dice, captures, reachedHome, this.extraTurnOnCapture);
    if (extra) {
      const metrics = this.accounting[this.currentPlayerIndex];
      if (metrics) {
        if (captures > 0 && (this.extraTurnOnCapture || this.ruleset === TRADITIONAL_RULESET)) metrics.captureBonuses++;
        else if (reachedHome && this.ruleset === TRADITIONAL_RULESET) metrics.homeBonuses++;
        else metrics.sixBonuses++;
      }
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
      if (p.status === 'forfeited') continue;
      p.finished = p.tokens.filter(pos => pos === this.route.finish).length;
      if (p.finished === 4 && !dedupedRanking.includes(p.id)) {
        p.status = 'finished';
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
      if (this.isPlayerActiveEligible(candidate)) {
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
      this.resolveTurn(dice, 0, false, false);
    }
  }

  private isMatchComplete(): boolean {
    if (this.players.length < 2) return false;
    const activeEligible = this.players.filter(p => this.isPlayerActiveEligible(p));
    return activeEligible.length <= 1;
  }

  private finalizeGameOver(): void {
    // Non-forfeited surviving participants precede forfeited participants
    for (const p of this.players) {
      if (p.status !== 'forfeited' && !this.ranking.includes(p.id)) {
        this.ranking.push(p.id);
      }
    }
    for (const p of this.players) {
      if (p.status === 'forfeited' && !this.ranking.includes(p.id)) {
        this.ranking.push(p.id);
      }
    }
    this.consecutiveSixes = 0;
    this.dice = null;
    this.phase = 'GAME_OVER';
  }
}
