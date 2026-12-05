import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';

describe('Phase 00 Regression — Animation Fault Recovery & Epoch Isolation (REC-003, REC-011)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('REC-003a: Dice animation failure restores engine.phase from ROLLING to a playable state', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    vi.spyOn(app.diceAnimation, 'animateRoll').mockRejectedValueOnce(new Error('Simulated WebGL/timer fault'));

    await app.rollDice();

    expect(app.rolling).toBe(false);
    expect(app.engine.phase).not.toBe('ROLLING');
  });

  it('REC-003b: Token hop animation failure does not leave animatingMove=true and engine stuck in MOVING', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();

    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    vi.spyOn(app.tokenAnimation, 'animateTokenHops').mockRejectedValueOnce(new Error('Simulated hop animation fault'));

    await expect(app.selectToken(0)).resolves.toBeUndefined();
    expect(app.animatingMove).toBe(false);
    expect(app.engine.phase).not.toBe('MOVING');
  });

  it('REC-011: Restarting during capture animation prevents stale selectToken continuation from saving or mutating state', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0.2;
    app.setup(0);
    app.startGame();

    // Red at 0 ([6,1]), Green at 40 ([6,2]); Red rolls 1 to capture Green at [6,2]
    app.engine.players[0].tokens[0] = 0;
    app.engine.players[1].tokens[0] = 40;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    // Intercept animateCaptures to simulate user/system calling restart() mid-capture-animation
    vi.spyOn(app.tokenAnimation, 'animateCaptures').mockImplementationOnce(async () => {
      app.restart(); // Clears persistence and moves to 'setup'
    });

    await app.selectToken(0);

    expect(app.screen).toBe('setup');
    // Stale continuation must NOT re-populate localStorage after restart() cleared it
    expect(localStorage.getItem('ludo-arena-save')).toBeNull();
  });

  it('P01.4: Dice animation failure preserves the single authoritative dice roll without re-rolling', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(0);
    app.startGame();

    const rollSpy = vi.spyOn(app.diceService, 'roll').mockReturnValue(6);
    vi.spyOn(app.diceAnimation, 'animateRoll').mockRejectedValueOnce(new Error('Dice render failure'));

    await app.rollDice();

    expect(rollSpy).toHaveBeenCalledTimes(1);
    expect(app.rolling).toBe(false);
    expect(app.engine.dice).toBe(6);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
    expect(app.validTokens).toEqual([0, 1, 2, 3]);
    expect(app.diceAnimation.getFaceForPlayer(1)).toBe(6);
  });

  it('P01.4: Capture animation, audio, and visual-effect failures preserve committed captures without duplication', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.diceAnimation.timeScale = 0.02;
    app.tokenAnimation.timeScale = 0.02;
    app.setup(0);
    app.startGame();

    app.engine.players[0].tokens[0] = 0;
    app.engine.players[1].tokens[0] = 40;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    vi.spyOn(app.tokenAnimation, 'animateCaptures').mockRejectedValueOnce(new Error('Capture anim error'));
    vi.spyOn(app.audio, 'play').mockImplementation(() => {
      throw new Error('Audio hardware failure');
    });

    await expect(app.selectToken(0)).resolves.toBeUndefined();

    expect(app.animatingMove).toBe(false);
    expect(app.engine.players[0].tokens[0]).toBe(1);
    expect(app.engine.players[1].tokens[0]).toBe(-1);
    expect(app.engine.players[0].captured).toBe(1);
    expect(app.engine.history).toHaveLength(1);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    // Bonus turn awarded for capture
    expect(app.engine.currentPlayerIndex).toBe(0);
  });

  it('P01.4: Visual effects exception during hop recovers deterministically and moves token once', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.tokenAnimation.timeScale = 0.02;
    app.setup(0);
    app.startGame();

    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 2;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    vi.spyOn(app.visualEffects, 'spawnLandingPulse').mockImplementation(() => {
      throw new Error('Effects failure');
    });

    await expect(app.selectToken(0)).resolves.toBeUndefined();
    expect(app.animatingMove).toBe(false);
    expect(app.engine.players[0].tokens[0]).toBe(2);
    expect(app.engine.currentPlayerIndex).toBe(1);
  });

  it('P01.4: Starting a new session or destroying App before old roll/move promise settles isolates the new session completely', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(0);
    app.startGame();

    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    let resolveDeferredHop!: () => void;
    vi.spyOn(app.tokenAnimation, 'animateTokenHops').mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveDeferredHop = resolve;
        })
    );

    const staleMovePromise = app.selectToken(0);

    // Start a brand-new match BEFORE staleMovePromise resolves
    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();

    // Begin a roll in the NEW session to verify stale continuation does not reset new session flags
    let resolveNewRoll!: (v: number) => void;
    vi.spyOn(app.diceAnimation, 'animateRoll').mockImplementationOnce(
      () =>
        new Promise<number>(resolve => {
          resolveNewRoll = resolve;
        })
    );
    const newRollPromise = app.rollDice();
    expect(app.rolling).toBe(true);

    // Settle the old session's deferred hop promise
    resolveDeferredHop();
    await staleMovePromise;

    // New session must still be actively rolling and have fresh yard tokens [-1, -1, -1, -1]
    expect(app.rolling).toBe(true);
    expect(app.engine.players).toHaveLength(2);
    expect(app.engine.players[0].tokens).toEqual([-1, -1, -1, -1]);

    // Destroy component while newRollPromise is in flight
    app.ngOnDestroy();
    resolveNewRoll(4);
    await newRollPromise;
    expect(app.rolling).toBe(false);
  });
});
