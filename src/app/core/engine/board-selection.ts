import {
  BoardCapacity,
  BoardType,
  CLASSIC_PLAYER_COLORS,
  Difficulty,
  GameMode,
  HEXAGONAL_PLAYER_COLORS,
  OCTAGONAL_PLAYER_COLORS,
  PlayerColor,
  PlayerCount,
  PlayerType,
  SupportedPlayerCount,
  isSupportedPlayerCount,
  resolveBoardCapacity
} from '../models/game.models';
import { BoardDefinition, getBoardDefinition } from './board-definitions';

export { resolveBoardCapacity };
export type { BoardCapacity, PlayerCount };

export type SetupEntryMode = 'offline' | 'friends' | 'computer';

export type CanonicalArenaName =
  | 'Head-to-Head'
  | 'Triple Challenge'
  | 'Classic Arena'
  | 'Hexagonal Arena'
  | 'Grand Arena';

export const TOKENS_PER_PLAYER = 4 as const;

export interface AutomaticBoardConfig {
  readonly playerCount: SupportedPlayerCount;
  readonly capacity: BoardCapacity;
  readonly inactiveSeats: number;
  readonly boardId: BoardType;
  readonly boardVersion: number;
  readonly canonicalName: CanonicalArenaName;
  readonly availableColors: readonly PlayerColor[];
  readonly defaultColors: readonly PlayerColor[];
  readonly tokensPerPlayer: typeof TOKENS_PER_PLAYER;
  readonly allowAdvantageModes: boolean;
  readonly previewAsset: string;
  readonly layoutSummary: string;
}

const CLASSIC_DEFINITION = getBoardDefinition('classic-square');
const HEXAGONAL_DEFINITION = getBoardDefinition('hexagonal-arena');
const OCTAGONAL_DEFINITION = getBoardDefinition('octagonal-arena');
const HEX_SEAT_COLORS = HEXAGONAL_DEFINITION.seats.map(seat => seat.color);
const OCT_SEAT_COLORS = OCTAGONAL_DEFINITION.seats.map(seat => seat.color);

/**
 * Single centralized, strongly typed mapping between supported player counts (`2..8`)
 * and Ludo Arena's canonical 4-, 6-, and 8-seat boards.
 */
export const AUTOMATIC_BOARD_MAPPING: Readonly<Record<SupportedPlayerCount, AutomaticBoardConfig>> =
  Object.freeze({
    2: Object.freeze({
      playerCount: 2,
      capacity: 4,
      inactiveSeats: 2,
      boardId: 'classic-square',
      boardVersion: CLASSIC_DEFINITION.version,
      canonicalName: 'Head-to-Head',
      availableColors: CLASSIC_PLAYER_COLORS,
      defaultColors: Object.freeze(['red', 'yellow'] as const),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: true,
      previewAsset: 'assets/modes/mode-2p.svg',
      layoutSummary: '15×15 square board · 52-step track · 4 tokens each'
    }),
    3: Object.freeze({
      playerCount: 3,
      capacity: 4,
      inactiveSeats: 1,
      boardId: 'classic-square',
      boardVersion: CLASSIC_DEFINITION.version,
      canonicalName: 'Triple Challenge',
      availableColors: CLASSIC_PLAYER_COLORS,
      defaultColors: Object.freeze(['red', 'green', 'yellow'] as const),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: true,
      previewAsset: 'assets/modes/mode-3p.svg',
      layoutSummary: '15×15 square board · 52-step track · 4 tokens each'
    }),
    4: Object.freeze({
      playerCount: 4,
      capacity: 4,
      inactiveSeats: 0,
      boardId: 'classic-square',
      boardVersion: CLASSIC_DEFINITION.version,
      canonicalName: 'Classic Arena',
      availableColors: CLASSIC_PLAYER_COLORS,
      defaultColors: CLASSIC_PLAYER_COLORS,
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: true,
      previewAsset: 'assets/modes/mode-4p.svg',
      layoutSummary: '15×15 square board · 52-step track · 4 tokens each'
    }),
    5: Object.freeze({
      playerCount: 5,
      capacity: 6,
      inactiveSeats: 1,
      boardId: 'hexagonal-arena',
      boardVersion: HEXAGONAL_DEFINITION.version,
      canonicalName: 'Hexagonal Arena',
      availableColors: HEXAGONAL_PLAYER_COLORS,
      defaultColors: Object.freeze(HEX_SEAT_COLORS.slice(0, 5)),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: false,
      previewAsset: 'assets/modes/mode-6p.svg',
      layoutSummary: '6-seat hexagonal board · 78-step track · 5 active, 1 inactive seat'
    }),
    6: Object.freeze({
      playerCount: 6,
      capacity: 6,
      inactiveSeats: 0,
      boardId: 'hexagonal-arena',
      boardVersion: HEXAGONAL_DEFINITION.version,
      canonicalName: 'Hexagonal Arena',
      availableColors: HEXAGONAL_PLAYER_COLORS,
      defaultColors: Object.freeze([...HEX_SEAT_COLORS]),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: false,
      previewAsset: 'assets/modes/mode-6p.svg',
      layoutSummary: '6-sided radial board · 78-step track · 4 tokens each'
    }),
    7: Object.freeze({
      playerCount: 7,
      capacity: 8,
      inactiveSeats: 1,
      boardId: 'octagonal-arena',
      boardVersion: OCTAGONAL_DEFINITION.version,
      canonicalName: 'Grand Arena',
      availableColors: OCTAGONAL_PLAYER_COLORS,
      defaultColors: Object.freeze(OCT_SEAT_COLORS.slice(0, 7)),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: false,
      previewAsset: 'assets/modes/mode-8p.svg',
      layoutSummary: '8-seat octagonal board · 104-step track · 7 active, 1 inactive seat'
    }),
    8: Object.freeze({
      playerCount: 8,
      capacity: 8,
      inactiveSeats: 0,
      boardId: 'octagonal-arena',
      boardVersion: OCTAGONAL_DEFINITION.version,
      canonicalName: 'Grand Arena',
      availableColors: OCTAGONAL_PLAYER_COLORS,
      defaultColors: Object.freeze([...OCT_SEAT_COLORS]),
      tokensPerPlayer: TOKENS_PER_PLAYER,
      allowAdvantageModes: false,
      previewAsset: 'assets/modes/mode-8p.svg',
      layoutSummary: '8-sided radial board · 104-step track · 4 tokens each'
    })
  });

export function resolveAutomaticBoard(playerCount: number): AutomaticBoardConfig {
  if (!isSupportedPlayerCount(playerCount)) {
    throw new Error(`Unsupported player count for automatic board selection: ${playerCount}`);
  }
  return AUTOMATIC_BOARD_MAPPING[playerCount];
}

export function resolveAutomaticBoardDefinition(playerCount: SupportedPlayerCount): BoardDefinition {
  return getBoardDefinition(AUTOMATIC_BOARD_MAPPING[playerCount].boardId);
}

export function defaultPlayerNameForColor(color: PlayerColor): string {
  return `${color.charAt(0).toUpperCase()}${color.slice(1)} Player`;
}

const DEFAULT_COLOR_NAMES = new Set<string>(
  OCTAGONAL_PLAYER_COLORS.map(color => defaultPlayerNameForColor(color))
);

export function isDefaultPlayerName(name: string | undefined): boolean {
  if (typeof name !== 'string') return true;
  const trimmed = name.trim();
  return trimmed.length === 0 || DEFAULT_COLOR_NAMES.has(trimmed);
}

export function defaultSeatTypesForMode(
  entryMode: SetupEntryMode,
  playerCount: SupportedPlayerCount
): PlayerType[] {
  if (entryMode === 'computer') {
    return Array.from({ length: playerCount }, (_, index) => (index === 0 ? 'human' : 'computer'));
  }
  return Array<PlayerType>(playerCount).fill('human');
}

export interface ReconcileSetupInput {
  readonly previousCount: number;
  readonly nextCount: SupportedPlayerCount;
  readonly entryMode: SetupEntryMode;
  readonly selectedColors: readonly PlayerColor[];
  readonly playerNames: readonly string[];
  readonly types: readonly PlayerType[];
  readonly profileIds: readonly (string | null)[];
  readonly seatDifficulties: readonly (Difficulty | undefined)[];
  readonly gameMode: GameMode;
}

export interface ReconciledSetupState {
  readonly board: AutomaticBoardConfig;
  readonly playerCount: SupportedPlayerCount;
  readonly selectedColors: PlayerColor[];
  readonly playerNames: string[];
  readonly types: PlayerType[];
  readonly profileIds: (string | null)[];
  readonly seatDifficulties: (Difficulty | undefined)[];
  readonly gameMode: GameMode;
}

/**
 * Reactively resolves setup state whenever `Players at Table` changes.
 *
 * Guarantees:
 * - Resolves the canonical board strictly from `nextCount` (zero independent board state).
 * - Assigns unique, valid starting colors for the target board, preserving compatible custom
 *   color choices while falling back to canonical starting positions when seats were unmodified.
 * - Updates seat counts, controller defaults per game mode, custom names, Career profiles, and
 *   per-seat AI difficulties while discarding stale or out-of-range seat state.
 */
export function reconcileSetupState(input: ReconcileSetupInput): ReconciledSetupState {
  const board = resolveAutomaticBoard(input.nextCount);
  const prevSupported = isSupportedPlayerCount(input.previousCount)
    ? AUTOMATIC_BOARD_MAPPING[input.previousCount]
    : null;
  const activePrevCount = prevSupported ? prevSupported.playerCount : 0;
  const prevActiveColors = input.selectedColors.slice(0, activePrevCount);
  const wereCanonicalDefaults =
    prevSupported !== null &&
    prevActiveColors.length === prevSupported.defaultColors.length &&
    prevActiveColors.every((color, idx) => color === prevSupported.defaultColors[idx]);

  const colors: PlayerColor[] = [];
  if (wereCanonicalDefaults || activePrevCount === 0) {
    colors.push(...board.defaultColors);
  } else {
    const used = new Set<PlayerColor>();
    const retainedLimit = Math.min(activePrevCount, input.nextCount);
    const chosen: (PlayerColor | null)[] = Array<PlayerColor | null>(input.nextCount).fill(null);
    for (let i = 0; i < retainedLimit; i++) {
      const candidate = input.selectedColors[i];
      if (candidate && board.availableColors.includes(candidate) && !used.has(candidate)) {
        chosen[i] = candidate;
        used.add(candidate);
      }
    }
    const fallbackPool = [
      ...board.defaultColors,
      ...board.availableColors.filter(c => !board.defaultColors.includes(c))
    ];
    let poolIndex = 0;
    for (let i = 0; i < input.nextCount; i++) {
      if (chosen[i] !== null) {
        colors.push(chosen[i]!);
        continue;
      }
      while (poolIndex < fallbackPool.length && used.has(fallbackPool[poolIndex])) {
        poolIndex++;
      }
      const assigned = fallbackPool[poolIndex] ?? board.availableColors[i];
      used.add(assigned);
      colors.push(assigned);
    }
  }

  let types: PlayerType[];
  if (input.entryMode === 'friends') {
    types = defaultSeatTypesForMode('friends', input.nextCount);
  } else if (input.entryMode === 'computer') {
    types = defaultSeatTypesForMode('computer', input.nextCount);
  } else {
    const prevSoloPattern =
      activePrevCount > 1 &&
      input.types[0] === 'human' &&
      input.types.slice(1, activePrevCount).every(type => type === 'computer');
    const newSeatDefault: PlayerType = prevSoloPattern ? 'computer' : 'human';
    types = Array.from({ length: input.nextCount }, (_, i) =>
      i < activePrevCount && input.types[i] ? input.types[i] : newSeatDefault
    );
  }

  const playerNames: string[] = colors.map((color, i) => {
    if (i < activePrevCount && !isDefaultPlayerName(input.playerNames[i])) {
      return input.playerNames[i];
    }
    return defaultPlayerNameForColor(color);
  });

  const usedProfiles = new Set<string>();
  const profileIds: (string | null)[] = Array.from({ length: input.nextCount }, (_, i) => {
    if (i >= activePrevCount || types[i] !== 'human') return null;
    const pid = input.profileIds[i] ?? null;
    if (!pid || usedProfiles.has(pid)) return null;
    usedProfiles.add(pid);
    return pid;
  });

  const seatDifficulties: (Difficulty | undefined)[] =
    input.nextCount > 4
      ? Array.from({ length: input.nextCount }, (_, i) =>
          i < activePrevCount && types[i] === 'computer' ? input.seatDifficulties[i] : undefined
        )
      : [];

  const gameMode: GameMode = board.allowAdvantageModes ? input.gameMode : 'classic';

  return {
    board,
    playerCount: input.nextCount,
    selectedColors: colors,
    playerNames,
    types,
    profileIds,
    seatDifficulties,
    gameMode
  };
}
