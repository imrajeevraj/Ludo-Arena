import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';

describe('Phase 00 Regression — Turn Management & Mid-Match Rule Changes (REC-015, REC-024)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('REC-015: How to Play rules dialog documents the consecutive-sixes turn limit', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.showRules = true;
    fixture.detectChanges();

    const rulesText = ((fixture.nativeElement as HTMLElement).querySelector('.rules-list')?.textContent ?? '').toLowerCase();
    expect(rulesText).toContain('three');
    expect(rulesText).toContain('6');
  });

  it('REC-024a: Enabling the three-sixes rule mid-turn after >=3 sixes still forfeits the next 6', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setup(0);
    app.maxConsecutiveSixes = 0; // Start with no three-sixes limit
    app.startGame();

    // Player 1 already rolled 3 consecutive sixes under no-limit mode
    app.engine.consecutiveSixes = 3;
    app.engine.players[0].tokens = [0, -1, -1, -1];

    // User switches Three-Sixes rule ON mid-match
    app.maxConsecutiveSixes = 3;
    app.engine.maxConsecutiveSixes = 3;

    // Next roll is a 6 (4th consecutive six): must immediately end turn without granting a move
    app.resolveRoll(6);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(app.engine.currentPlayerIndex).toBe(1);
  });

  it('REC-024b: Saved match with >6 consecutive sixes under "No three-sixes rule" restores cleanly', () => {
    const first = TestBed.createComponent(App).componentInstance;
    first.setup(0);
    first.maxConsecutiveSixes = 0;
    first.startGame();
    first.engine.consecutiveSixes = 7;
    first.save();

    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.screen).toBe('game');
    expect(restored.componentInstance.engine.consecutiveSixes).toBe(7);
  });
});
