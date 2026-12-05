import { boardRoute } from '../../engine/board-routes';
import {
  GameEngine,
  isValidDiceValue,
  isValidTokenPosition
} from '../../engine/game-engine';
import {
  BoardType,
  EnginePhase,
  Player,
  PlayerColor,
  ValidDiceValue,
  boardTypeForPlayerCount,
  colorsForBoardType,
  isSupportedPlayerCount
} from '../../models/game.models';
import { AIPlayerSnapshot, AIStateSnapshot } from '../models/ai.models';

const VALID_PHASES = new Set<EnginePhase>([
  'WAITING_FOR_ROLL',
  'ROLLING',
  'SELECTING_TOKEN',
  'MOVING',
  'RESOLVING_TURN',
  'GAME_OVER'
]);

/**
 * Deterministic Mulberry32 PRNG returning floats in `[0, 1)`.
 * Completely isolated from `DiceProbabilityService` and `window.crypto` so AI simulations
 * never consume or perturb live gameplay random numbers (Constraint #11).
 */
export function createIsolatedSeededRng(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0x9e3779b9) >>> 0;
  if (state === 0) {
    state = 0x6d2b79f5;
  }
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derives a deterministic per-turn simulation seed from session metadata and board state
 * without reading live RNG state.
 */
export function deriveDeterministicTurnSeed(
  snapshot: AIStateSnapshot,
  turnId = 0,
  sessionId = 'local'
): number {
  let hash = 0x811c9dc5;
  const mix = (val: number): void => {
    hash ^= val & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
    hash ^= (val >>> 8) & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  };
  for (let i = 0; i < sessionId.length; i++) {
    mix(sessionId.charCodeAt(i));
  }
  mix(turnId);
  mix(snapshot.currentPlayerIndex);
  mix(snapshot.dice ?? 0);
  mix(snapshot.consecutiveSixes);
  for (const p of snapshot.players) {
    mix(p.id);
    for (let t = 0; t < 4; t++) {
      mix(p.tokens[t] + 2);
    }
  }
  return hash >>> 0 || 0x13579bdf;
}

/**
 * Creates a deeply frozen `AIStateSnapshot` from a live `GameEngine` or raw state object.
 * Mutating the returned snapshot throws in strict mode, and simulation transitions always
 * return brand-new snapshot instances without touching the source `GameEngine` (P03.2).
 */
export function createAIStateSnapshot(source: {
  players: readonly (Player | AIPlayerSnapshot)[];
  currentPlayerIndex: number;
  phase: EnginePhase;
  dice: number | null;
  consecutiveSixes: number;
  ranking: readonly number[];
  maxConsecutiveSixes?: number;
  extraTurnOnCapture?: boolean;
  ruleset?: AIStateSnapshot['ruleset'];
  boardId?: BoardType;
  boardVersion?: number;
}): AIStateSnapshot {
  if (!source || typeof source !== 'object') {
    throw new TypeError('Cannot create AIStateSnapshot from null or non-object source');
  }
  const resolvedBoardId = source.boardId ?? 'classic-square';
  if (!Array.isArray(source.players) || !isSupportedPlayerCount(source.players.length) ||
      boardTypeForPlayerCount(source.players.length) !== resolvedBoardId) {
    throw new RangeError('AIStateSnapshot requires between 2 and 4 players for the square board, or the full radial table');
  }
  if (
    typeof source.currentPlayerIndex !== 'number' ||
    !Number.isInteger(source.currentPlayerIndex) ||
    source.currentPlayerIndex < 0 ||
    source.currentPlayerIndex >= source.players.length
  ) {
    throw new RangeError('AIStateSnapshot currentPlayerIndex is out of bounds');
  }
  if (!VALID_PHASES.has(source.phase)) {
    throw new RangeError(`Invalid engine phase in AIStateSnapshot: ${String(source.phase)}`);
  }
  if (source.dice !== null && !isValidDiceValue(source.dice)) {
    throw new RangeError(`Invalid dice value in AIStateSnapshot: ${String(source.dice)}`);
  }

  const boardColors = new Set<PlayerColor>(colorsForBoardType(resolvedBoardId));
  const { finish, boardVersion } = boardRoute(source.ruleset, resolvedBoardId, source.boardVersion);
  if (source.boardVersion !== undefined && source.boardVersion !== boardVersion) {
    throw new RangeError('Unsupported AI board version');
  }
  const frozenPlayers: AIPlayerSnapshot[] = source.players.map(p => {
    if (!p || typeof p !== 'object' || !boardColors.has(p.color)) {
      throw new TypeError('Invalid player in AIStateSnapshot');
    }
    if (
      !Array.isArray(p.tokens) ||
      p.tokens.length !== 4 ||
      p.tokens.some((pos: unknown) => !isValidTokenPosition(pos, finish))
    ) {
      throw new RangeError(`Invalid token positions for player ${String(p.id)}`);
    }
    const tokensTuple = Object.freeze([
      p.tokens[0],
      p.tokens[1],
      p.tokens[2],
      p.tokens[3]
    ] as [number, number, number, number]);
    const finishedCount = tokensTuple.filter(pos => pos === finish).length;
    return Object.freeze({
      id: p.id,
      name: p.name,
      color: p.color,
      type: p.type,
      tokens: tokensTuple,
      finished: finishedCount,
      captured: typeof p.captured === 'number' && Number.isSafeInteger(p.captured) && p.captured >= 0 ? p.captured : 0,
      ...(p.status !== undefined ? { status: p.status } : {})
    });
  });

  const frozenRanking = Object.freeze(Array.isArray(source.ranking) ? [...source.ranking] : []);
  const maxConsecutiveSixes =
    typeof source.maxConsecutiveSixes === 'number' &&
    Number.isInteger(source.maxConsecutiveSixes) &&
    source.maxConsecutiveSixes >= 0
      ? source.maxConsecutiveSixes
      : 3;
  const extraTurnOnCapture =
    typeof source.extraTurnOnCapture === 'boolean' ? source.extraTurnOnCapture : true;
  const consecutiveSixes =
    typeof source.consecutiveSixes === 'number' &&
    Number.isSafeInteger(source.consecutiveSixes) &&
    source.consecutiveSixes >= 0
      ? source.consecutiveSixes
      : 0;

  return Object.freeze({
    players: Object.freeze(frozenPlayers),
    currentPlayerIndex: source.currentPlayerIndex,
    phase: source.phase,
    dice: (source.dice as ValidDiceValue | null) ?? null,
    consecutiveSixes,
    ranking: frozenRanking,
    maxConsecutiveSixes,
    extraTurnOnCapture,
    ...(source.ruleset ? { ruleset: source.ruleset } : {}),
    ...(resolvedBoardId !== 'classic-square' ? { boardId: resolvedBoardId, boardVersion } :
      source.boardId ? { boardId: resolvedBoardId } : {})
  });
}

/**
 * Fast structural clone of an already-validated `AIStateSnapshot` with targeted field updates.
 */
export function cloneAIStateSnapshot(
  snapshot: AIStateSnapshot,
  overrides?: Partial<{
    players: readonly AIPlayerSnapshot[];
    currentPlayerIndex: number;
    phase: EnginePhase;
    dice: ValidDiceValue | null;
    consecutiveSixes: number;
    ranking: readonly number[];
  }>
): AIStateSnapshot {
  return {
    players: overrides?.players ?? snapshot.players,
    currentPlayerIndex: overrides?.currentPlayerIndex ?? snapshot.currentPlayerIndex,
    phase: overrides?.phase ?? snapshot.phase,
    dice: overrides?.dice !== undefined ? overrides.dice : snapshot.dice,
    consecutiveSixes: overrides?.consecutiveSixes ?? snapshot.consecutiveSixes,
    ranking: overrides?.ranking ?? snapshot.ranking,
    maxConsecutiveSixes: snapshot.maxConsecutiveSixes,
    extraTurnOnCapture: snapshot.extraTurnOnCapture,
    ...(snapshot.ruleset ? { ruleset: snapshot.ruleset } : {}),
    ...(snapshot.boardVersion !== undefined ? { boardVersion: snapshot.boardVersion } : {}),
    ...(snapshot.boardId ? { boardId: snapshot.boardId } : {})
  };
}

/**
 * Instantiates a fresh detached `GameEngine` populated with a copy of `snapshot`
 * for differential parity testing (`P03.2`).
 */
export function hydrateDetachedEngineFromSnapshot(snapshot: AIStateSnapshot): GameEngine {
  const resolvedBoard = snapshot.boardId ?? boardTypeForPlayerCount(snapshot.players.length);
  const engine = new GameEngine(
    snapshot.maxConsecutiveSixes,
    snapshot.extraTurnOnCapture,
    snapshot.ruleset,
    resolvedBoard,
    snapshot.boardVersion
  );
  engine.players = snapshot.players.map(p => ({
    id: p.id,
    name: p.name,
    color: p.color,
    type: p.type,
    tokens: [p.tokens[0], p.tokens[1], p.tokens[2], p.tokens[3]],
    finished: p.finished,
    captured: p.captured,
    ...(p.status !== undefined ? { status: p.status } : {})
  }));
  engine.currentPlayerIndex = snapshot.currentPlayerIndex;
  engine.phase = snapshot.phase;
  engine.dice = snapshot.dice;
  engine.consecutiveSixes = snapshot.consecutiveSixes;
  engine.ranking = [...snapshot.ranking];
  return engine;
}
