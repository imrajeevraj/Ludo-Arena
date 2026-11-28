import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../../app/core/animation/animation-clock';
import { AnimationScheduler } from '../../../app/core/animation/animation-scheduler';

describe('P04.11 — AI 2.0 & Animation Engine Coordination (Zero Overlap, Zero Stale Writes, Zero RNG Peeking)', () => {
  let clock: ManualFrameClock;

  beforeEach(() => {
    localStorage.clear();
    clock = new ManualFrameClock(0);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: ANIMATION_CLOCK, useValue: clock }]
    });
  });

  it('coordinates AI 2.0 (Easy/Medium/Hard) with rAF dice & hop animations without RNG interference or overlapping tracks', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const scheduler = TestBed.inject(AnimationScheduler);
    fixture.detectChanges();

    await app.botPlayer.aiDecisionService.loadAdvancedSearch();

    let liveDiceRolls = 0;
    app.diceService.setRandomSource(() => {
      liveDiceRolls++;
      return 0.99; // deterministic 6
    });

    app.setup(1);
    app.difficulty = 'hard';
    app.startGame();
    app.turnManager.cancelBotSchedule();

    // Put Computer (Player 2) on WAITING_FOR_ROLL and execute computer roll + Hard AI move
    app.engine.currentPlayerIndex = 1;
    app.engine.players[1].tokens = [10, 44, -1, -1];
    app.engine.phase = 'WAITING_FOR_ROLL';

    const rollPromise = app.rollDice(app.engine.currentPlayer.id, 'computer');
    clock.flushAll(60, 3000);
    await rollPromise;

    expect(liveDiceRolls).toBe(1);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
    expect(app.engine.dice).toBe(6);

    // Choose move with Hard AI — must not touch DiceProbabilityService RNG
    const chosen = app.botPlayer.chooseMove(app.engine, 'hard');
    expect(liveDiceRolls).toBe(1);
    expect([0, 1, 2, 3]).toContain(chosen);

    const movePromise = app.selectToken(chosen, 'computer');
    clock.flushAll(60, 4000);
    await movePromise;

    expect(app.animatingMove).toBe(false);
    expect(scheduler.activeTrackCount()).toBe(0);
    expect(clock.pendingCount()).toBe(0);
    app.turnManager.cancelBotSchedule();
  });
});
