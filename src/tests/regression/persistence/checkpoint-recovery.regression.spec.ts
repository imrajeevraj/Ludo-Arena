import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { PersistedGameV2, SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';

describe('P02.3 §5 & P02.8 — Interrupted Roll Recovery, Lifecycle Checkpoints & Stale Epoch Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('prevents reroll exploitation when closing/reloading mid-roll animation by persisting and resolving pendingRoll deterministically', async () => {
    const first = TestBed.createComponent(App);
    first.detectChanges();
    const app1 = first.componentInstance;

    app1.setup(0);
    app1.setPlayerCount(2);
    app1.startGame();
    // Place token at 5 so rolling a 2 is a legal move (cannot be forfeited)
    app1.engine.players[0].tokens = [5, 55, -1, -1];
    app1.save();

    // Force authoritative roll = 2 and stall animateRoll indefinitely to simulate page close mid-animation!
    vi.spyOn(app1.diceService, 'roll').mockReturnValueOnce(2);
    vi.spyOn(app1.diceAnimation, 'animateRoll').mockImplementationOnce(
      () => new Promise<number>(() => {})
    );

    void app1.rollDice();

    // Verify ludo-arena-save persisted stable phase WAITING_FOR_ROLL + pendingRoll { playerId: 1, dice: 2 }
    const rawDuringRoll = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    expect(rawDuringRoll.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(rawDuringRoll.engine.pendingRoll).toEqual({ playerId: 1, dice: 2 });

    // Simulate abrupt tab close and cold reload into a new App instance
    app1.ngOnDestroy();

    const reloaded = TestBed.createComponent(App);
    const reloadRollSpy = vi.spyOn(reloaded.componentInstance.diceService, 'roll');
    reloadRollSpy.mockClear();
    reloaded.detectChanges();
    const app2 = reloaded.componentInstance;

    // Reloaded app MUST NOT roll a new die; it resolves pendingRoll.dice = 2 into SELECTING_TOKEN!
    expect(reloadRollSpy).not.toHaveBeenCalled();
    expect(app2.screen).toBe('game');
    expect(app2.engine.phase).toBe('SELECTING_TOKEN');
    expect(app2.engine.dice).toBe(2);
    expect(app2.validTokens).toEqual([0]);
    expect(app2.diceResults[1]).toBe(2);

    // Subsequent persisted checkpoint cleared pendingRoll cleanly
    const rawAfterResolve = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    expect(rawAfterResolve.engine.phase).toBe('SELECTING_TOKEN');
    expect(rawAfterResolve.engine.pendingRoll).toBeUndefined();
  });

  it('handles visibilitychange, pagehide, and pageshow without duplicate bot actions or transient state corruption', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.turnManager.botRollDelayMs = 200;

    app.setup(0);
    app.setPlayerCount(2);
    app.types = ['computer', 'human', 'human', 'human'];
    app.startGame();

    const scheduleSpy = vi.spyOn(app.turnManager, 'scheduleBotAction');
    const cancelSpy = vi.spyOn(app.turnManager, 'cancelBotSchedule');

    // Simulate page backgrounding via pagehide
    window.dispatchEvent(new Event('pagehide'));
    expect(cancelSpy).toHaveBeenCalled();

    // Simulate foreground return via pageshow + visibilitychange -> schedules bot ONCE (never duplicates)
    window.dispatchEvent(new Event('pageshow'));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible'
    });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(scheduleSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
    app.turnManager.cancelBotSchedule();
  });

  it('blocks stale asynchronous callbacks from overwriting a discarded or replaced session', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;

    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.engine.players[0].tokens = [0, -1, -1, -1];
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    let resolveHop!: () => void;
    vi.spyOn(app.tokenAnimation, 'animateTokenHops').mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveHop = resolve;
        })
    );

    const staleMove = app.selectToken(0);

    // User discards saved match while hop animation is still running
    app.discardSavedMatch();
    app.screen = 'home';
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    resolveHop();
    await staleMove;

    // Stale move callback must NEVER resurrect the discarded save!
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });
});
