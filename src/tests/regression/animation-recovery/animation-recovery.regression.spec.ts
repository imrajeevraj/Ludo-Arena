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
});
