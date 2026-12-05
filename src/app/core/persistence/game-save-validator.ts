import { SEAT_METRICS, SeatMetrics } from '../models/session.models';
import { boardRoute, isRulesetVersion, RulesetVersion } from '../engine/board-routes';
import { isBoardVersion } from '../engine/board-definitions';
import { GameEngine, isValidDiceValue, isValidTokenPosition } from '../engine/game-engine';
import { MAX_TURN_HISTORY } from '../engine/ring-buffer';
import {
  BoardType,
  boardTypeForPlayerCount,
  colorsForBoardType,
  isBoardType,
  isSupportedPlayerCount,
  Difficulty,
  GameMode,
  Player,
  PlayerColor,
  TurnHistoryEntry
} from '../models/game.models';
import { PersistedGameV1, PersistedGameV2 } from '../models/persistence.models';
import {
  AdvantagePreset,
  AggregateMatchStats,
  MatchConfiguration,
  PendingRollCheckpoint,
  PlayerDescriptor,
  StableEnginePhase
} from '../models/session.models';
import { isValidCustomSixPercent } from '../services/dice.service';
import { hasDangerousPrototypeKeys } from './bounded-json';

export { hasDangerousPrototypeKeys } from './bounded-json';

export type SaveValidationResult<T> =
  | { valid: true; state: T }
  | { valid: false; reason: string };

const PERSISTED_PHASES = new Set<string>(['WAITING_FOR_ROLL', 'SELECTING_TOKEN', 'GAME_OVER']);
const MAX_LEGACY_MIGRATION_HISTORY_SCAN = 100_000;
const SESSION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

interface CoreEngineValidationContext {
  players: Player[];
  playerIds: Set<number>;
  currentPlayerIndex: number;
  phase: StableEnginePhase;
  dice: number | null;
  consecutiveSixes: number;
  ranking: number[];
}

function validatePlayersAndCrossFieldInvariants(
  rawPlayers: unknown,
  rawCurrentPlayerIndex: unknown,
  rawPhase: unknown,
  rawRanking: unknown,
  rawDice: unknown,
  rawConsecutiveSixes: unknown,
  ruleset?: RulesetVersion,
  boardId: BoardType = 'classic-square',
  boardVersion?: number
): SaveValidationResult<CoreEngineValidationContext> {
  if (!Array.isArray(rawPlayers) || !isSupportedPlayerCount(rawPlayers.length) ||
      boardTypeForPlayerCount(rawPlayers.length) !== boardId) {
    return { valid: false, reason: 'INVALID_PLAYER_COUNT' };
  }

  const { finish } = boardRoute(ruleset, boardId, boardVersion);
  const colors = colorsForBoardType(boardId);
  const playerIds = new Set<number>();
  const playerColors = new Set<PlayerColor>();
  const playersById = new Map<number, Player>();
  const sanitizedPlayers: Player[] = [];

  for (const player of rawPlayers) {
    if (!player || typeof player !== 'object' || Array.isArray(player)) {
      return { valid: false, reason: 'INVALID_PLAYER_OBJECT' };
    }
    const p = player as Partial<Player>;
    if (typeof p.id !== 'number' || !Number.isSafeInteger(p.id) || p.id <= 0) {
      return { valid: false, reason: 'INVALID_PLAYER_ID' };
    }
    if (playerIds.has(p.id)) {
      return { valid: false, reason: 'DUPLICATE_PLAYER_ID' };
    }
    if (typeof p.name !== 'string' || p.name.trim().length < 1 || p.name.trim().length > 40) {
      return { valid: false, reason: 'INVALID_PLAYER_NAME' };
    }
    if (p.type !== 'human' && p.type !== 'computer') {
      return { valid: false, reason: 'INVALID_PLAYER_TYPE' };
    }
    if (!colors.includes(p.color as PlayerColor)) {
      return { valid: false, reason: 'INVALID_PLAYER_COLOR' };
    }
    if (playerColors.has(p.color as PlayerColor)) {
      return { valid: false, reason: 'DUPLICATE_PLAYER_COLOR' };
    }
    if (
      !Array.isArray(p.tokens) ||
      p.tokens.length !== 4 ||
      p.tokens.some(position => !isValidTokenPosition(position, finish))
    ) {
      return { valid: false, reason: 'INVALID_PLAYER_TOKENS' };
    }
    if (typeof p.finished !== 'number' || !Number.isInteger(p.finished) || p.finished < 0 || p.finished > 4) {
      return { valid: false, reason: 'INVALID_FINISHED_COUNTER' };
    }
    const tokensAtFinish = p.tokens.filter(pos => pos === finish).length;
    if (p.finished !== tokensAtFinish) {
      return { valid: false, reason: 'FINISHED_COUNT_MISMATCH' };
    }
    if (
      p.captured !== undefined &&
      (typeof p.captured !== 'number' || !Number.isSafeInteger(p.captured) || p.captured < 0)
    ) {
      return { valid: false, reason: 'INVALID_CAPTURED_COUNTER' };
    }
    if (
      p.status !== undefined &&
      p.status !== 'active' &&
      p.status !== 'finished' &&
      p.status !== 'forfeited'
    ) {
      return { valid: false, reason: 'INVALID_PLAYER_STATUS' };
    }
    if (p.status === 'forfeited') {
      if (p.finished >= 4) {
        return { valid: false, reason: 'FORFEITED_PLAYER_ALREADY_FINISHED' };
      }
      if (p.tokens.some(pos => pos >= 0 && pos < finish)) {
        return { valid: false, reason: 'FORFEITED_PLAYER_HAS_ACTIVE_TOKENS' };
      }
    }
    if (p.status === 'finished' && p.finished !== 4) {
      return { valid: false, reason: 'INVALID_PLAYER_STATUS' };
    }

    const cleanPlayer: Player = {
      id: p.id,
      name: p.name.trim(),
      color: p.color as PlayerColor,
      type: p.type,
      tokens: [p.tokens[0], p.tokens[1], p.tokens[2], p.tokens[3]],
      finished: p.finished,
      captured: p.captured ?? 0,
      ...(p.status !== undefined ? { status: p.status } : {})
    };

    playerIds.add(cleanPlayer.id);
    playerColors.add(cleanPlayer.color);
    playersById.set(cleanPlayer.id, cleanPlayer);
    sanitizedPlayers.push(cleanPlayer);
  }

  if (
    typeof rawCurrentPlayerIndex !== 'number' ||
    !Number.isInteger(rawCurrentPlayerIndex) ||
    rawCurrentPlayerIndex < 0 ||
    rawCurrentPlayerIndex >= sanitizedPlayers.length
  ) {
    return { valid: false, reason: 'CURRENT_PLAYER_INDEX_OUT_OF_BOUNDS' };
  }

  if (typeof rawPhase !== 'string' || !PERSISTED_PHASES.has(rawPhase)) {
    return { valid: false, reason: 'INVALID_PHASE' };
  }
  const phase = rawPhase as StableEnginePhase;

  const rankingInput = rawRanking ?? [];
  if (!Array.isArray(rankingInput)) {
    return { valid: false, reason: 'INVALID_RANKING_TYPE' };
  }
  if (new Set(rankingInput).size !== rankingInput.length) {
    return { valid: false, reason: 'DUPLICATE_RANKING_IDS' };
  }
  if (rankingInput.some(id => typeof id !== 'number' || !playerIds.has(id))) {
    return { valid: false, reason: 'UNKNOWN_RANKING_ID' };
  }
  const ranking = (rankingInput as number[]).slice();

  const finishedPlayers = sanitizedPlayers.filter(p => p.finished === 4 && p.status !== 'forfeited');
  const forfeitedPlayers = sanitizedPlayers.filter(p => p.status === 'forfeited');
  const activeEligible = sanitizedPlayers.filter(p => p.status !== 'forfeited' && p.finished < 4);
  const playerCount = sanitizedPlayers.length;

  if (phase === 'GAME_OVER') {
    if (
      forfeitedPlayers.length === 0 &&
      boardId !== 'classic-square' &&
      (finishedPlayers.length !== playerCount - 1 || ranking.length !== playerCount)
    ) {
      return { valid: false, reason: 'INVALID_RADIAL_FINAL_STANDINGS' };
    }
    if (activeEligible.length > 1) {
      return { valid: false, reason: 'GAME_OVER_INSUFFICIENT_FINISHED_PLAYERS' };
    }
    if (
      (forfeitedPlayers.length > 0 && ranking.length !== playerCount) ||
      ranking.length < playerCount - 1 ||
      ranking.length > playerCount
    ) {
      return { valid: false, reason: 'GAME_OVER_INCOMPLETE_RANKING' };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: 'GAME_OVER_MISSING_FINISHED_PLAYER_IN_RANKING' };
      }
    }
    let seenUnfinishedNonForfeited = false;
    let seenForfeited = false;
    for (let i = 0; i < ranking.length; i++) {
      const rankedPlayer = playersById.get(ranking[i])!;
      if (rankedPlayer.status === 'forfeited') {
        seenForfeited = true;
      } else if (rankedPlayer.finished < 4) {
        if (seenForfeited) {
          return { valid: false, reason: 'GAME_OVER_FORFEITED_PLAYER_RANKED_AHEAD' };
        }
        seenUnfinishedNonForfeited = true;
      } else {
        if (seenUnfinishedNonForfeited || seenForfeited) {
          return { valid: false, reason: 'GAME_OVER_UNFINISHED_PLAYER_RANKED_AHEAD_OF_FINISHED' };
        }
      }
    }
  } else {
    if (activeEligible.length <= 1 || ranking.length >= playerCount - 1) {
      return { valid: false, reason: 'ACTIVE_PHASE_MATCH_ALREADY_COMPLETE' };
    }
    for (const fp of finishedPlayers) {
      if (!ranking.includes(fp.id)) {
        return { valid: false, reason: 'UNRANKED_FINISHED_PLAYER' };
      }
    }
    for (const id of ranking) {
      const rankedPlayer = playersById.get(id)!;
      if (rankedPlayer.finished !== 4 || rankedPlayer.status === 'forfeited') {
        return { valid: false, reason: 'RANKED_UNFINISHED_PLAYER_IN_ACTIVE_MATCH' };
      }
    }
    const activePlayer = sanitizedPlayers[rawCurrentPlayerIndex];
    if (activePlayer.status === 'forfeited' || activePlayer.finished >= 4 || ranking.includes(activePlayer.id)) {
      return { valid: false, reason: 'INELIGIBLE_ACTIVE_PLAYER' };
    }
  }

  if (rawDice !== null && rawDice !== undefined && !isValidDiceValue(rawDice)) {
    return { valid: false, reason: 'INVALID_DICE_VALUE' };
  }
  if (phase === 'SELECTING_TOKEN') {
    if (!isValidDiceValue(rawDice)) {
      return { valid: false, reason: 'SELECTING_TOKEN_MISSING_DICE' };
    }
    const resolvedBoard = boardId ?? boardTypeForPlayerCount(playerCount);
    const probeEngine = new GameEngine(3, true, ruleset, resolvedBoard, boardVersion);
    probeEngine.players = sanitizedPlayers.map(p => ({ ...p, tokens: [...p.tokens] }));
    probeEngine.currentPlayerIndex = rawCurrentPlayerIndex;
    probeEngine.ranking = [...ranking];
    const moves = probeEngine.legalMoves(rawDice, probeEngine.currentPlayer);
    if (moves.length === 0) {
      return { valid: false, reason: 'SELECTING_TOKEN_NO_LEGAL_MOVES' };
    }
  }

  // Reconciled Phase 02 safe-integer policy (P02.0 & P02.7 §5): permits any non-negative safe integer
  // so legitimate long streaks under No-Limit mode (maxConsecutiveSixes === 0) never fail restoration.
  const consecutiveSixes = rawConsecutiveSixes ?? 0;
  if (
    typeof consecutiveSixes !== 'number' ||
    !Number.isSafeInteger(consecutiveSixes) ||
    consecutiveSixes < 0
  ) {
    return { valid: false, reason: 'INVALID_CONSECUTIVE_SIXES' };
  }

  return {
    valid: true,
    state: {
      players: sanitizedPlayers,
      playerIds,
      currentPlayerIndex: rawCurrentPlayerIndex,
      phase,
      dice: phase === 'SELECTING_TOKEN' ? (rawDice as number) : null,
      consecutiveSixes,
      ranking
    }
  };
}

function validateHistoryEntries(
  rawHistory: unknown,
  playerIds: Set<number>,
  maxEntries: number
): SaveValidationResult<TurnHistoryEntry[]> {
  if (rawHistory === undefined) {
    return { valid: true, state: [] };
  }
  if (!Array.isArray(rawHistory)) {
    return { valid: false, reason: 'INVALID_HISTORY_ENTRIES' };
  }
  if (rawHistory.length > maxEntries) {
    return { valid: false, reason: 'HISTORY_EXCEEDS_CAPACITY' };
  }
  const cleanHistory: TurnHistoryEntry[] = [];
  for (const entry of rawHistory) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      typeof (entry as TurnHistoryEntry).playerId !== 'number' ||
      !Number.isSafeInteger((entry as TurnHistoryEntry).playerId) ||
      !playerIds.has((entry as TurnHistoryEntry).playerId) ||
      !isValidDiceValue((entry as TurnHistoryEntry).dice) ||
      typeof (entry as TurnHistoryEntry).captures !== 'number' ||
      !Number.isSafeInteger((entry as TurnHistoryEntry).captures) ||
      (entry as TurnHistoryEntry).captures < 0 ||
      typeof (entry as TurnHistoryEntry).timestamp !== 'number' ||
      !Number.isFinite((entry as TurnHistoryEntry).timestamp)
    ) {
      return { valid: false, reason: 'INVALID_HISTORY_ENTRIES' };
    }
    const e = entry as TurnHistoryEntry;
    cleanHistory.push({
      playerId: e.playerId,
      dice: e.dice,
      captures: e.captures,
      timestamp: e.timestamp
    });
  }
  return { valid: true, state: cleanHistory };
}

function validateDiceDisplayMap(
  rawDisplay: unknown,
  playerIds: Set<number>
): SaveValidationResult<[number, number][]> {
  if (rawDisplay === undefined) {
    return { valid: true, state: [] };
  }
  if (!Array.isArray(rawDisplay) || rawDisplay.length > 16) {
    return { valid: false, reason: 'INVALID_DICE_DISPLAY_MAP' };
  }
  const deduped = new Map<number, number>();
  for (const pair of rawDisplay) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      typeof pair[0] !== 'number' ||
      !playerIds.has(pair[0]) ||
      !isValidDiceValue(pair[1])
    ) {
      return { valid: false, reason: 'INVALID_DICE_DISPLAY_MAP' };
    }
    deduped.set(pair[0], pair[1]);
  }
  return { valid: true, state: [...deduped.entries()] };
}

/**
 * Validates legacy Version 1 persisted snapshots (used both for backward compatibility and V1->V2 migration).
 */
export function validatePersistedGameV1(
  value: unknown,
  options?: { allowOversizedHistoryForMigration?: boolean }
): SaveValidationResult<PersistedGameV1> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { valid: false, reason: 'SNAPSHOT_NOT_OBJECT' };
  }
  if (hasDangerousPrototypeKeys(value)) {
    return { valid: false, reason: 'DANGEROUS_OBJECT_KEYS' };
  }

  const state = value as Partial<PersistedGameV1>;
  if (state.version !== 1) {
    return { valid: false, reason: 'UNSUPPORTED_SCHEMA_VERSION' };
  }

  const core = validatePlayersAndCrossFieldInvariants(
    state.players,
    state.currentPlayerIndex,
    state.phase,
    state.ranking,
    state.dice,
    state.consecutiveSixes
  );
  if (!core.valid) {
    return core;
  }

  const maxHistoryAllowed = options?.allowOversizedHistoryForMigration
    ? MAX_LEGACY_MIGRATION_HISTORY_SCAN
    : MAX_LEGACY_MIGRATION_HISTORY_SCAN;
  const hist = validateHistoryEntries(state.history, core.state.playerIds, maxHistoryAllowed);
  if (!hist.valid) {
    return hist;
  }

  const display = validateDiceDisplayMap(state.diceDisplayByPlayer, core.state.playerIds);
  if (!display.valid) {
    return display;
  }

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
  if (state.customBlueSix !== undefined && !isValidCustomSixPercent(state.customBlueSix)) {
    return { valid: false, reason: 'INVALID_CUSTOM_BLUE_SIX' };
  }
  if (state.customRedSix !== undefined && !isValidCustomSixPercent(state.customRedSix)) {
    return { valid: false, reason: 'INVALID_CUSTOM_RED_SIX' };
  }

  const validatedV1: PersistedGameV1 = {
    version: 1,
    players: core.state.players,
    currentPlayerIndex: core.state.currentPlayerIndex,
    history: hist.state,
    ranking: core.state.ranking,
    phase: core.state.phase,
    dice: core.state.dice,
    consecutiveSixes: core.state.consecutiveSixes,
    maxConsecutiveSixes: state.maxConsecutiveSixes,
    gameMode: state.gameMode as GameMode | undefined,
    advantagePreset: state.advantagePreset as AdvantagePreset | undefined,
    difficulty: state.difficulty as Difficulty | undefined,
    customBlueSix: state.customBlueSix,
    customRedSix: state.customRedSix,
    diceDisplayByPlayer: display.state
  };

  return { valid: true, state: validatedV1 };
}

/**
 * Validates Version 2 persisted snapshots (`PersistedGameV2`) with explicit safe object construction (P02.7 §5 & Section 8).
 */
export function validatePersistedGameV2(value: unknown): SaveValidationResult<PersistedGameV2> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { valid: false, reason: 'SNAPSHOT_NOT_OBJECT' };
  }
  if (hasDangerousPrototypeKeys(value)) {
    return { valid: false, reason: 'DANGEROUS_OBJECT_KEYS' };
  }

  const raw = value as Partial<PersistedGameV2>;
  if (raw.version !== 2) {
    return { valid: false, reason: 'UNSUPPORTED_SCHEMA_VERSION' };
  }

  if (typeof raw.sessionId !== 'string' || !SESSION_ID_PATTERN.test(raw.sessionId)) {
    return { valid: false, reason: 'INVALID_SESSION_ID' };
  }

  if (typeof raw.revision !== 'number' || !Number.isSafeInteger(raw.revision) || raw.revision < 1) {
    return { valid: false, reason: 'INVALID_REVISION' };
  }

  if (
    raw.lastWriterTabId !== undefined &&
    (typeof raw.lastWriterTabId !== 'string' || !SESSION_ID_PATTERN.test(raw.lastWriterTabId))
  ) {
    return { valid: false, reason: 'INVALID_WRITER_TAB_ID' };
  }

  if (!raw.metadata || typeof raw.metadata !== 'object' || Array.isArray(raw.metadata)) {
    return { valid: false, reason: 'INVALID_METADATA' };
  }
  const { createdAt, updatedAt, completedAt } = raw.metadata;
  if (
    typeof createdAt !== 'number' ||
    !Number.isSafeInteger(createdAt) ||
    createdAt < 0 ||
    typeof updatedAt !== 'number' ||
    !Number.isSafeInteger(updatedAt) ||
    updatedAt < createdAt
  ) {
    return { valid: false, reason: 'INVALID_METADATA_TIMESTAMPS' };
  }
  if (
    completedAt !== undefined &&
    (typeof completedAt !== 'number' || !Number.isSafeInteger(completedAt) || completedAt < createdAt)
  ) {
    return { valid: false, reason: 'INVALID_COMPLETED_TIMESTAMP' };
  }

  if (!raw.engine || typeof raw.engine !== 'object' || Array.isArray(raw.engine)) {
    return { valid: false, reason: 'INVALID_ENGINE_CONTAINER' };
  }

  const ruleset = raw.configuration?.ruleset;
  if (ruleset !== undefined && !isRulesetVersion(ruleset)) {
    return { valid: false, reason: 'INVALID_RULESET' };
  }
  const boardId = raw.configuration?.boardId;
  const boardVersion = raw.configuration?.boardVersion;
  if ((boardId !== undefined && !isBoardType(boardId)) ||
      (boardVersion !== undefined && boardId === undefined) ||
      (boardId !== undefined && !isBoardVersion(boardId, boardVersion)) ||
      (boardId !== undefined && boardId !== 'classic-square' &&
        (ruleset !== 'traditional-v2' || raw.configuration?.gameMode !== 'classic'))) {
    return { valid: false, reason: 'INVALID_BOARD_CONFIGURATION' };
  }

  const core = validatePlayersAndCrossFieldInvariants(
    raw.engine.players,
    raw.engine.currentPlayerIndex,
    raw.engine.phase,
    raw.engine.ranking,
    raw.engine.dice,
    raw.engine.consecutiveSixes,
    ruleset,
    boardId,
    boardVersion
  );
  if (!core.valid) {
    return core;
  }

  // Enforce strict bounded history capacity (MAX_TURN_HISTORY = 250) on V2 snapshots
  const hist = validateHistoryEntries(raw.engine.history, core.state.playerIds, MAX_TURN_HISTORY);
  if (!hist.valid) {
    return hist;
  }

  // Validate optional pendingRoll checkpoint (permitted strictly in WAITING_FOR_ROLL for the active player)
  let cleanPendingRoll: PendingRollCheckpoint | null = null;
  if (raw.engine.pendingRoll !== undefined && raw.engine.pendingRoll !== null) {
    const pr = raw.engine.pendingRoll as Partial<PendingRollCheckpoint>;
    const activePlayer = core.state.players[core.state.currentPlayerIndex];
    if (
      core.state.phase !== 'WAITING_FOR_ROLL' ||
      !pr ||
      typeof pr !== 'object' ||
      Array.isArray(pr) ||
      pr.playerId !== activePlayer.id ||
      !isValidDiceValue(pr.dice)
    ) {
      return { valid: false, reason: 'INVALID_PENDING_ROLL_CHECKPOINT' };
    }
    cleanPendingRoll = { playerId: pr.playerId, dice: pr.dice };
  }

  // Validate optional aggregate stats
  let cleanStats: AggregateMatchStats | undefined;
  if (raw.engine.stats !== undefined) {
    const st = raw.engine.stats as Partial<AggregateMatchStats>;
    if (
      !st ||
      typeof st !== 'object' ||
      Array.isArray(st) ||
      typeof st.totalRolls !== 'number' ||
      !Number.isSafeInteger(st.totalRolls) ||
      st.totalRolls < 0 ||
      typeof st.totalMoves !== 'number' ||
      !Number.isSafeInteger(st.totalMoves) ||
      st.totalMoves < 0 ||
      typeof st.totalCaptures !== 'number' ||
      !Number.isSafeInteger(st.totalCaptures) ||
      st.totalCaptures < 0 ||
      typeof st.totalSixes !== 'number' ||
      !Number.isSafeInteger(st.totalSixes) ||
      st.totalSixes < 0
    ) {
      return { valid: false, reason: 'INVALID_AGGREGATE_STATS' };
    }
    cleanStats = {
      totalRolls: st.totalRolls,
      totalMoves: st.totalMoves,
      totalCaptures: st.totalCaptures,
      totalSixes: st.totalSixes
    };
  }

  // Validate MatchConfiguration and exact correspondence with engine.players descriptors
  if (!raw.configuration || typeof raw.configuration !== 'object' || Array.isArray(raw.configuration)) {
    return { valid: false, reason: 'INVALID_CONFIGURATION' };
  }
  const cfg = raw.configuration as Partial<MatchConfiguration>;
  if (!Array.isArray(cfg.players) || cfg.players.length !== core.state.players.length) {
    return { valid: false, reason: 'CONFIGURATION_PLAYERS_MISMATCH' };
  }

  const cleanDescriptors: PlayerDescriptor[] = [];
  for (let i = 0; i < cfg.players.length; i++) {
    const desc = cfg.players[i] as Partial<PlayerDescriptor>;
    const engPlayer = core.state.players[i];
    if (
      !desc ||
      typeof desc !== 'object' ||
      desc.id !== engPlayer.id ||
      typeof desc.name !== 'string' ||
      desc.name.trim() !== engPlayer.name ||
      desc.color !== engPlayer.color ||
      desc.type !== engPlayer.type
    ) {
      return { valid: false, reason: 'CONFIGURATION_PLAYERS_MISMATCH' };
    }
    if (desc.difficulty !== undefined && (desc.type !== 'computer' ||
        !['easy', 'medium', 'hard'].includes(desc.difficulty))) {
      return { valid: false, reason: 'INVALID_SEAT_DIFFICULTY' };
    }
    cleanDescriptors.push({
      id: engPlayer.id,
      name: engPlayer.name,
      color: engPlayer.color,
      type: engPlayer.type,
      ...(desc.difficulty !== undefined ? { difficulty: desc.difficulty } : {})
    });
  }

  if (cfg.gameMode !== 'classic' && cfg.gameMode !== 'advantage') {
    return { valid: false, reason: 'INVALID_GAME_MODE' };
  }
  if (cfg.advantagePreset !== 'mild' && cfg.advantagePreset !== 'strong' && cfg.advantagePreset !== 'custom') {
    return { valid: false, reason: 'INVALID_ADVANTAGE_PRESET' };
  }
  if (cfg.difficulty !== 'easy' && cfg.difficulty !== 'medium' && cfg.difficulty !== 'hard') {
    return { valid: false, reason: 'INVALID_DIFFICULTY' };
  }
  if (
    typeof cfg.maxConsecutiveSixes !== 'number' ||
    !Number.isInteger(cfg.maxConsecutiveSixes) ||
    cfg.maxConsecutiveSixes < 0 ||
    cfg.maxConsecutiveSixes > 6
  ) {
    return { valid: false, reason: 'INVALID_MAX_CONSECUTIVE_SIXES' };
  }
  if (typeof cfg.extraTurnOnCapture !== 'boolean') {
    return { valid: false, reason: 'INVALID_EXTRA_TURN_ON_CAPTURE' };
  }

  const edition = cfg.careerEdition;
  if (edition !== undefined && edition !== 'personal' && edition !== 'commercial') {
    return { valid: false, reason: 'INVALID_CAREER_EDITION' };
  }
  if (edition === 'commercial' && cfg.gameMode !== 'classic') {
    return { valid: false, reason: 'COMMERCIAL_ADVANTAGE_NOT_ALLOWED' };
  }
  const careerHardAi = cfg.careerHardAi;
  if (careerHardAi !== undefined && (typeof careerHardAi !== 'boolean' ||
      careerHardAi && (cfg.difficulty !== 'hard' || cleanDescriptors.filter(p => p.type === 'human').length !== 1 ||
        cleanDescriptors.some(p => p.difficulty !== undefined && p.difficulty !== 'hard')))) {
    return { valid: false, reason: 'INVALID_CAREER_AI_ELIGIBILITY' };
  }
  const profileIds = cfg.profileIds;
  if (profileIds !== undefined && (!Array.isArray(profileIds) ||
      profileIds.length !== cleanDescriptors.length || profileIds.some((id, i) => id !== null &&
      (typeof id !== 'string' || !/^profile-[a-f0-9-]{36}$/.test(id) ||
        cleanDescriptors[i].type !== 'human' || profileIds.indexOf(id) !== i)))) {
    return { valid: false, reason: 'INVALID_PROFILE_BINDINGS' };
  }
  let accounting: SeatMetrics[] | undefined;
  if (raw.engine.accounting !== undefined) {
    const seats = raw.engine.accounting;
    if (!Array.isArray(seats) || seats.length !== cleanDescriptors.length || seats.some(seat =>
        !seat || typeof seat !== 'object' || SEAT_METRICS.some(key =>
          !Number.isSafeInteger(seat[key]) || seat[key] < 0 || seat[key] > 0xffffffff))) {
      return { valid: false, reason: 'INVALID_MATCH_ACCOUNTING' };
    }
    accounting = seats.map(seat => Object.fromEntries(SEAT_METRICS.map(key => [key, seat[key]])) as SeatMetrics);
  }

  let cleanCustomProbabilities: MatchConfiguration['customProbabilities'];
  if (cfg.customProbabilities !== undefined) {
    const cp = cfg.customProbabilities as {
      blueGreenSixPercent?: unknown;
      redYellowSixPercent?: unknown;
    };
    if (
      !cp ||
      typeof cp !== 'object' ||
      Array.isArray(cp) ||
      !isValidCustomSixPercent(cp.blueGreenSixPercent) ||
      !isValidCustomSixPercent(cp.redYellowSixPercent)
    ) {
      return { valid: false, reason: 'INVALID_CUSTOM_PROBABILITIES' };
    }
    cleanCustomProbabilities = {
      blueGreenSixPercent: cp.blueGreenSixPercent,
      redYellowSixPercent: cp.redYellowSixPercent
    };
  } else if (cfg.gameMode === 'advantage' && cfg.advantagePreset === 'custom') {
    return { valid: false, reason: 'MISSING_CUSTOM_PROBABILITIES' };
  }

  if (!raw.presentation || typeof raw.presentation !== 'object' || Array.isArray(raw.presentation)) {
    return { valid: false, reason: 'INVALID_PRESENTATION' };
  }
  const display = validateDiceDisplayMap(raw.presentation.diceDisplayByPlayer, core.state.playerIds);
  if (!display.valid) {
    return display;
  }

  const cleanSnapshot: PersistedGameV2 = {
    version: 2,
    sessionId: raw.sessionId,
    revision: raw.revision,
    ...(raw.lastWriterTabId ? { lastWriterTabId: raw.lastWriterTabId } : {}),
    metadata: {
      createdAt,
      updatedAt,
      ...(completedAt !== undefined ? { completedAt } : {})
    },
    configuration: {
      players: cleanDescriptors,
      ...(boardId !== undefined ? { boardId, boardVersion } : {}),
      ...(edition ? { careerEdition: edition } : {}),
      ...(careerHardAi !== undefined ? { careerHardAi } : {}),
      ...(profileIds ? { profileIds: [...profileIds] } : {}),
      gameMode: cfg.gameMode,
      advantagePreset: cfg.advantagePreset,
      difficulty: cfg.difficulty,
      maxConsecutiveSixes: cfg.maxConsecutiveSixes,
      extraTurnOnCapture: cfg.extraTurnOnCapture,
      ...(ruleset !== undefined ? { ruleset } : {}),
      ...(cleanCustomProbabilities ? { customProbabilities: cleanCustomProbabilities } : {})
    },
    engine: {
      players: core.state.players,
      currentPlayerIndex: core.state.currentPlayerIndex,
      phase: core.state.phase,
      dice: core.state.dice,
      consecutiveSixes: core.state.consecutiveSixes,
      ranking: core.state.ranking,
      history: hist.state,
      ...(cleanPendingRoll ? { pendingRoll: cleanPendingRoll } : {}),
      ...(cleanStats ? { stats: cleanStats } : {}),
      ...(accounting ? { accounting } : {})
    },
    presentation: {
      diceDisplayByPlayer: display.state
    }
  };

  return { valid: true, state: cleanSnapshot };
}
