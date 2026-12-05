import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('ludo-arena-save');
    await TestBed.configureTestingModule({ imports:[App] }).compileComponents();
  });

  afterEach(() => localStorage.removeItem('ludo-arena-save'));

  it('creates the app and renders its home screen', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Ludo');
  });

  it('uses the selected player colors when creating a match', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(1);
    app.playerNames[1] = 'Player Two';
    app.selectedColors[1] = 'blue';

    expect(app.isPlayerColorUsed('red', 1)).toBe(true);
    app.startGame();

    expect(app.engine.players.map(player => player.color)).toEqual(['red', 'blue']);
    expect(app.engine.players.map(player => player.name)).toEqual(['Red Player', 'Player Two']);
  });

  it('locks manual input while the sole human token hops and commits exactly once', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();
    app.engine.currentPlayer.tokens = [10, -1, -1, -1];
    app.diceAnimation.timeScale = 0;
    app.diceService.setRandomSource(() => 0.55);
    let finishHop!: () => void;
    const hopStarted = new Promise<void>(resolve => {
      vi.spyOn(app.tokenAnimation, 'animateTokenHops').mockImplementationOnce(() => {
        resolve();
        return new Promise<void>(finish => { finishHop = finish; });
      });
    });

    const roll = app.rollDice();
    await hopStarted;
    expect(app.validTokens).toEqual([]);
    expect(app.engine.currentPlayer.tokens[0]).toBe(10);
    await app.selectToken(0);
    await app.rollDice();
    finishHop();
    await roll;

    expect(app.engine.players[0].tokens[0]).toBe(14);
    expect(app.engine.stats).toMatchObject({ totalMoves: 1, totalRolls: 1 });
    expect(app.engine.currentPlayerIndex).toBe(1);
  });

  it('requires shared players to accept the current Personal odds before starting', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.setup(0);
    app.setMode('advantage');
    expect(app.canStartGame()).toBe(false);
    app.acceptSharedRules(true);
    expect(app.canStartGame()).toBe(true);
    app.setAdvantagePreset('mild');
    expect(app.canStartGame()).toBe(false);
    app.acceptSharedRules(true);
    app.startGame();
    expect(app.engine.ruleset).toBe('traditional-v2');
    expect(app.diceService.config.blueGreen[6]).toBe(0.25);
  });
});
