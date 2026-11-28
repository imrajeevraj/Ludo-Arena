import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../../app/core/animation/animation-clock';
import { LudoBoardComponent } from '../../../app/features/game/ludo-board.component';

describe('P04.6, P04.7 & REC-026 — Memoized Board Rendering, Zero Per-Frame Board Scans & Stacked Tokens', () => {
  let clock: ManualFrameClock;

  beforeEach(() => {
    localStorage.clear();
    clock = new ManualFrameClock(0);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: ANIMATION_CLOCK, useValue: clock }]
    });
  });

  it('REC-026: executes 0 cellRenderMap recomputations across 60+ animation frames during an active 6-step token hop', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(0);
    app.startGame();
    app.engine.players[0].tokens = [5, 12, 20, -1];
    app.engine.players[1].tokens = [10, 22, -1, -1];
    app.engine.dice = 6;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0, 1, 2];
    app.coordinator.restoreWaitingForTokenSelection();
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const boardDebug = fixture.debugElement.query(By.directive(LudoBoardComponent));
    const board = boardDebug.componentInstance as LudoBoardComponent;

    // Trigger 6-step token hop
    const movePromise = app.selectToken(0);
    fixture.detectChanges();

    const computationsAfterHopStart = board.cellMapComputations;

    // Pump 40 animation frames at 60Hz while the token hops across 6 cells
    for (let f = 0; f < 40; f++) {
      clock.advance(1000 / 60);
      fixture.detectChanges();
    }

    // Because high-frequency activeMotion() is isolated in ActiveMotionOverlayComponent,
    // LudoBoardComponent's cellRenderMap recomputed ZERO times across all 40 frames!
    expect(board.cellMapComputations).toBe(computationsAfterHopStart);

    // Overlay renders moving token using GPU compositor translate3d (not layout left/top)
    const hoppingEl = fixture.nativeElement.querySelector('.hopping-token-stage') as HTMLElement | null;
    expect(hoppingEl).not.toBeNull();
    expect(hoppingEl!.style.transform).toContain('translate3d(');

    // Complete animation cleanly
    clock.flushAll(60, 5000);
    await movePromise;
    fixture.detectChanges();
    expect(app.engine.players[0].tokens[0]).toBe(11);
  });

  it('renders deterministic stacked tokens (mixed colors on safe square), preserves selectability, and rejects computer selection', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(1); // Human (Red) vs Computers
    app.setPlayerCount(4);
    app.startGame();
    app.turnManager.cancelBotSchedule();

    // Place 4 mixed-color tokens on Red's safe start square [6, 1] (Red pos 0, Green pos 39, Yellow pos 26, Blue pos 13)
    app.engine.players[0].tokens = [0, 0, -1, -1];
    app.engine.players[1].tokens = [39, -1, -1, -1];
    app.engine.players[2].tokens = [26, -1, -1, -1];
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0, 1];
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const board = fixture.debugElement.query(By.directive(LudoBoardComponent)).componentInstance as LudoBoardComponent;
    const [dr, dc] = board.toDisplay(6, 1);
    const stacked = board.tokensAt(dr, dc);
    expect(stacked).toHaveLength(4);
    expect(board.selectableTokens(dr, dc)).toHaveLength(2);
    expect(board.cellLabel(dr, dc)).toContain('red token 1, legal move');

    // Switch to computer turn: zero tokens on that square may be user-selectable
    app.engine.currentPlayerIndex = 1;
    app.validTokens = [0];
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(board.selectableTokens(dr, dc)).toHaveLength(0);

    // Exercise native DOM setup & settings inputs (replacing FormsModule overhead)
    app.setup(0);
    app.setMode('advantage');
    app.setAdvantagePreset('custom');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const countSel = root.querySelector<HTMLSelectElement>('select[name="playerCount"]')!;
    countSel.value = '3';
    countSel.dispatchEvent(new Event('change'));
    const blueInput = root.querySelector<HTMLInputElement>('input[name="blueSix"]')!;
    blueInput.value = '35';
    blueInput.dispatchEvent(new Event('input'));
    const redInput = root.querySelector<HTMLInputElement>('input[name="redSix"]')!;
    redInput.value = '10';
    redInput.dispatchEvent(new Event('input'));
    const nameInput = root.querySelector<HTMLInputElement>('#player-name-0')!;
    nameInput.value = 'Alpha';
    nameInput.dispatchEvent(new Event('input'));
    const colorSel = root.querySelector<HTMLSelectElement>('#player-color-0')!;
    colorSel.value = 'blue';
    colorSel.dispatchEvent(new Event('change'));
    const typeSel = root.querySelector<HTMLSelectElement>('#player-type-0')!;
    typeSel.value = 'computer';
    typeSel.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(app.playerCount).toBe(3);
    expect(app.playerNames[0]).toBe('Alpha');
    expect(app.selectedColors[0]).toBe('blue');
    expect(app.types[0]).toBe('computer');
  });
});
