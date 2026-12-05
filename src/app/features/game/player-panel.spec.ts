import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';

describe('P05.7 — PlayerPanelComponent Avatars, Progress Counters (REC-029), Difficulty Tags & Bot Status', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('REC-029: renders original SVG avatars, factual finished/capture counters, AI difficulty badges, and color-independent turn status', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(1); // Human vs Computer
    app.setPlayerCount(2);
    app.difficulty = 'hard';
    app.startGame();
    app.turnManager.cancelBotSchedule();

    app.engine.players[0].finished = 2;
    app.engine.players[0].captured = 3;
    app.engine.players[0].tokens = [57, 57, 14, -1];
    app.engine.players[1].finished = 1;
    app.engine.players[1].captured = 1;
    app.engine.players[1].tokens = [57, 8, -1, -1];
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const panels = host.querySelectorAll<HTMLElement>('app-player-panel');
    expect(panels).toHaveLength(2);

    // Find Human (Red, bottom-left) and Computer (Yellow, top-right) panels
    const redPanel = host.querySelector<HTMLElement>('app-player-panel.panel-red')!;
    const yellowPanel = host.querySelector<HTMLElement>('app-player-panel.panel-yellow')!;

    expect(redPanel.querySelector('img.pod-avatar')?.getAttribute('src')).toBe(
      'assets/avatars/avatar-red.svg'
    );
    expect(redPanel.textContent).toContain('2 / 4 Home');
    expect(redPanel.textContent).toContain('3');
    expect(redPanel.textContent).toContain('HUMAN');
    expect(redPanel.textContent).toContain('YOUR TURN');
    expect(redPanel.getAttribute('aria-label')).toContain('Tokens finished: 2 / 4, Captures: 3');

    expect(yellowPanel.textContent).toContain('AI·HARD');
    expect(yellowPanel.textContent).toContain('1 / 4 Home');

    // Switch active turn to Computer in SELECTING_TOKEN -> displays THINKING...
    app.engine.currentPlayerIndex = 1;
    app.engine.dice = 4;
    app.engine.phase = 'SELECTING_TOKEN';
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(yellowPanel.textContent).toContain('THINKING...');

    // Mark player finished (4/4) -> displays FINISHED ✓
    app.engine.players[0].finished = 4;
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(redPanel.textContent).toContain('FINISHED ✓');
  });
});
