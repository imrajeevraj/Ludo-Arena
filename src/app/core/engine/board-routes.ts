import {
  BoardType,
  CLASSIC_PLAYER_COLORS,
  PlayerColor,
  OCTAGONAL_PLAYER_COLORS
} from '../models/game.models';
import { BoardDefinition, getBoardDefinition } from './board-definitions';

export type RulesetVersion = 'legacy-v1' | 'traditional-v2';
export const LEGACY_RULESET: RulesetVersion = 'legacy-v1';
export const TRADITIONAL_RULESET: RulesetVersion = 'traditional-v2';

export const COMMON_PATH: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

export const START_OFFSETS: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
  purple: 53,
  orange: 66,
  pink: 79,
  teal: 92
};

export const SAFE_SQUARES = new Set(['6,1', '2,6', '1,8', '6,12', '8,13', '12,8', '13,6', '8,2']);

const CLASSIC_HOME_PATHS: Record<'red' | 'green' | 'yellow' | 'blue', [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
};

export const SHARED_TRACK_LENGTH = COMMON_PATH.length;

export interface BoardRoute {
  readonly boardId: BoardType;
  readonly boardVersion: number;
  readonly capacity: number;
  readonly sharedTrackLength: number;
  readonly homeStart: number;
  readonly finish: number;
  readonly startOffsets: Readonly<Record<PlayerColor, number>>;
  readonly safeCoordSet: ReadonlySet<string>;
  readonly coordinates: Record<PlayerColor, [number, number][]>;
  readonly protectedCells: Record<PlayerColor, boolean[]>;
}

function buildClassicRoutes(homeStart: number): BoardRoute {
  const coordinates = {} as Record<PlayerColor, [number, number][]>;
  const protectedCells = {} as Record<PlayerColor, boolean[]>;
  const startOffsets = {} as Record<PlayerColor, number>;

  for (const color of OCTAGONAL_PLAYER_COLORS) {
    if ((CLASSIC_PLAYER_COLORS as readonly string[]).includes(color)) {
      const c = color as 'red' | 'green' | 'yellow' | 'blue';
      const offset = START_OFFSETS[c];
      startOffsets[color] = offset;
      const track = Array.from(
        { length: homeStart },
        (_, index) => COMMON_PATH[(offset + index) % SHARED_TRACK_LENGTH]
      );
      coordinates[color] = [...track, ...CLASSIC_HOME_PATHS[c]];
      protectedCells[color] = track.map(([row, col]) => SAFE_SQUARES.has(`${row},${col}`));
    } else {
      startOffsets[color] = 0;
      coordinates[color] = [];
      protectedCells[color] = [];
    }
  }

  return Object.freeze({
    boardId: 'classic-square',
    boardVersion: 1,
    capacity: 4,
    sharedTrackLength: SHARED_TRACK_LENGTH,
    homeStart,
    finish: coordinates.red.length - 1,
    startOffsets: Object.freeze(startOffsets),
    safeCoordSet: SAFE_SQUARES,
    coordinates,
    protectedCells
  });
}

function buildRadialRoutes(board: BoardDefinition): BoardRoute {
  const coordinates = {} as Record<PlayerColor, [number, number][]>;
  const protectedCells = {} as Record<PlayerColor, boolean[]>;
  const startOffsets = {} as Record<PlayerColor, number>;
  const trackLen = board.sharedTrackLength;

  for (const color of OCTAGONAL_PLAYER_COLORS) {
    const seat = board.seats.find(s => s.color === color);
    if (!seat) {
      startOffsets[color] = 0;
      coordinates[color] = [];
      protectedCells[color] = [];
      continue;
    }
    startOffsets[color] = seat.startTrackIndex;
    const sharedStepsCount =
      ((seat.homeEntryTrackIndex - seat.startTrackIndex + trackLen) % trackLen) + 1;
    const sharedCoords: [number, number][] = [];
    const safeFlags: boolean[] = [];

    for (let step = 0; step < sharedStepsCount; step++) {
      const trackCell = board.sharedTrack[(seat.startTrackIndex + step) % trackLen];
      sharedCoords.push([trackCell.coord[0], trackCell.coord[1]]);
      safeFlags.push(trackCell.safe);
    }

    const homeCoords: [number, number][] = [
      ...seat.homeLane.map(cell => [cell.coord[0], cell.coord[1]] as [number, number]),
      [seat.finishCell.coord[0], seat.finishCell.coord[1]]
    ];

    coordinates[color] = [...sharedCoords, ...homeCoords];
    protectedCells[color] = safeFlags;
  }

  const firstSeatColor = board.seats[0].color;
  const homeStart =
    ((board.seats[0].homeEntryTrackIndex - board.seats[0].startTrackIndex + trackLen) % trackLen) +
    1;

  return Object.freeze({
    boardId: board.id,
    boardVersion: board.version,
    capacity: board.capacity,
    sharedTrackLength: trackLen,
    homeStart,
    finish: coordinates[firstSeatColor].length - 1,
    startOffsets: Object.freeze(startOffsets),
    safeCoordSet: board.safeCoordSet,
    coordinates,
    protectedCells
  });
}

const CLASSIC_LEGACY_ROUTE = buildClassicRoutes(SHARED_TRACK_LENGTH);
const CLASSIC_TRADITIONAL_ROUTE = buildClassicRoutes(SHARED_TRACK_LENGTH - 1);
const HEXAGONAL_ROUTE = buildRadialRoutes(getBoardDefinition('hexagonal-arena'));
const OCTAGONAL_ROUTE = buildRadialRoutes(getBoardDefinition('octagonal-arena'));
const LEGACY_HEXAGONAL_ROUTE = buildRadialRoutes(getBoardDefinition('hexagonal-arena', 1));
const LEGACY_OCTAGONAL_ROUTE = buildRadialRoutes(getBoardDefinition('octagonal-arena', 1));

export function boardRoute(
  ruleset: RulesetVersion = LEGACY_RULESET,
  boardId: BoardType = 'classic-square',
  boardVersion?: number
): BoardRoute {
  if (boardId === 'hexagonal-arena') return boardVersion === 1 ? LEGACY_HEXAGONAL_ROUTE : HEXAGONAL_ROUTE;
  if (boardId === 'octagonal-arena') return boardVersion === 1 ? LEGACY_OCTAGONAL_ROUTE : OCTAGONAL_ROUTE;
  return ruleset === TRADITIONAL_RULESET ? CLASSIC_TRADITIONAL_ROUTE : CLASSIC_LEGACY_ROUTE;
}

export function isRulesetVersion(value: unknown): value is RulesetVersion {
  return value === LEGACY_RULESET || value === TRADITIONAL_RULESET;
}

export function earnsBonusRoll(
  ruleset: RulesetVersion,
  dice: number,
  captures: number,
  reachedHome: boolean,
  captureBonus: boolean
): boolean {
  return (
    dice === 6 ||
    (captures > 0 && (captureBonus || ruleset === TRADITIONAL_RULESET)) ||
    (reachedHome && ruleset === TRADITIONAL_RULESET)
  );
}
