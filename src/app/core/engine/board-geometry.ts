import { boardRoute, RulesetVersion } from './board-routes';
import { BoardBounds, CellCenter } from '../models/animation.models';
import { PlayerColor } from '../models/game.models';

/**
 * Single authoritative board geometry and display-coordinate utility (`P04.6`, `P04.7`).
 * Consolidates previously duplicated coordinate projections from `App`, `LudoBoardComponent`,
 * and `TokenAnimationService` into one pure, zero-allocation module.
 */

export const CLOCKWISE_COLORS: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

export type QuadrantSlot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export const COLOR_HEX: Readonly<Record<PlayerColor, string>> = {
  green: '#0f8c08',
  yellow: '#ffdf00',
  blue: '#1598eb',
  red: '#ef0808',
  purple: '#9333ea',
  orange: '#ea580c',
  pink: '#db2777',
  teal: '#0d9488'
};

export const PIN_PALETTE: Readonly<
  Record<PlayerColor, { readonly light: string; readonly mid: string; readonly dark: string; readonly ring: string }>
> = {
  green: { light: '#4ade80', mid: '#0f8c08', dark: '#064e03', ring: '#0b6a06' },
  yellow: { light: '#fef08a', mid: '#facc15', dark: '#a16207', ring: '#b47d04' },
  red: { light: '#ff6b6b', mid: '#e60a0a', dark: '#7f0000', ring: '#990606' },
  blue: { light: '#7dd3fc', mid: '#1598eb', dark: '#075985', ring: '#0d6cab' },
  purple: { light: '#d8b4fe', mid: '#9333ea', dark: '#581c87', ring: '#6b21a8' },
  orange: { light: '#fdba74', mid: '#ea580c', dark: '#7c2d12', ring: '#9a3412' },
  pink: { light: '#f9a8d4', mid: '#db2777', dark: '#831843', ring: '#9d174d' },
  teal: { light: '#5eead4', mid: '#0d9488', dark: '#134e4a', ring: '#115e59' }
};

export const QUADRANT_YARD_CENTERS: Readonly<Record<QuadrantSlot, readonly [number, number][]>> = {
  'top-left': [
    [1.42, 1.42],
    [1.42, 3.58],
    [3.58, 1.42],
    [3.58, 3.58]
  ],
  'top-right': [
    [1.42, 10.42],
    [1.42, 12.58],
    [3.58, 10.42],
    [3.58, 12.58]
  ],
  'bottom-left': [
    [10.42, 1.42],
    [10.42, 3.58],
    [12.58, 1.42],
    [12.58, 3.58]
  ],
  'bottom-right': [
    [10.42, 10.42],
    [10.42, 12.58],
    [12.58, 10.42],
    [12.58, 12.58]
  ]
};

/**
 * Projects canonical engine coordinates (0..14, 0..14) into oriented display coordinates
 * anchoring `bottomLeftColor` at the bottom-left quadrant.
 */
export function toDisplayCoord(
  bottomLeftColor: PlayerColor,
  engineRow: number,
  engineCol: number
): [number, number] {
  switch (bottomLeftColor) {
    case 'red':
      return [14 - engineCol, engineRow]; // 90deg CCW
    case 'green':
      return [14 - engineRow, 14 - engineCol]; // 180deg
    case 'yellow':
      return [engineCol, 14 - engineRow]; // 90deg CW
    default:
      return [engineRow, engineCol]; // 0deg
  }
}

/**
 * Inverse projection from display coordinates back to canonical engine coordinates.
 */
export function toEngineCoord(
  bottomLeftColor: PlayerColor,
  displayRow: number,
  displayCol: number
): [number, number] {
  switch (bottomLeftColor) {
    case 'red':
      return [displayCol, 14 - displayRow];
    case 'green':
      return [14 - displayRow, 14 - displayCol];
    case 'yellow':
      return [14 - displayCol, displayRow];
    default:
      return [displayRow, displayCol];
  }
}

export function getColorAtClockwiseOffset(bottomLeftColor: PlayerColor, offset: number): PlayerColor {
  const baseIdx = Math.max(0, CLOCKWISE_COLORS.indexOf(bottomLeftColor));
  return CLOCKWISE_COLORS[(baseIdx + offset) % 4];
}

export function getQuadrantSlotForColor(
  bottomLeftColor: PlayerColor,
  color: PlayerColor
): QuadrantSlot {
  const baseIdx = Math.max(0, CLOCKWISE_COLORS.indexOf(bottomLeftColor));
  const offset = (CLOCKWISE_COLORS.indexOf(color) - baseIdx + 4) % 4;
  if (offset === 0) return 'bottom-left';
  if (offset === 1) return 'top-left';
  if (offset === 2) return 'top-right';
  return 'bottom-right';
}

export function getYardSlotDisplayCoord(
  quadrantSlot: QuadrantSlot,
  slotIndex: number
): [number, number] {
  const slots = QUADRANT_YARD_CENTERS[quadrantSlot];
  const coord = slots[((slotIndex % 4) + 4) % 4] ?? slots[0];
  return [coord[0], coord[1]];
}

export function getPlayerYardSlotDisplayCoord(
  bottomLeftColor: PlayerColor,
  color: PlayerColor,
  slotIndex: number
): [number, number] {
  return getYardSlotDisplayCoord(getQuadrantSlotForColor(bottomLeftColor, color), slotIndex);
}

/**
 * Computes percentage and pixel cell center for any logical or fractional display cell coordinate.
 */
export function computeCellCenter(
  row: number,
  column: number,
  boardBounds: BoardBounds = { width: 540, height: 540 }
): CellCenter {
  const safeWidth = Math.max(15, boardBounds.width);
  const safeHeight = Math.max(15, boardBounds.height);
  const xPercent = ((column + 0.5) / 15) * 100;
  const yPercent = ((row + 0.5) / 15) * 100;
  return {
    row,
    col: column,
    xPercent,
    yPercent,
    xPx: (xPercent / 100) * safeWidth,
    yPx: (yPercent / 100) * safeHeight,
    cellSizePx: safeWidth / 15
  };
}

/**
 * Returns a GPU compositor transform positioning an overlay element of size `6.6667% × 6.6667%` (1/15 board)
 * centered on `(displayRow, displayCol)` without mutating layout properties `left` / `top` (`P04.6`).
 * Since element width = 100% / 15 of board, translate3d(displayCol * 100%, displayRow * 100%, 0)
 * places its top-left at cell (displayRow, displayCol) with zero layout reflow.
 */
export function cellOverlayTransform(displayRow: number, displayCol: number): string {
  return `translate3d(${(displayCol * 100).toFixed(3)}%, ${(displayRow * 100).toFixed(3)}%, 0)`;
}

export function isDisplayQuadrantCell(row: number, col: number): boolean {
  return (row < 6 || row > 8) && (col < 6 || col > 8);
}

export function isDisplayCenterCell(row: number, col: number): boolean {
  return row >= 6 && row <= 8 && col >= 6 && col <= 8;
}

export function isDisplayStarCell(row: number, col: number): boolean {
  return (
    (row === 8 && col === 2) ||
    (row === 2 && col === 6) ||
    (row === 6 && col === 12) ||
    (row === 12 && col === 8)
  );
}

/**
 * Colored player start squares in display coordinates (`REC-017`).
 * Across all 4 board orientations, these 4 coordinates map 1:1 to `COMMON_PATH[0, 13, 26, 39]`
 * which are protected safe squares in `SAFE_SQUARES`.
 */
export function isDisplayStartSafeCell(row: number, col: number): boolean {
  return (
    (row === 6 && col === 1) ||
    (row === 1 && col === 8) ||
    (row === 8 && col === 13) ||
    (row === 13 && col === 6)
  );
}

/**
 * Returns true for all 8 canonical `SAFE_SQUARES` in display space (4 white stars + 4 colored start squares).
 */
export function isDisplaySafeCell(row: number, col: number): boolean {
  return isDisplayStarCell(row, col) || isDisplayStartSafeCell(row, col);
}

export interface HomeEntryDisplayDescriptor {
  readonly color: PlayerColor;
  readonly row: number;
  readonly col: number;
  readonly targetLaneRow: number;
  readonly targetLaneCol: number;
  readonly directionClass:
    | 'arrow-dir-down' | 'arrow-dir-up' | 'arrow-dir-left' | 'arrow-dir-right'
    | 'arrow-dir-down-right'
    | 'arrow-dir-down-left'
    | 'arrow-dir-up-left'
    | 'arrow-dir-up-right';
}

/** Projects the actual last shared cell and first home cell for the active ruleset. */
export function getHomeEntryDisplayCells(
  bottomLeftColor: PlayerColor, ruleset?: RulesetVersion
): readonly HomeEntryDisplayDescriptor[] {
  const route = boardRoute(ruleset);
  return CLOCKWISE_COLORS.map(color => {
    const [row, col] = toDisplayCoord(bottomLeftColor, ...route.coordinates[color][route.homeStart - 1]);
    const [targetLaneRow, targetLaneCol] = toDisplayCoord(bottomLeftColor, ...route.coordinates[color][route.homeStart]);
    const vertical = targetLaneRow > row ? 'down' : targetLaneRow < row ? 'up' : '';
    const horizontal = targetLaneCol > col ? 'right' : targetLaneCol < col ? 'left' : '';
    const direction = vertical && horizontal ? `${vertical}-${horizontal}` as const : vertical || horizontal;
    return { color, row, col, targetLaneRow, targetLaneCol,
      directionClass: `arrow-dir-${direction}` as HomeEntryDisplayDescriptor['directionClass'] };
  });
}

export function isDisplayHomeLaneCell(row: number, col: number): boolean {
  return (
    (row === 7 && col >= 1 && col <= 5) ||
    (col === 7 && row >= 1 && row <= 5) ||
    (row === 7 && col >= 9 && col <= 13) ||
    (col === 7 && row >= 9 && row <= 13)
  );
}

export interface StackTokenLayout {
  readonly offsetX: string;
  readonly offsetY: string;
  readonly scale: number;
}

/**
 * Deterministic stacked-token positioning supporting 1..16 legal tokens occupying the same square (`P04.7`).
 * Under canonical Ludo rules, up to 16 tokens (4 players × 4 tokens) can legally share a safe square.
 */
export function computeStackTokenLayout(stackIndex: number, stackCount: number): StackTokenLayout {
  if (stackCount <= 1) {
    return { offsetX: '0px', offsetY: '0px', scale: 1 };
  }
  if (stackCount === 2) {
    const x = stackIndex % 2 === 0 ? -5 : 5;
    return { offsetX: `${x}px`, offsetY: '0px', scale: 0.88 };
  }
  if (stackCount === 3) {
    const xs = [-6, 0, 6];
    const ys = [2, -3, 2];
    const i = stackIndex % 3;
    return { offsetX: `${xs[i]}px`, offsetY: `${ys[i]}px`, scale: 0.80 };
  }
  if (stackCount === 4) {
    const xs = [-6, 6, -6, 6];
    const ys = [-3, -3, 4, 4];
    const i = stackIndex % 4;
    return { offsetX: `${xs[i]}px`, offsetY: `${ys[i]}px`, scale: 0.78 };
  }
  // 5..32 tokens on a safe square: deterministic multi-row fan keeping every token distinct
  const cols = stackCount <= 6 ? 3 : stackCount <= 16 ? 4 : 6;
  const rows = Math.ceil(stackCount / cols);
  const col = stackIndex % cols;
  const row = Math.floor(stackIndex / cols);
  const x = (col - (cols - 1) / 2) * (stackCount <= 16 ? 5.2 : 3.8);
  const y = (row - (rows - 1) / 2) * (stackCount <= 16 ? 4.6 : 3.4);
  return {
    offsetX: `${x.toFixed(1)}px`,
    offsetY: `${y.toFixed(1)}px`,
    scale: stackCount <= 8 ? 0.68 : stackCount <= 16 ? 0.58 : 0.48
  };
}
