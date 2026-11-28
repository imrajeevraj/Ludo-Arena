import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import {
  CLOCKWISE_COLORS,
  getHomeEntryDisplayCells,
  isDisplaySafeCell,
  isDisplayStarCell,
  isDisplayStartSafeCell,
  toDisplayCoord
} from '../../core/engine/board-geometry';
import { COMMON_PATH, GameEngine, SAFE_SQUARES } from '../../core/engine/game-engine';
import { LudoBoardComponent } from './ludo-board.component';

describe('P05.5 — Canonical Board Geometry, 8 Safe Squares (REC-017) & Home-Entry Arrow Reconciliation (REC-030)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('REC-017: reconciles all 8 SAFE_SQUARES (4 white stars + 4 colored starts) across all 4 orientations in visuals, ARIA labels, and Rules', () => {
    const engine = new GameEngine();
    expect(SAFE_SQUARES.size).toBe(8);

    for (const anchor of CLOCKWISE_COLORS) {
      const displaySafeSet = new Set<string>();
      for (const safeKey of SAFE_SQUARES) {
        const [er, ec] = safeKey.split(',').map(Number);
        const [dr, dc] = toDisplayCoord(anchor, er, ec);
        displaySafeSet.add(`${dr},${dc}`);
        expect(isDisplaySafeCell(dr, dc)).toBe(true);
        expect(isDisplayStarCell(dr, dc) !== isDisplayStartSafeCell(dr, dc)).toBe(true);
      }
      expect(displaySafeSet.size).toBe(8);

      // Verify every colour's start square (pos 0) lands on a protected start-safe square
      for (const color of CLOCKWISE_COLORS) {
        const startCoord = engine.getCoordinate(color, 0)!;
        expect(SAFE_SQUARES.has(`${startCoord[0]},${startCoord[1]}`)).toBe(true);
        const [sdr, sdc] = toDisplayCoord(anchor, startCoord[0], startCoord[1]);
        expect(isDisplayStartSafeCell(sdr, sdc)).toBe(true);
      }
    }

    // Mount live board and verify rendered SVG markers & ARIA labels for both star and start safe squares
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setup(0);
    app.setPlayerCount(4);
    app.startGame();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const boardEl = host.querySelector('.board')!;
    expect(boardEl.getAttribute('role')).toBe('group');
    expect(boardEl.querySelectorAll('.cell-star')).toHaveLength(4);
    expect(boardEl.querySelectorAll('.cell-safe-start')).toHaveLength(4);

    const boardComp = fixture.debugElement.query(By.directive(LudoBoardComponent))
      .componentInstance as LudoBoardComponent;
    expect(boardComp.cellLabel(13, 6)).toContain('Safe red start square');
    expect(boardComp.cellLabel(8, 2)).toBe('Safe star square');

    // Rules guide explicitly discloses both 4 star squares and 4 colored start squares
    app.openRules();
    fixture.detectChanges();
    const rulesText = host.querySelector('.rules-list')?.textContent ?? '';
    expect(rulesText).toContain('4 white star squares');
    expect(rulesText).toContain('4 colored start squares');
  });

  it('REC-030: aligns all 4 visual home-entry arrows with canonical pos 51 -> pos 52 turn-in squares while preserving 57-step finish', () => {
    const engine = new GameEngine();
    expect(COMMON_PATH).toHaveLength(52);

    for (const anchor of CLOCKWISE_COLORS) {
      const entryCells = getHomeEntryDisplayCells(anchor);
      expect(entryCells).toHaveLength(4);

      for (const entry of entryCells) {
        // Authoritative engine pos 51 is the exact outer square before entering home lane pos 52
        const pos51Engine = engine.getCoordinate(entry.color, 51)!;
        const pos52Engine = engine.getCoordinate(entry.color, 52)!;
        const pos57Engine = engine.getCoordinate(entry.color, 57)!;

        const [d51r, d51c] = toDisplayCoord(anchor, pos51Engine[0], pos51Engine[1]);
        const [d52r, d52c] = toDisplayCoord(anchor, pos52Engine[0], pos52Engine[1]);
        const [d57r, d57c] = toDisplayCoord(anchor, pos57Engine[0], pos57Engine[1]);

        expect([entry.row, entry.col]).toEqual([d51r, d51c]);
        expect([entry.targetLaneRow, entry.targetLaneCol]).toEqual([d52r, d52c]);
        // Final finishing position 57 lands strictly inside the 3x3 center Home zone
        expect(d57r).toBeGreaterThanOrEqual(6);
        expect(d57r).toBeLessThanOrEqual(8);
        expect(d57c).toBeGreaterThanOrEqual(6);
        expect(d57c).toBeLessThanOrEqual(8);
      }
    }

    // Verify rendered entry arrows and token numbering on live board
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.engine.players[0].tokens = [51, -1, -1, -1];
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.entry-arrow')).toHaveLength(4);
    const boardComp = fixture.debugElement.query(By.directive(LudoBoardComponent))
      .componentInstance as LudoBoardComponent;
    expect(boardComp.cellLabel(6, 0)).toContain('Home-lane entry square');
    expect(boardComp.legalMoveOptions()[0].shortLabel).toContain('Home Lane');
  });
});
