import { describe, expect, it } from 'vitest';
import {
  CLOCKWISE_COLORS,
  cellOverlayTransform,
  computeCellCenter,
  computeStackTokenLayout,
  getColorAtClockwiseOffset,
  getPlayerYardSlotDisplayCoord,
  getQuadrantSlotForColor,
  isDisplayCenterCell,
  isDisplayHomeLaneCell,
  isDisplayQuadrantCell,
  isDisplayStarCell,
  toDisplayCoord,
  toEngineCoord
} from './board-geometry';

describe('P04.6 & P04.7 — Board Geometry, Orientation Projection & Stacked Token Layout', () => {
  it('inverts toDisplayCoord and toEngineCoord losslessly across all 4 board orientations and all 225 cells', () => {
    for (const anchor of CLOCKWISE_COLORS) {
      for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
          const [dr, dc] = toDisplayCoord(anchor, r, c);
          const [er, ec] = toEngineCoord(anchor, dr, dc);
          expect(er).toBe(r);
          expect(ec).toBe(c);
        }
      }
      expect(getColorAtClockwiseOffset(anchor, 0)).toBe(anchor);
      expect(getQuadrantSlotForColor(anchor, anchor)).toBe('bottom-left');
      for (const color of CLOCKWISE_COLORS) {
        const [yr, yc] = getPlayerYardSlotDisplayCoord(anchor, color, 2);
        expect(yr).toBeGreaterThan(0);
        expect(yc).toBeGreaterThan(0);
      }
    }
  });

  it('computes accurate GPU overlay transforms, cell centers, board regions, and deterministic 1..16 token stack layouts', () => {
    expect(cellOverlayTransform(6, 1)).toBe('translate3d(100.000%, 600.000%, 0)');

    const center = computeCellCenter(7, 7, { width: 450, height: 450 });
    expect(center.xPx).toBeCloseTo(225, 4);
    expect(center.yPx).toBeCloseTo(225, 4);
    expect(center.cellSizePx).toBeCloseTo(30, 4);

    expect(isDisplayQuadrantCell(0, 0)).toBe(true);
    expect(isDisplayQuadrantCell(7, 7)).toBe(false);
    expect(isDisplayCenterCell(7, 7)).toBe(true);
    expect(isDisplayStarCell(8, 2)).toBe(true);
    expect(isDisplayHomeLaneCell(7, 3)).toBe(true);

    // Deterministic stack layout for 1, 2, 3, 4, 6, and 16 tokens on the same safe square
    for (const count of [1, 2, 3, 4, 6, 16]) {
      const seenOffsets = new Set<string>();
      for (let idx = 0; idx < count; idx++) {
        const layout = computeStackTokenLayout(idx, count);
        expect(layout.scale).toBeGreaterThan(0.5);
        expect(layout.scale).toBeLessThanOrEqual(1);
        seenOffsets.add(`${layout.offsetX}|${layout.offsetY}`);
      }
      expect(seenOffsets.size).toBe(count);
    }
  });
});
