import {
  Difficulty,
  GameMode,
  Player,
  PlayerColor,
  TurnHistoryEntry,
  VALID_PLAYER_COLORS
} from '../models/game.models';
import { isValidCustomSixPercent } from '../services/dice.service';
import { GameEngine, isValidDiceValue, isValidTokenPosition } from './game-engine';

export type PersistedPhase = 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN' | 'GAME_OVER';

export interface PersistedGame {
  version: 1;
  players: Player[];
  currentPlayerIndex: number;
  history?: TurnHistoryEntry[];
  ranking?: number[];
  phase: PersistedPhase;
  dice?: number | null;
  consecutiveSixes?: number;
  maxConsecutiveSixes?: number;
  gameMode?: GameMode;
  advantagePreset?: 'mild' | 'strong' | 'custom';
  difficulty?: Difficulty;
  customBlueSix?: number;
  customRedSix?: number;
  diceDisplayByPlayer?: [number, number][];
}

export type SaveValidationResult =
  | { valid: true; state: PersistedGame }
  | { valid: false; reason: string };

const COLOR_SET = new Set<PlayerColor>(VALID_PLAYER_COLORS);
const PERSISTED_PHASES = new Set<string>(['WAITING_FOR_ROLL', 'SELECTING_TOKEN', 'GAME_OVER']);

/**
 * Staged, side-effect-free validator for persisted Ludo Arena snapshots (P01.6 / REC-007 / REC-016 / REC-024b):
 * 1. Schema & structural validation
 * 2. Cross-field engine state invariants (finished counts, rankings, active player eligibility, legal moves)
 * 3. Gameplay & custom probability configuration validation
 */
export function validatePersistedGame(value: unknown): SaveValidationResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { valid: false, reason: 'SNAPSHOT_NOT_OBJECT' };
  }

  const state = value as Partial<PersistedGame>;
  if (state.version !== 1) {
    return { valid: false, reason: 'UNSUPPORTED_SCHEMA_VERSION' };
  }

  if (!Array.isArray(state.players) || state.players.length < 2 || state.players.length > 4) {
    return { valid: false, reason: 'INVALID_PLAYER_COUNT' };
  }

  const playerIds = new Set<number>();
  const playerColors = new Set<PlayerColor>();
  const playersById = new Map<number, Player>();

  for (const player of state.players) {
    if (!player || typeof player !== 'object') {
      return { valid: false, reason: 'INVALID_PLAYER_OBJECT' };
    }
    if (typeof player.id !== 'number' || !Number.isInteger(player.id) || player.id <= 0) {
      return { valid: false, reason: 'INVALID_PLAYER_ID' };
    }
    if (playerIds.has(player.id)) {
      return { valid: false, reason: 'DUPLICATE_PLAYER_ID' };
    }
    if (typeof player.name !== 'string' || player.name.trim().length < 1 || player.name.trim().length > 40) {
      return { valid: false, reason: 'INVALID_PLAYER_NAME' };
    }
    if (player.type !== 'human' && player.type !== 'computer') {
      return { valid: false, reason: 'INVALID_PLAYER_TYPE' };
    }
    if (!COLOR_SET.has(player.color)) {
      return { valid: false, reason: 'INVALID_PLAYER_COLOR' };
    }
    if (playerColors.has(player.color)) {
      return { valid: false, reason: 'DUPLICATE_PLAYER_COLOR' };
    }
    if (
      !Array.isArray(player.tokens) ||
      player.tokens.length !== 4 ||
      player.tokens.some(position => !isValidTokenPosition(position))
    ) {
      return { valid: false, reason: 'INVALID_PLAYER_TOKENS' };
    }
    if (typeof player.finished !== 'number' || !Number.isInteger(player.finished) || player.finished < 0 || player.finished > 4) {
      return { valid: false, reason: 'INVALID_FINISHED_COUNTER' };
    }
    const tokensAtFinish = player.tokens.filter(pos => pos === 57).length;
    if (player.finished !== tokensAtFinish) {
      return { valid: false, reason: 'FINISHED_COUNT_MISMATCH' };
    }
    if (player.captured !== undefined && (typeof player.captured !== 'number' || !Number.isInteger(player.captured) || player.captured < 0)) {
      return { valid: false, reason: 'INVALID_CAPTURED_COUNTER' };
    }

    playerIds.add(player.id);
    playerColors.add(player.color);
    playersById.set(player.id, player);
  }

  if (
    typeof state.currentPlayerIndex !== 'number' ||
    !Number.isInteger(state.currentPlayerIndex) ||
    state.currentPlayerIndex < 0 ||
    state.currentPlayerIndex >= state.players.length
  ) {
    return { valid: false, reason: 'CURRENT_PLAYER_INDEX_OUT_OF_BOUNDS' };
  }

  if (typeof state.phase !== 'string' || !PERSISTED_PHASES.has(state.phase)) {
    return { valid: false, reason: 'INVALID_PHASE' };
  }

  // Ranking cross-field invariants (REC-007c & terminal GAME_OVER rules)
  const ranking = state.ranking ?? [];
  if (!Array.isArray(ranking)) {
    return { valid: false, reason: 'INVALID_RANKING_TYPE' };
  }
  if (new Set(ranking).size !== ranking.length) {
    return { valid: false, reason: 'DUPLICATE_RANKING_IDS' };
  }
  if (ranking.some(id => typeof id !== 'number' || !playerIds.has(id))) {
    return { valid: false, reason: 'UNKNOWN_RANKING_ID' };
  }

  const finishedPlayers = state.players.filter(p => p.finished === 4);
  const playerCount = state.players.length;

  if (state.phase === 'GAME_OVER') {
    if (finishedPlayers.length < playerCount - 1) {
      return { valid: false, reason: 'GAME_OVER_INSUFFICIENT_FINISHED_PLAYERS' };
    }
    if (ranking.length < playerCount - 1 || ranking.length > playerCount) {
      return { valid: false, reason: 'GAME_OVER_INCOMPLETE_RANKING' };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: 'GAME_OVER_MISSING_FINISHED_PLAYER_IN_RANKING' };
      }
    }
    // Any unfinished player (at most one last-place player) may only appear in the final ranking slot
    for (let i = 0; i < ranking.length; i++) {
      const rankedPlayer = playersById.get(ranking[i])!;
      if (rankedPlayer.finished < 4 && i !== ranking.length - 1) {
        return { valid: false, reason: 'GAME_OVER_UNFINISHED_PLAYER_RANKED_AHEAD_OF_FINISHED' };
      }
    }
  } else {
    // Active non-terminal match invariants
    if (finishedPlayers.length >= playerCount - 1 || ranking.length >= playerCount - 1) {
      return { valid: false, reason: 'ACTIVE_PHASE_MATCH_ALREADY_COMPLETE' };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: 'UNRANKED_FINISHED_PLAYER' };
      }
    }
    for (const id of ranking) {
      const rankedPlayer = playersById.get(id)!;
      if (rankedPlayer.finished !== 4) {
        return { valid: false, reason: 'RANKED_UNFINISHED_PLAYER_IN_ACTIVE_MATCH' };
      }
    }
    const activePlayer = state.players[state.currentPlayerIndex];
    if (activePlayer.finished >= 4 || ranking.includes(activePlayer.id)) {
      return { valid: false, reason: 'INELIGIBLE_ACTIVE_PLAYER' };
    }
  }

  // Dice & SELECTING_TOKEN legal-move invariants (REC-007b)
  if (state.dice !== null && state.dice !== undefined && !isValidDiceValue(state.dice)) {
    return { valid: false, reason: 'INVALID_DICE_VALUE' };
  }
  if (state.phase === 'SELECTING_TOKEN') {
    if (!isValidDiceValue(state.dice)) {
      return { valid: false, reason: 'SELECTING_TOKEN_MISSING_DICE' };
    }
    const probeEngine = new GameEngine();
    probeEngine.players = state.players.map(p => ({ ...p, tokens: [...p.tokens], captured: p.captured ?? 0 }));
    probeEngine.currentPlayerIndex = state.currentPlayerIndex;
    probeEngine.ranking = [...ranking];
    const moves = probeEngine.legalMoves(state.dice, probeEngine.currentPlayer);
    if (moves.length === 0) {
      return { valid: false, reason: 'SELECTING_TOKEN_NO_LEGAL_MOVES' };
    }
  }

  // History & display-dice validation
  if (state.history !== undefined) {
    if (
      !Array.isArray(state.history) ||
      state.history.some(
        entry =>
          !entry ||
          typeof entry !== 'object' ||
          typeof entry.playerId !== 'number' ||
          !Number.isInteger(entry.playerId) ||
          !playerIds.has(entry.playerId) ||
          !isValidDiceValue(entry.dice) ||
          typeof entry.captures !== 'number' ||
          !Number.isInteger(entry.captures) ||
          entry.captures < 0 ||
          typeof entry.timestamp !== 'number' ||
          !Number.isFinite(entry.timestamp)
      )
    ) {
      return { valid: false, reason: 'INVALID_HISTORY_ENTRIES' };
    }
  }

  if (state.diceDisplayByPlayer !== undefined) {
    if (
      !Array.isArray(state.diceDisplayByPlayer) ||
      state.diceDisplayByPlayer.some(
        pair =>
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          typeof pair[0] !== 'number' ||
          !playerIds.has(pair[0]) ||
          !isValidDiceValue(pair[1])
      )
    ) {
      return { valid: false, reason: 'INVALID_DICE_DISPLAY_MAP' };
    }
  }

  // Gameplay & custom probability configuration invariants (REC-016 & REC-024b)
  if (state.gameMode !== undefined && state.gameMode !== 'classic' && state.gameMode !== 'advantage') {
    return { valid: false, reason: 'INVALID_GAME_MODE' };
  }
  if (
    state.advantagePreset !== undefined &&
    state.advantagePreset !== 'mild' &&
    state.advantagePreset !== 'strong' &&
    state.advantagePreset !== 'custom'
  ) {
    return { valid: false, reason: 'INVALID_ADVANTAGE_PRESET' };
  }
  if (
    state.difficulty !== undefined &&
    state.difficulty !== 'easy' &&
    state.difficulty !== 'medium' &&
    state.difficulty !== 'hard'
  ) {
    return { valid: false, reason: 'INVALID_DIFFICULTY' };
  }
  if (
    state.maxConsecutiveSixes !== undefined &&
    (typeof state.maxConsecutiveSixes !== 'number' ||
      !Number.isInteger(state.maxConsecutiveSixes) ||
      state.maxConsecutiveSixes < 0 ||
      state.maxConsecutiveSixes > 6)
  ) {
    return { valid: false, reason: 'INVALID_MAX_CONSECUTIVE_SIXES' };
  }
  if (
    state.consecutiveSixes !== undefined &&
    (typeof state.consecutiveSixes !== 'number' ||
      !Number.isInteger(state.consecutiveSixes) ||
      state.consecutiveSixes < 0 ||
      state.consecutiveSixes > 1000)
  ) {
    return { valid: false, reason: 'INVALID_CONSECUTIVE_SIXES' };
  }
  if (state.customBlueSix !== undefined && !isValidCustomSixPercent(state.customBlueSix)) {
    return { valid: false, reason: 'INVALID_CUSTOM_BLUE_SIX' };
  }
  if (state.customRedSix !== undefined && !isValidCustomSixPercent(state.customRedSix)) {
    return { valid: false, reason: 'INVALID_CUSTOM_RED_SIX' };
  }

  return { valid: true, state: state as PersistedGame };
}
