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
});
