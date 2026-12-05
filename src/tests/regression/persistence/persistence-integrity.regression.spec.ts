import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';

describe('Phase 00 Regression — Persistence & State Integrity (REC-004, REC-007, REC-009, REC-010, REC-014, REC-016, REC-018)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('REC-004: Home screen provides a Continue/Resume Game control after Save and Exit without page reload', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.startGame();
    app.engine.players[0].tokens[0] = 12;

    app.backHome();
    fixture.detectChanges();

    expect(app.screen).toBe('home');
    const homeText = ((fixture.nativeElement as HTMLElement).textContent ?? '').toLowerCase();
    expect(homeText.includes('continue') || homeText.includes('resume')).toBe(true);
  });

  it('REC-007a: Rejects corrupted save where player.finished count disagrees with tokens at position 57', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 0, captured: 0 },
          { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL'
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance.screen).toBe('home');
  });

  it('REC-007b: Rejects or recovers save stuck in SELECTING_TOKEN when no legal moves exist for saved dice', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 3
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    // Must not remain deadlocked in SELECTING_TOKEN with zero validTokens
    const isDeadlocked = app.screen === 'game' && app.engine.phase === 'SELECTING_TOKEN' && app.validTokens.length === 0;
    expect(isDeadlocked).toBe(false);
  });

  it('REC-007c: Rejects save with duplicate ranking IDs or completed player set as active turn', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
          { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 3, name: 'Yellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        ranking: [1, 1],
        phase: 'WAITING_FOR_ROLL'
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance.screen).toBe('home');
  });

  it('REC-009: Replaying a restored customized match preserves player count, names, colors, and types', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'You', color: 'yellow', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 2 },
          { id: 2, name: 'Bot', color: 'red', type: 'computer', tokens: [12, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        ranking: [1, 2],
        phase: 'GAME_OVER',
        gameMode: 'advantage',
        advantagePreset: 'mild',
        difficulty: 'hard'
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(app.engine.players).toHaveLength(2);

    app.replayMatch();
    app.turnManager.cancelBotSchedule();

    expect(app.engine.players).toHaveLength(2);
    expect(app.engine.players.map(p => p.color)).toEqual(['yellow', 'red']);
    expect(app.engine.players.map(p => p.name)).toEqual(['You', 'Bot']);
    expect(app.engine.players.map(p => p.type)).toEqual(['human', 'computer']);
  });

  it('REC-010: Starting a new match clears DiceProbabilityService diagnostic history', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.diceService.roll('red');
    app.diceService.roll('green');
    expect(app.diceService.history.length).toBe(2);

    app.setup(0);
    app.startGame();
    expect(app.diceService.history.length).toBe(0);
  });

  it('REC-014: Changing settings on Home screen before starting a match does not write an invalid empty-players save', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(app.screen).toBe('home');

    app.difficulty = 'hard';
    app.save(); // Triggered by (ngModelChange)="save()" in Settings modal on Home screen

    const raw = localStorage.getItem('ludo-arena-save');
    if (raw !== null) {
      const parsed = JSON.parse(raw) as { players?: unknown[] };
      expect(Array.isArray(parsed.players) && parsed.players.length >= 2).toBe(true);
    }
  });

  it('REC-016: Rejects non-numeric customBlueSix/customRedSix types in persisted state', () => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Blue', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        gameMode: 'advantage',
        advantagePreset: 'custom',
        customBlueSix: true,
        customRedSix: '25'
      })
    );

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance.screen).toBe('home');
  });

  it('REC-018: App.ngOnInit survives restricted localStorage throwing SecurityError', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Access is denied for this document', 'SecurityError');
    });

    const fixture = TestBed.createComponent(App);
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.componentInstance.screen).toBe('home');
  });
});
