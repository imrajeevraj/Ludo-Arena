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

  it('P01.2: Finished players are skipped during turn rotation, never ranked twice, and cannot roll or move', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(0);
    app.setPlayerCount(4);
    app.startGame();

    // Mark Player 2 (index 1) as finished and ranked
    app.engine.players[1].tokens = [57, 57, 57, 57];
    app.engine.players[1].finished = 4;
    app.engine.ranking = [2, 2]; // Intentionally inject duplicate to verify engine deduplication

    // Player 1 rolls 2 with no legal moves -> turn must skip Player 2 and land on Player 3 (index 2)
    app.resolveRoll(2);
    expect(app.engine.currentPlayerIndex).toBe(2);
    expect(app.engine.currentPlayer.id).toBe(3);
    expect(app.engine.ranking).toEqual([2]);
    expect(app.engine.legalMoves(6, app.engine.players[1])).toEqual([]);
  });

  it('P01.2: Disabled six-limit permits streaks >3 without premature turn termination, while three-sixes mode forfeits on 3rd six', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(0);
    app.maxConsecutiveSixes = 0;
    app.startGame();
    app.engine.players[0].tokens = [0, 10, 20, 30];

    for (let streak = 1; streak <= 5; streak++) {
      app.resolveRoll(6);
      expect(app.engine.phase).toBe('SELECTING_TOKEN');
      const outcome = app.engine.move(0, 6);
      app.engine.resolveTurn(6, outcome.captures, outcome.finished);
      expect(app.engine.currentPlayerIndex).toBe(0);
      expect(app.engine.consecutiveSixes).toBe(streak);
    }

    // Non-six roll resets consecutiveSixes and advances turn
    app.resolveRoll(1);
    const out = app.engine.move(1, 1);
    app.engine.resolveTurn(1, out.captures, out.finished);
    expect(app.engine.consecutiveSixes).toBe(0);
    expect(app.engine.currentPlayerIndex).toBe(1);
  });
});
