import {
  BoardType,
  CLASSIC_PLAYER_COLORS,
  HEXAGONAL_PLAYER_COLORS,
  OCTAGONAL_PLAYER_COLORS,
  PlayerColor,
  SupportedPlayerCount
} from '../models/game.models';
import { RADIAL_REFERENCE } from './radial-reference.generated';

export interface BoardPoint {
  readonly x: number;
  readonly y: number;
}

export interface BoardCell {
  readonly id: string;
  readonly coord: readonly [number, number];
  readonly point: BoardPoint;
  readonly safe: boolean;
  readonly isStar: boolean;
  readonly startForColor: PlayerColor | null;
  readonly homeEntryForColor: PlayerColor | null;
}

export interface SeatDefinition {
  readonly id: string;
  readonly seatIndex: number;
  readonly color: PlayerColor;
  readonly angleDeg: number;
  readonly startCellId: string;
  readonly startTrackIndex: number;
  readonly homeEntryCellId: string;
  readonly homeEntryTrackIndex: number;
  readonly homeLane: readonly BoardCell[];
  readonly finishCell: BoardCell;
  readonly yardCenter: BoardPoint;
  readonly yardRadius: number;
  readonly yardSlots: readonly BoardPoint[];
  readonly artwork?: {
    readonly yard: readonly BoardPoint[];
    readonly inset: readonly BoardPoint[];
    readonly home: readonly BoardPoint[];
    readonly color: string;
    readonly badge: { readonly center: BoardPoint; readonly rotation: number; readonly width: number; readonly height: number };
  };
}

export interface BoardDefinition {
  readonly id: BoardType;
  readonly version: number;
  readonly type: BoardType;
  readonly capacity: number;
  readonly supportedPlayerCounts: readonly SupportedPlayerCount[];
  readonly sectorCount: number;
  readonly sectorLength: number;
  readonly sharedTrackLength: number;
  readonly homeLaneLength: number;
  readonly cellPitch: number;
  readonly hubRadius: number;
  readonly sharedTrack: readonly BoardCell[];
  readonly safeCellIds: readonly string[];
  readonly safeCoordSet: ReadonlySet<string>;
  readonly seats: readonly SeatDefinition[];
  readonly artwork?: {
    readonly outline: readonly BoardPoint[];
    readonly hub: readonly BoardPoint[];
    readonly slotRadius: number;
  };
}

const DEG_TO_RAD = Math.PI / 180;

/**
 * Converts a point in the `0..1000` radial SVG viewBox into normalized `15x15` overlay coordinates
 * (`displayRow`, `displayCol` in `[0..14]`) so `TokenAnimationService`, `MovementEffectsComponent`,
 * and `CaptureEffectsComponent` animate radial 6P/8P tokens with zero duplicated motion logic.
 */
export function pointToOverlayCoord(point: BoardPoint): [number, number] {
  const col = (point.x / 1000) * 15 - 0.5;
  const row = (point.y / 1000) * 15 - 0.5;
  return [row, col];
}

export function radialCell(board: BoardDefinition, row: number, column: number): BoardCell | undefined {
  const trackRow = board.sharedTrack[0].coord[0];
  if (row === trackRow) return board.sharedTrack[column];
  const seat = board.seats[row - trackRow - 1];
  return column === board.homeLaneLength ? seat?.finishCell : seat?.homeLane[column];
}

function armCellPoint(
  centerX: number,
  centerY: number,
  angleDeg: number,
  radialIndex: number,
  transverseIndex: -1 | 0 | 1,
  innerRadius: number,
  pitch: number
): BoardPoint {
  const rad = angleDeg * DEG_TO_RAD;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  // Clockwise tangential unit vector in screen coordinates (+x right, +y down)
  const tx = -uy;
  const ty = ux;
  const r = innerRadius + radialIndex * pitch;
  const t = transverseIndex * pitch;
  return Object.freeze({
    x: Number((centerX + r * ux + t * tx).toFixed(2)),
    y: Number((centerY + r * uy + t * ty).toFixed(2))
  });
}

function buildRadialBoardDefinition(params: {
  id: 'hexagonal-arena' | 'octagonal-arena';
  sectorCount: 6 | 8;
  supportedPlayerCounts: readonly SupportedPlayerCount[];
  colors: readonly PlayerColor[];
  baseAngleDeg: number;
  innerRadius: number;
  pitch: number;
  hubRadius: number;
  finishRadius: number;
  yardDistance: number;
  yardRadius: number;
  zonePrefix: number;
}): BoardDefinition {
  const {
    id,
    sectorCount,
    supportedPlayerCounts,
    colors,
    baseAngleDeg,
    innerRadius,
    pitch,
    hubRadius,
    finishRadius,
    yardDistance,
    yardRadius,
    zonePrefix
  } = params;

  const sectorLength = 13;
  const sharedTrackLength = sectorCount * sectorLength;
  const homeLaneLength = 5;
  const stepAngle = 360 / sectorCount;
  const cx = 500;
  const cy = 500;

  const rawPoints: BoardPoint[] = new Array(sharedTrackLength);
  for (let s = 0; s < sectorCount; s++) {
    const angleS = (baseAngleDeg + s * stepAngle) % 360;
    const angleNext = (baseAngleDeg + ((s + 1) % sectorCount) * stepAngle) % 360;
    const base = s * sectorLength;

    // 0: center outer tip of arm s (Home-entry junction for seat s)
    rawPoints[base + 0] = armCellPoint(cx, cy, angleS, 5, 0, innerRadius, pitch);
    // 1..6: clockwise (+1) side of arm s going inward (radial 5 -> 0); index 1 is start square of seat s
    for (let k = 0; k < 6; k++) {
      rawPoints[base + 1 + k] = armCellPoint(cx, cy, angleS, 5 - k, 1, innerRadius, pitch);
    }
    // 7..12: counter-clockwise (-1) side of arm s+1 going outward (radial 0 -> 5)
    for (let k = 0; k < 6; k++) {
      rawPoints[base + 7 + k] = armCellPoint(cx, cy, angleNext, k, -1, innerRadius, pitch);
    }
  }

  const startMap = new Map<number, PlayerColor>();
  const entryMap = new Map<number, PlayerColor>();
  const starSet = new Set<number>();

  for (let s = 0; s < sectorCount; s++) {
    const color = colors[s];
    const entryIdx = s * sectorLength;
    const startIdx = (entryIdx + 1) % sharedTrackLength;
    const starIdx = (startIdx + 8) % sharedTrackLength;
    entryMap.set(entryIdx, color);
    startMap.set(startIdx, color);
    starSet.add(starIdx);
  }

  const safeCellIds: string[] = [];
  const safeCoordSet = new Set<string>();
  const sharedTrack: BoardCell[] = rawPoints.map((point, idx) => {
    const startForColor = startMap.get(idx) ?? null;
    const homeEntryForColor = entryMap.get(idx) ?? null;
    const isStar = starSet.has(idx);
    const safe = startForColor !== null || isStar;
    const cellId = `${id}-track-${idx}`;
    const coord = Object.freeze([zonePrefix, idx] as const);
    if (safe) {
      safeCellIds.push(cellId);
      safeCoordSet.add(`${coord[0]},${coord[1]}`);
    }
    return Object.freeze({
      id: cellId,
      coord,
      point,
      safe,
      isStar,
      startForColor,
      homeEntryForColor
    });
  });

  const seats: SeatDefinition[] = colors.map((color, s) => {
    const angleDeg = (baseAngleDeg + s * stepAngle) % 360;
    const entryIdx = s * sectorLength;
    const startIdx = (entryIdx + 1) % sharedTrackLength;
    const seatZone = zonePrefix + 1 + s;

    const homeLane: BoardCell[] = Array.from({ length: homeLaneLength }, (_, h) => {
      const point = armCellPoint(cx, cy, angleDeg, 4 - h, 0, innerRadius, pitch);
      return Object.freeze({
        id: `${id}-seat-${s}-lane-${h}`,
        coord: Object.freeze([seatZone, h] as const),
        point,
        safe: true,
        isStar: false,
        startForColor: null,
        homeEntryForColor: null
      });
    });

    const finRad = angleDeg * DEG_TO_RAD;
    const finishCell: BoardCell = Object.freeze({
      id: `${id}-seat-${s}-finish`,
      coord: Object.freeze([seatZone, homeLaneLength] as const),
      point: Object.freeze({
        x: Number((cx + finishRadius * Math.cos(finRad)).toFixed(2)),
        y: Number((cy + finishRadius * Math.sin(finRad)).toFixed(2))
      }),
      safe: true,
      isStar: false,
      startForColor: null,
      homeEntryForColor: null
    });

    // Place yard in the valley clockwise from arm s (right beside seat s's start square!)
    const valleyAngleRad = ((angleDeg + stepAngle / 2) % 360) * DEG_TO_RAD;
    const yardCenter: BoardPoint = Object.freeze({
      x: Number((cx + yardDistance * Math.cos(valleyAngleRad)).toFixed(2)),
      y: Number((cy + yardDistance * Math.sin(valleyAngleRad)).toFixed(2))
    });
    const slotOffset = Number((yardRadius * 0.44).toFixed(2));
    const yardSlots: readonly BoardPoint[] = Object.freeze([
      Object.freeze({ x: Number((yardCenter.x - slotOffset).toFixed(2)), y: Number((yardCenter.y - slotOffset).toFixed(2)) }),
      Object.freeze({ x: Number((yardCenter.x + slotOffset).toFixed(2)), y: Number((yardCenter.y - slotOffset).toFixed(2)) }),
      Object.freeze({ x: Number((yardCenter.x - slotOffset).toFixed(2)), y: Number((yardCenter.y + slotOffset).toFixed(2)) }),
      Object.freeze({ x: Number((yardCenter.x + slotOffset).toFixed(2)), y: Number((yardCenter.y + slotOffset).toFixed(2)) })
    ]);

    return Object.freeze({
      id: `seat-${s + 1}`,
      seatIndex: s,
      color,
      angleDeg,
      startCellId: sharedTrack[startIdx].id,
      startTrackIndex: startIdx,
      homeEntryCellId: sharedTrack[entryIdx].id,
      homeEntryTrackIndex: entryIdx,
      homeLane: Object.freeze(homeLane),
      finishCell,
      yardCenter,
      yardRadius,
      yardSlots
    });
  });

  return Object.freeze({
    id,
    version: 1,
    type: id,
    capacity: sectorCount,
    supportedPlayerCounts,
    sectorCount,
    sectorLength,
    sharedTrackLength,
    homeLaneLength,
    cellPitch: pitch,
    hubRadius,
    sharedTrack: Object.freeze(sharedTrack),
    safeCellIds: Object.freeze(safeCellIds),
    safeCoordSet,
    seats: Object.freeze(seats)
  });
}

const CLASSIC_COMMON_COORDS: readonly [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

const CLASSIC_SAFE_COORD_SET = new Set(['6,1', '2,6', '1,8', '6,12', '8,13', '12,8', '13,6', '8,2']);
const CLASSIC_STAR_COORD_SET = new Set(['2,6', '6,12', '12,8', '8,2']);
const CLASSIC_START_INDICES: Record<string, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
const CLASSIC_ENTRY_INDICES: Record<string, number> = { red: 50, green: 11, yellow: 24, blue: 37 };
const CLASSIC_HOME_LANES: Record<string, readonly [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
};
const CLASSIC_YARD_CENTERS: Record<string, BoardPoint> = {
  red: { x: 200, y: 200 },
  green: { x: 800, y: 200 },
  yellow: { x: 800, y: 800 },
  blue: { x: 200, y: 800 }
};

function buildClassicSquareBoardDefinition(): BoardDefinition {
  const cellToPoint = ([r, c]: readonly [number, number]): BoardPoint =>
    Object.freeze({
      x: Number((((c + 0.5) / 15) * 1000).toFixed(2)),
      y: Number((((r + 0.5) / 15) * 1000).toFixed(2))
    });

  const safeCellIds: string[] = [];
  const sharedTrack: BoardCell[] = CLASSIC_COMMON_COORDS.map((coord, idx) => {
    const key = `${coord[0]},${coord[1]}`;
    const safe = CLASSIC_SAFE_COORD_SET.has(key);
    const isStar = CLASSIC_STAR_COORD_SET.has(key);
    const startColor =
      (CLASSIC_PLAYER_COLORS.find(c => CLASSIC_START_INDICES[c] === idx) as PlayerColor | undefined) ?? null;
    const entryColor =
      (CLASSIC_PLAYER_COLORS.find(c => CLASSIC_ENTRY_INDICES[c] === idx) as PlayerColor | undefined) ?? null;
    const id = `classic-square-track-${idx}`;
    if (safe) safeCellIds.push(id);
    return Object.freeze({
      id,
      coord: Object.freeze([coord[0], coord[1]] as const),
      point: cellToPoint(coord),
      safe,
      isStar,
      startForColor: startColor,
      homeEntryForColor: entryColor
    });
  });

  const seats: SeatDefinition[] = CLASSIC_PLAYER_COLORS.map((color, s) => {
    const laneCoords = CLASSIC_HOME_LANES[color];
    const homeLane = laneCoords.slice(0, 5).map((coord, h) =>
      Object.freeze({
        id: `classic-square-seat-${s}-lane-${h}`,
        coord: Object.freeze([coord[0], coord[1]] as const),
        point: cellToPoint(coord),
        safe: true,
        isStar: false,
        startForColor: null,
        homeEntryForColor: null
      })
    );
    const finishCoord = laneCoords[5];
    const finishCell: BoardCell = Object.freeze({
      id: `classic-square-seat-${s}-finish`,
      coord: Object.freeze([finishCoord[0], finishCoord[1]] as const),
      point: cellToPoint(finishCoord),
      safe: true,
      isStar: false,
      startForColor: null,
      homeEntryForColor: null
    });
    const yc = CLASSIC_YARD_CENTERS[color];
    return Object.freeze({
      id: `seat-${s + 1}`,
      seatIndex: s,
      color,
      angleDeg: (180 + s * 90) % 360,
      startCellId: sharedTrack[CLASSIC_START_INDICES[color]].id,
      startTrackIndex: CLASSIC_START_INDICES[color],
      homeEntryCellId: sharedTrack[CLASSIC_ENTRY_INDICES[color]].id,
      homeEntryTrackIndex: CLASSIC_ENTRY_INDICES[color],
      homeLane: Object.freeze(homeLane),
      finishCell,
      yardCenter: Object.freeze(yc),
      yardRadius: 110,
      yardSlots: Object.freeze([
        Object.freeze({ x: yc.x - 70, y: yc.y - 70 }),
        Object.freeze({ x: yc.x + 70, y: yc.y - 70 }),
        Object.freeze({ x: yc.x - 70, y: yc.y + 70 }),
        Object.freeze({ x: yc.x + 70, y: yc.y + 70 })
      ])
    });
  });

  return Object.freeze({
    id: 'classic-square',
    version: 1,
    type: 'classic-square',
    capacity: 4,
    supportedPlayerCounts: Object.freeze([2, 3, 4] as const),
    sectorCount: 4,
    sectorLength: 13,
    sharedTrackLength: 52,
    homeLaneLength: 5,
    cellPitch: Number((1000 / 15).toFixed(2)),
    hubRadius: 100,
    sharedTrack: Object.freeze(sharedTrack),
    safeCellIds: Object.freeze(safeCellIds),
    safeCoordSet: CLASSIC_SAFE_COORD_SET,
    seats: Object.freeze(seats)
  });
}

export const CLASSIC_SQUARE_BOARD: BoardDefinition = buildClassicSquareBoardDefinition();

const LEGACY_HEXAGONAL_ARENA_BOARD = buildRadialBoardDefinition({
  id: 'hexagonal-arena',
  sectorCount: 6,
  supportedPlayerCounts: Object.freeze([5, 6] as const),
  colors: HEXAGONAL_PLAYER_COLORS,
  baseAngleDeg: 120,
  innerRadius: 152,
  pitch: 36,
  hubRadius: 124,
  finishRadius: 78,
  yardDistance: 344,
  yardRadius: 68,
  zonePrefix: 100
});

const LEGACY_OCTAGONAL_ARENA_BOARD = buildRadialBoardDefinition({
  id: 'octagonal-arena',
  sectorCount: 8,
  supportedPlayerCounts: Object.freeze([7, 8] as const),
  colors: OCTAGONAL_PLAYER_COLORS,
  baseAngleDeg: 112.5,
  innerRadius: 156,
  pitch: 28,
  hubRadius: 128,
  finishRadius: 82,
  yardDistance: 364,
  yardRadius: 56,
  zonePrefix: 200
});

function buildReferenceArena(count: 6 | 8, legacy: BoardDefinition): BoardDefinition {
  const reference = RADIAL_REFERENCE[count];
  const cellPitch = 1000 / reference.viewSize;
  const rotationStep = 360 / count;
  const colors = reference.colors;
  const trackRow = legacy.sharedTrack[0].coord[0];
  const point = ([x, y]: readonly [number, number], angle = 0): BoardPoint => {
    const rad = angle * DEG_TO_RAD;
    return Object.freeze({
      x: 500 + cellPitch * (x * Math.cos(rad) - y * Math.sin(rad)),
      y: 500 + cellPitch * (x * Math.sin(rad) + y * Math.cos(rad))
    });
  };
  const cellPoint = (row: number, column: number, index: number) =>
    point([column - 1, reference.armTop + row + .5], reference.armAngle + index * rotationStep);
  const sharedTrack = colors.flatMap((color, index) => reference.sector.map(({ row, column, safe }, offset) => {
    const startForColor = offset === reference.start ? color : null;
    return Object.freeze({
      id: `${color}-r${row}-c${column}`,
      coord: Object.freeze([trackRow, index * legacy.sectorLength + offset] as const),
      point: cellPoint(row, column, index), safe,
      isStar: safe,
      startForColor,
      homeEntryForColor: offset === reference.entry ? color : null
    });
  }));
  const seats = colors.map((color, index): SeatDefinition => {
    const rotation = index * rotationStep;
    const startTrackIndex = index * legacy.sectorLength + reference.start;
    const homeEntryTrackIndex = index * legacy.sectorLength + reference.entry;
    const makeHomeCell = (id: string, col: number, center: BoardPoint): BoardCell => Object.freeze({
      id, coord: Object.freeze([trackRow + 1 + index, col] as const), point: center,
      safe: true, isStar: false, startForColor: null, homeEntryForColor: null
    });
    const yardSlots = reference.yardSlots.map(slot => point(slot, rotation));
    const [badgeX, badgeY, badgeWidth, badgeHeight] = reference.yardBadge;
    return Object.freeze({
      id: `seat-${index + 1}`, seatIndex: index, color, angleDeg: reference.armAngle + rotation,
      startCellId: sharedTrack[startTrackIndex].id, startTrackIndex,
      homeEntryCellId: sharedTrack[homeEntryTrackIndex].id, homeEntryTrackIndex,
      homeLane: Object.freeze(Array.from({ length: legacy.homeLaneLength }, (_, col) =>
        makeHomeCell(`${color}-r${col + 1}-c1`, col, cellPoint(col + 1, 1, index)))),
      finishCell: makeHomeCell(`${color}-finish`, legacy.homeLaneLength, point(reference.finish, rotation)),
      yardCenter: yardSlots[1], yardRadius: reference.yardSlotRadius * cellPitch,
      yardSlots: Object.freeze(yardSlots),
      artwork: Object.freeze({
        yard: Object.freeze(reference.yard.map(vertex => point(vertex, rotation))),
        inset: Object.freeze(reference.yardInset.map(vertex => point(vertex, rotation))),
        home: Object.freeze(reference.home.map(vertex => point(vertex, rotation))),
        color: reference.palette[index],
        badge: Object.freeze({
          center: point([badgeX + badgeWidth / 2, badgeY + badgeHeight / 2], rotation),
          rotation, width: badgeWidth, height: badgeHeight
        })
      })
    });
  });
  const safe = sharedTrack.filter(cell => cell.safe);
  return Object.freeze({
    ...legacy, version: 2, cellPitch,
    sharedTrack: Object.freeze(sharedTrack),
    safeCellIds: Object.freeze(safe.map(cell => cell.id)),
    safeCoordSet: new Set(safe.map(cell => cell.coord.join(','))),
    seats: Object.freeze(seats),
    artwork: Object.freeze({
      outline: Object.freeze(reference.outline.map(vertex => point(vertex))),
      hub: Object.freeze(reference.hub.map(vertex => point(vertex))),
      slotRadius: reference.yardSlotRadius * cellPitch
    })
  });
}

export const HEXAGONAL_ARENA_BOARD = buildReferenceArena(6, LEGACY_HEXAGONAL_ARENA_BOARD);
export const OCTAGONAL_ARENA_BOARD = buildReferenceArena(8, LEGACY_OCTAGONAL_ARENA_BOARD);

export const BOARD_DEFINITIONS: Readonly<Record<BoardType, BoardDefinition>> = Object.freeze({
  'classic-square': CLASSIC_SQUARE_BOARD,
  'hexagonal-arena': HEXAGONAL_ARENA_BOARD,
  'octagonal-arena': OCTAGONAL_ARENA_BOARD
});

export function getBoardDefinition(boardType: BoardType = 'classic-square', version?: number): BoardDefinition {
  if (version === 1 && boardType === 'hexagonal-arena') return LEGACY_HEXAGONAL_ARENA_BOARD;
  if (version === 1 && boardType === 'octagonal-arena') return LEGACY_OCTAGONAL_ARENA_BOARD;
  return BOARD_DEFINITIONS[boardType] ?? CLASSIC_SQUARE_BOARD;
}

export function isBoardVersion(boardType: BoardType, version: unknown): version is number {
  return version === 1 || version === getBoardDefinition(boardType).version;
}

export interface BoardGeometryValidationReport {
  readonly boardId: BoardType;
  readonly valid: boolean;
  readonly sharedTrackLength: number;
  readonly safeSquareCount: number;
  readonly seatCount: number;
  readonly routeLength: number;
  readonly errors: readonly string[];
}

/**
 * Authoritative mathematical geometry verifier (`P07E.09`–`P07E.11`, Section 19 & 33).
 */
export function validateBoardDefinition(board: BoardDefinition): BoardGeometryValidationReport {
  const errors: string[] = [];
  const seenCellIds = new Set<string>();
  const seenSharedCoords = new Set<string>();

  if (board.sharedTrack.length !== board.sectorCount * board.sectorLength) {
    errors.push('Shared track length mismatch');
  }

  for (const cell of board.sharedTrack) {
    if (seenCellIds.has(cell.id)) errors.push(`Duplicate shared cell ID: ${cell.id}`);
    seenCellIds.add(cell.id);
    const key = `${cell.coord[0]},${cell.coord[1]}`;
    if (seenSharedCoords.has(key)) errors.push(`Duplicate shared coord: ${key}`);
    seenSharedCoords.add(key);
  }

  const allHomeCoords = new Map<string, string>();
  const routeLengths = new Set<number>();

  for (const seat of board.seats) {
    if (seat.yardSlots.length !== 4) {
      errors.push(`Seat ${seat.id} does not have 4 yard slots`);
    }
    if (seat.startTrackIndex < 0 || seat.startTrackIndex >= board.sharedTrackLength) {
      errors.push(`Invalid startTrackIndex on ${seat.id}`);
    }
    if (!board.sharedTrack[seat.startTrackIndex]?.safe) {
      errors.push(`Start cell for ${seat.color} is not marked safe`);
    }
    if (seat.homeEntryTrackIndex < 0 || seat.homeEntryTrackIndex >= board.sharedTrackLength) {
      errors.push(`Invalid homeEntryTrackIndex on ${seat.id}`);
    }
    if (seat.homeLane.length !== board.homeLaneLength) {
      errors.push(`Seat ${seat.color} homeLane length !== ${board.homeLaneLength}`);
    }
    for (const laneCell of [...seat.homeLane, seat.finishCell]) {
      const k = `${laneCell.coord[0]},${laneCell.coord[1]}`;
      if (seenSharedCoords.has(k)) {
        errors.push(`Home cell ${laneCell.id} collides with shared track`);
      }
      if (allHomeCoords.has(k)) {
        errors.push(`Home cell ${laneCell.id} collides with opponent ${allHomeCoords.get(k)}`);
      }
      allHomeCoords.set(k, seat.color);
    }

    const sharedStepsToEntry =
      ((seat.homeEntryTrackIndex - seat.startTrackIndex + board.sharedTrackLength) %
        board.sharedTrackLength) +
      1;
    routeLengths.add(sharedStepsToEntry + seat.homeLane.length + 1);
  }

  if (routeLengths.size !== 1) {
    errors.push(`Unequal route lengths across seats: ${[...routeLengths].join(', ')}`);
  }

  return Object.freeze({
    boardId: board.id,
    valid: errors.length === 0,
    sharedTrackLength: board.sharedTrackLength,
    safeSquareCount: board.safeCellIds.length,
    seatCount: board.seats.length,
    routeLength: [...routeLengths][0] ?? 0,
    errors: Object.freeze(errors)
  });
}
