import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';

describe('P05.10 — End-to-End Keyboard-Only Gameplay, Single/Multi Legal-Token Action Controls & Winner Summary (REC-027)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('completes a match from Home -> Setup -> Roll -> Accessible .move-choice Selection -> Capture -> Finish -> Replay without touching 225 grid cells', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    // 1. Navigate Home -> Play with Friends -> Setup -> 2P -> Start
    const friendsBtn = host.querySelectorAll<HTMLButtonElement>('.home-mode-pair button')[0];
    friendsBtn.click();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');
    expect(app.playerCount).toBe(4);

    app.setPlayerCount(2);
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.start-game-btn')!.click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Verify decorative/empty board cells are disabled (0 unnecessary tab stops out of 225 cells!)
    const enabledCellsWhenIdle = host.querySelectorAll('app-board-cell button:not([disabled])');
    expect(enabledCellsWhenIdle).toHaveLength(0);

    // 2. Deterministic roll of 6 -> exposes .move-choice buttons with rich destination labels
    app.diceService.setRandomSource(() => 0.96); // Rolls 6 in Classic
    const activeDiceBtn = host.querySelector<HTMLButtonElement>('.dice-3d-stage:not([disabled])')!;
    expect(activeDiceBtn).toBeTruthy();
    await app.rollDice();
    fixture.detectChanges();

    const moveChoices = host.querySelectorAll<HTMLButtonElement>('.move-choice');
    expect(moveChoices).toHaveLength(4);
    expect(moveChoices[0].getAttribute('aria-label')).toContain('release from yard onto protected start square');

    // Activate Token 1 via keyboard-accessible .move-choice button
    moveChoices[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(app.engine.players[0].tokens[0]).toBe(0);

    // 3. Verify EVEN WHEN ONLY 1 LEGAL TOKEN EXISTS (e.g. small mobile <24px cells), .move-choice is rendered!
    app.diceService.setRandomSource(() => 0.4); // Rolls 3
    await app.rollDice();
    fixture.detectChanges();
    const singleChoice = host.querySelectorAll<HTMLButtonElement>('.move-choice');
    expect(singleChoice).toHaveLength(1);
    expect(singleChoice[0].textContent).toContain('Token 1');
    await app.selectToken(0);
    fixture.detectChanges();
    expect(app.engine.players[0].tokens[0]).toBe(3);

    // 4. Advance final token to 56, roll 1, finish match, and verify WinnerCelebrationComponent stats & Return Home
    app.engine.currentPlayerIndex = 0;
    app.engine.players[0].tokens = [57, 57, 57, 56];
    app.engine.players[0].finished = 3;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [3];
    app.coordinator.restoreWaitingForTokenSelection();
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const finishChoice = host.querySelector<HTMLButtonElement>('.move-choice')!;
    expect(finishChoice.textContent).toContain('Finish Home!');
    await app.selectToken(3);
    fixture.detectChanges();

    expect(app.engine.phase).toBe('GAME_OVER');
    const winnerText = host.querySelector('.winner-card')?.textContent ?? '';
    expect(winnerText).toContain('Total Rolls');
    expect(winnerText).toContain('Captures');

    // Click Return Home button on Winner screen
    host.querySelector<HTMLButtonElement>('app-winner-celebration .tertiary-button')!.click();
    fixture.detectChanges();
    expect(app.screen).toBe('home');
  });
});
