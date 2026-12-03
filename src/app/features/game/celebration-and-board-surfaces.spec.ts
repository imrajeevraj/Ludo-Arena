import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompletedMatch } from '../../core/career/career.models';
import { GameEngine } from '../../core/engine/game-engine';
import type { Player } from '../../core/models/game.models';
import { resolvePlayerRankDescriptor } from '../../core/models/rank-emblem.models';
import { emptySeatMetrics } from '../../core/models/session.models';
import { BoardCellComponent } from './board-cell.component';
import { LudoBoardComponent } from './ludo-board.component';
import { PlayerPanelComponent } from './player-panel.component';
import { RadialBoardComponent } from './radial-board.component';
import { RankAnnouncementBannerComponent } from './rank-announcement-banner.component';
import { WinnerCelebrationComponent } from './winner-celebration.component';

describe('RankAnnouncementBannerComponent', () => {
  it('renders nothing when celebration is null and renders full gold confetti + crown when rank 1 finishes', () => {
    const fixture = TestBed.createComponent(RankAnnouncementBannerComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.rank-banner-stage')).toBeNull();

    const winner: Player = {
      id: 1,
      name: 'Aria',
      color: 'red',
      type: 'human',
      tokens: [56, 56, 56, 56],
      finished: 4,
      captured: 2
    };
    const goldDesc = resolvePlayerRankDescriptor(winner, [1], false, 4)!;
    let dismissed = 0;
    fixture.componentInstance.dismiss.subscribe(() => {
      dismissed++;
    });

    fixture.componentRef.setInput('celebration', {
      id: 101,
      playerId: 1,
      playerName: 'Aria',
      color: 'red',
      descriptor: goldDesc
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const stage = root.querySelector('.rank-banner-stage')!;
    expect(stage.classList.contains('tier-gold')).toBe(true);
    expect(stage.classList.contains('accent-red')).toBe(true);
    expect(root.querySelectorAll('.confetti-piece')).toHaveLength(8);
    expect(root.querySelector('.banner-crown')).not.toBeNull();
    expect(root.querySelector('.banner-heading')?.textContent).toContain('FIRST PLACE');
    expect(root.querySelector('.banner-sub')?.textContent).toContain('ARIA WINS!');

    root.querySelector<HTMLButtonElement>('.banner-dismiss')!.click();
    expect(dismissed).toBe(1);
  });

  it('renders silver, bronze, finisher, and defeated tiers without gold-only confetti or crown', () => {
    const fixture = TestBed.createComponent(RankAnnouncementBannerComponent);
    const players: Player[] = [
      { id: 1, name: 'P1', color: 'red', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
      { id: 2, name: 'P2', color: 'green', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
      { id: 3, name: 'P3', color: 'yellow', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
      { id: 4, name: 'P4', color: 'blue', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
      { id: 5, name: 'P5', color: 'purple', type: 'human', tokens: [12, -1, -1, -1], finished: 0, captured: 0 }
    ];
    const ranking = [1, 2, 3, 4];

    for (const [player, expectedTier] of [
      [players[1], 'tier-silver'],
      [players[2], 'tier-bronze'],
      [players[3], 'tier-finisher'],
      [players[4], 'tier-defeated']
    ] as const) {
      const desc = resolvePlayerRankDescriptor(player, ranking, true, 6)!;
      fixture.componentRef.setInput('celebration', {
        id: player.id,
        playerId: player.id,
        playerName: player.name,
        color: player.color,
        descriptor: desc
      });
      fixture.detectChanges();

      const stage = fixture.nativeElement.querySelector('.rank-banner-stage') as HTMLElement;
      expect(stage.classList.contains(expectedTier)).toBe(true);
      expect(fixture.nativeElement.querySelector('.confetti-burst')).toBeNull();
      expect(fixture.nativeElement.querySelector('.banner-crown')).toBeNull();
    }
  });
});

describe('WinnerCelebrationComponent — Podium, Career Unlocks, Details & Actions', () => {
  it('renders 4-player podium, duration, career XP/unlocks, expandable details, and emits all dialog actions', () => {
    const fixture = TestBed.createComponent(WinnerCelebrationComponent);
    const players: Player[] = [
      { id: 1, name: 'Nova', color: 'red', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 3 },
      { id: 2, name: 'Vega', color: 'green', type: 'computer', tokens: [56, 56, 56, 56], finished: 4, captured: 1 },
      { id: 3, name: 'Sol', color: 'yellow', type: 'computer', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
      { id: 4, name: 'Orion', color: 'blue', type: 'computer', tokens: [20, 12, -1, -1], finished: 0, captured: 0 }
    ];
    const careerRecord: CompletedMatch = {
      id: 'sess-winner-spec-01',
      completedAt: 1000,
      edition: 'personal',
      ruleset: 'traditional-v2',
      mode: 'classic',
      opponents: 'hard',
      rolls: 84,
      seats: [
        {
          rank: 1,
          color: 'red',
          type: 'human',
          profileId: 'profile-00000000-0000-4000-8000-000000000001',
          captures: 3,
          finishes: 4,
          xp: 76,
          unlocks: ['first-victory', 'safe-victory']
        },
        { rank: 2, color: 'green', type: 'computer', profileId: null, captures: 1, finishes: 4, xp: 0, unlocks: [] },
        { rank: 3, color: 'yellow', type: 'computer', profileId: null, captures: 0, finishes: 4, xp: 0, unlocks: [] },
        { rank: 4, color: 'blue', type: 'computer', profileId: null, captures: 0, finishes: 0, xp: 0, unlocks: [] }
      ]
    };

    const events: string[] = [];
    fixture.componentInstance.dismissOverlay.subscribe(() => events.push('dismiss'));
    fixture.componentInstance.retryCareer.subscribe(() => events.push('retry'));
    fixture.componentInstance.playAgain.subscribe(() => events.push('playAgain'));
    fixture.componentInstance.newSetup.subscribe(() => events.push('newSetup'));
    fixture.componentInstance.returnHome.subscribe(() => events.push('returnHome'));

    fixture.componentRef.setInput('players', players);
    fixture.componentRef.setInput('ranking', [1, 2, 3]);
    fixture.componentRef.setInput('stats', { totalRolls: 84, totalMoves: 62, totalCaptures: 4, totalSixes: 15 });
    fixture.componentRef.setInput('accounting', [
      { ...emptySeatMetrics(), rolls: 24, manual: 14, automatic: 6, sixes: 5 },
      { ...emptySeatMetrics(), rolls: 22, computer: 18, sixes: 4 },
      { ...emptySeatMetrics(), rolls: 20, computer: 16, sixes: 4 },
      { ...emptySeatMetrics(), rolls: 18, computer: 8, sixes: 2 }
    ]);
    fixture.componentRef.setInput('careerRecord', careerRecord);
    fixture.componentRef.setInput('durationMs', 125_000);
    fixture.componentRef.setInput('careerStatus', 'Checkpoint pending retry');
    fixture.componentRef.setInput('careerRetry', true);
    fixture.componentRef.setInput('careerPending', false);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.winnerColor()).toBe('red');
    expect(root.querySelector('.duration-chip')?.textContent).toContain('2:05');
    expect(root.querySelector('.col-gold .podium-name')?.textContent).toBe('Nova');
    expect(root.querySelector('.col-silver .podium-name')?.textContent).toBe('Vega');
    expect(root.querySelector('.col-bronze .podium-name')?.textContent).toBe('Sol');
    expect(root.querySelector('.xp-pill')?.textContent).toContain('+76 XP');
    expect(root.querySelector('.unlock-row')?.textContent).toContain('First Victory');
    expect(root.querySelector('.career-status')?.textContent).toContain('Checkpoint pending retry');
    expect(root.querySelector('.detail-row')).toBeNull();

    const detailsBtn = root.querySelector<HTMLButtonElement>('.details-button')!;
    detailsBtn.click();
    fixture.detectChanges();
    expect(detailsBtn.textContent).toContain('HIDE DETAILS');
    expect(root.querySelectorAll('.detail-row')).toHaveLength(4);
    expect(root.querySelector('.detail-row')?.textContent).toContain('Sixes rolled: 5');

    root.querySelector<HTMLButtonElement>('.winner-close')!.click();
    root.querySelector<HTMLButtonElement>('.winner-actions .span-full')!.click();
    root.querySelector<HTMLButtonElement>('.winner-actions .primary-button')!.click();
    Array.from(root.querySelectorAll<HTMLButtonElement>('.winner-actions .secondary-button'))
      .find(btn => btn.textContent?.includes('NEW GAME'))!
      .click();
    root.querySelector<HTMLButtonElement>('.winner-actions .tertiary-button')!.click();

    expect(events).toEqual(['dismiss', 'retry', 'playAgain', 'newSetup', 'returnHome']);

    // Verify fallback branches when players/duration are empty
    fixture.componentRef.setInput('players', []);
    fixture.componentRef.setInput('ranking', []);
    fixture.componentRef.setInput('durationMs', 0);
    fixture.detectChanges();
    expect(fixture.componentInstance.winnerName()).toBe('Player');
    expect(fixture.componentInstance.winnerColor()).toBe('red');
    expect(fixture.componentInstance.formattedDuration()).toBeNull();
    expect(fixture.componentInstance.firstPlace()).toBeNull();
    expect(fixture.componentInstance.secondPlace()).toBeNull();
    expect(fixture.componentInstance.thirdPlace()).toBeNull();
  });
});

describe('LudoBoardComponent & RadialBoardComponent — ResizeObserver, Pod Spacers & Radial Interactions', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it('tracks ResizeObserver updates via RAF, renders 2-player spacers, and emits panel/cell actions', () => {
    let observerCallback: ResizeObserverCallback | null = null;
    const disconnectSpy = vi.fn();
    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observerCallback = cb;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        disconnectSpy();
      }
    } as unknown as typeof ResizeObserver;

    const rafCallbacks: FrameRequestCallback[] = [];
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });

    try {
      const engine = new GameEngine(3, true, 'traditional-v2');
      engine.start([
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ]);
      const finish = engine.route.finish;
      engine.players[0].tokens = [-1, engine.route.homeStart, finish - 2, 7];
      engine.players[1].tokens = [19, -1, -1, -1];
      engine.dice = 2;
      engine.phase = 'SELECTING_TOKEN';

      const fixture = TestBed.createComponent(LudoBoardComponent);
      const rolls: number[] = [];
      const selected: number[] = [];
      fixture.componentInstance.rollRequest.subscribe(id => rolls.push(id));
      fixture.componentInstance.tokenSelect.subscribe(idx => selected.push(idx));

      fixture.componentRef.setInput('engine', engine);
      fixture.componentRef.setInput('validTokens', [1, 2, 3]);
      fixture.componentRef.setInput('movingToken', { playerId: 2, token: 0, color: 'yellow', row: 0, col: 8 });
      fixture.detectChanges();

      // 2-player match renders top-left and bottom-right spacers while rendering top-right (Yellow) and bottom-left (Red)
      expect(fixture.nativeElement.querySelectorAll('.pod-spacer')).toHaveLength(2);
      const options = fixture.componentInstance.legalMoveOptions();
      expect(options.map(o => o.shortLabel)).toEqual([
        'Token 2 · Home Lane',
        'Token 3 · Finish Home!',
        'Token 4 · Step +2'
      ]);

      // Trigger ResizeObserver twice before flushing RAF to exercise RAF cancellation + bounds commit
      expect(observerCallback).not.toBeNull();
      observerCallback!(
        [{ contentRect: { width: 0, height: 0 } } as ResizeObserverEntry],
        {} as ResizeObserver
      );
      observerCallback!(
        [{ contentRect: { width: 420, height: 420 } } as ResizeObserverEntry],
        {} as ResizeObserver
      );
      observerCallback!(
        [{ contentRect: { width: 480, height: 480 } } as ResizeObserverEntry],
        {} as ResizeObserver
      );
      expect(cancelRafSpy).toHaveBeenCalled();
      rafCallbacks[rafCallbacks.length - 1](16);
      expect(fixture.componentInstance.boardBounds()).toEqual({ width: 480, height: 480 });
      expect(fixture.componentInstance.getCellCenter(7, 7)).toMatchObject({
        xPx: 240,
        yPx: 240,
        cellSizePx: 32
      });

      // Exercise cell selection & 4-player pod roll emissions
      const [dr, dc] = fixture.componentInstance.toDisplay(
        ...engine.getCoordinate('red', engine.route.homeStart)!
      );
      const cells = fixture.debugElement.queryAll(By.directive(BoardCellComponent));
      cells[dr * 15 + dc].componentInstance.cellClick.emit();
      expect(selected).toEqual([1]);

      const engine4 = new GameEngine(3, true, 'traditional-v2');
      engine4.start([
        { id: 1, name: 'R', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'G', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'Y', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 4, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ]);
      fixture.componentRef.setInput('engine', engine4);
      fixture.componentRef.setInput('revision', 2);
      fixture.detectChanges();

      const panels = fixture.debugElement.queryAll(By.directive(PlayerPanelComponent));
      expect(panels).toHaveLength(4);
      panels.forEach((p, idx) => p.componentInstance.roll.emit(idx + 1));
      expect(rolls).toHaveLength(4);

      fixture.destroy();
      expect(disconnectSpy).toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      cancelRafSpy.mockRestore();
    }
  });

  it('renders 6-player and 8-player RadialBoardComponent, selects radial cells/tokens, and toggles roster', () => {
    const engine = new GameEngine(3, true, 'traditional-v2');
    engine.start(
      [
        { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 4, name: 'Blue', color: 'blue', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 5, name: 'Purple', color: 'purple', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
        { id: 6, name: 'Orange', color: 'orange', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
      ],
      'hexagonal-arena'
    );
    const hexFinish = engine.route.finish;
    engine.players[0].tokens = [0, engine.route.homeStart, -1, -1];
    engine.players[1].tokens = [hexFinish, hexFinish, hexFinish, hexFinish];
    engine.players[1].finished = 4;
    engine.ranking = [2];
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    const fixture = TestBed.createComponent(RadialBoardComponent);
    const selected: number[] = [];
    const rolls: number[] = [];
    fixture.componentInstance.tokenSelect.subscribe(t => selected.push(t));
    fixture.componentInstance.rollRequest.subscribe(id => rolls.push(id));

    fixture.componentRef.setInput('engine', engine);
    fixture.componentRef.setInput('boardId', 'hexagonal-arena');
    fixture.componentRef.setInput('validTokens', [0, 1]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.radial-field')?.getAttribute('aria-label')).toBe('Hexagonal Arena board');
    expect(root.querySelectorAll('.yard-rank-emblem')).toHaveLength(1);

    // Click selectable shared cell and home-lane cell
    const selectableRects = root.querySelectorAll<SVGRectElement>('.selectable-cell');
    expect(selectableRects.length).toBeGreaterThanOrEqual(2);
    selectableRects[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selected.length).toBe(1);

    // Click move-choice button and toggle roster
    root.querySelector<HTMLButtonElement>('.move-choice')!.click();
    expect(selected.length).toBe(2);

    const toggle = root.querySelector<HTMLButtonElement>('.roster-toggle')!;
    expect(toggle.textContent).toContain('Show roster');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.textContent).toContain('Hide roster');

    // Switch to WAITING_FOR_ROLL and roll central dice
    engine.phase = 'WAITING_FOR_ROLL';
    fixture.componentRef.setInput('revision', 2);
    fixture.detectChanges();
    expect(fixture.componentInstance.artworkComputations).toBe(1);
    expect(root.querySelector('.token-ground-shadow')).not.toBeNull();
    expect(root.querySelector('.token-svg ellipse[cx="18"][cy]')).toBeNull();
    const diceShadow = root.querySelector<HTMLElement>('.central-dice .dice-ground-shadow')!;
    expect(diceShadow.style.transform).toContain('translate3d(');
    expect(diceShadow.style.filter).toBe('');
    root.querySelector<HTMLButtonElement>('.central-dice .dice-3d-stage')!.click();
    expect(rolls).toEqual([1]);
  });
});
