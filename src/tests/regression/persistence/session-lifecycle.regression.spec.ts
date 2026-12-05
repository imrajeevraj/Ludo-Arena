import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';
import { STORAGE_UNAVAILABLE_WARNING } from '../../../app/core/models/storage.models';

describe('P02.3 & P02.5 — Session Lifecycle, Continue Game, Replacement Policy & Replay Matrix (REC-004, REC-009, REC-018)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('supports repeated Save & Exit -> Continue Game cycles without page reload across WAITING_FOR_ROLL and SELECTING_TOKEN', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    app.setup(0);
    app.setPlayerCount(3);
    app.playerNames = ['Ruby', 'Emerald', 'Topaz', 'Sapphire'];
    app.startGame();

    // Advance state to SELECTING_TOKEN with dice=4 and Ruby token at pos 8
    app.engine.players[0].tokens = [8, 55, -1, -1];
    app.engine.dice = 4;
    app.engine.phase = 'SELECTING_TOKEN';
    app.diceDisplayByPlayer.set(1, 4);
    app.validTokens = [0];

    // Save & Exit -> Home screen displays Continue Game + compact match summary
    app.backHome();
    fixture.detectChanges();
    expect(app.screen).toBe('home');
    expect(app.hasResumableMatch()).toBe(true);
    expect(app.announcement).toBe('Game saved.');
    const summaryText = host.querySelector('.resume-card')?.textContent ?? '';
    expect(summaryText).toContain('Continue Game');
    expect(summaryText).toContain('3 Players');
    expect(summaryText).toContain('Classic Mode');
    expect(summaryText).toContain('Ruby');

    // Click Continue Game button on Home screen -> resumes exact SELECTING_TOKEN state without regenerating dice!
    const rollSpy = vi.spyOn(app.diceService, 'roll');
    host.querySelector<HTMLButtonElement>('.continue-button')?.click();
    fixture.detectChanges();

    expect(app.screen).toBe('game');
    expect(rollSpy).not.toHaveBeenCalled();
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
    expect(app.engine.dice).toBe(4);
    expect(app.engine.players[0].tokens[0]).toBe(8);
    expect(app.validTokens).toEqual([0]);
    expect(app.diceResults[1]).toBe(4);

    // Second Save & Exit + Continue cycle in WAITING_FOR_ROLL
    const out = app.engine.move(0, 4);
    app.engine.resolveTurn(4, out.captures, out.finished);
    app.backHome();
    fixture.detectChanges();
    expect(app.resumableSummary()?.currentPlayerName).toBe('Emerald');
    expect(app.resumeSavedMatch()).toBe(true);
    expect(app.engine.currentPlayer.name).toBe('Emerald');
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
  });

  it('protects an existing saved match when opening Setup, cancelling Back, or declining Replace confirmation (P02.3 §6)', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;

    app.setup(0);
    app.setPlayerCount(2);
    app.playerNames = ['SavedHero', 'SavedRival', 'G', 'B'];
    app.startGame();
    app.engine.players[0].tokens = [15, -1, -1, -1];
    app.backHome();
    const savedSessionId = app.resumableSummary()?.sessionId;
    expect(savedSessionId).toBeTruthy();

    // Opening Setup and pressing Back to Home must NOT overwrite or clear the saved match!
    app.setup(1);
    expect(app.screen).toBe('setup');
    app.backHome();
    expect(app.screen).toBe('home');
    expect(app.hasResumableMatch()).toBe(true);
    expect(app.resumableSummary()?.sessionId).toBe(savedSessionId);

    // Opening Setup and clicking Start Game triggers confirmation modal instead of destroying the save
    app.setup(1);
    app.playerNames = ['NewHero', 'NewBot', 'G', 'B'];
    app.requestStartGame();
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(true);
    expect(app.screen).toBe('setup');
    expect(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!).sessionId).toBe(savedSessionId);

    // Choosing "Keep Saved Match" leaves saved match untouched and resumable
    app.cancelReplaceSaveConfirm();
    app.backHome();
    expect(app.resumeSavedMatch()).toBe(true);
    expect(app.engine.players[0].name).toBe('SavedHero');
    expect(app.engine.players[0].tokens[0]).toBe(15);

    // Explicitly confirming "Replace & Start" starts the new match with a new sessionId
    app.openSetupPreservingActiveMatch();
    app.playerNames = ['ConfirmedHero', 'ConfirmedBot', 'G', 'B'];
    app.requestStartGame();
    expect(app.showReplaceSaveConfirm).toBe(true);
    app.confirmReplaceAndStartGame();
    app.turnManager.cancelBotSchedule();
    expect(app.screen).toBe('game');
    expect(app.sessionStore.sessionId()).not.toBe(savedSessionId);
    expect(app.engine.players[0].name).toBe('ConfirmedHero');
  });

  it('preserves full MatchConfiguration across 2P/3P/4P, Custom probabilities, No-Limit sixes, reload, preference edits, and consecutive replays (P02.5 / REC-009)', () => {
    const first = TestBed.createComponent(App);
    first.detectChanges();
    const app1 = first.componentInstance;

    // Configure 3-player custom match with non-default colors, mixed human/computer, Custom Advantage (44%/11%), Hard AI, No 3-sixes limit
    app1.setup(0);
    app1.setPlayerCount(3);
    app1.selectedColors = ['yellow', 'blue', 'red', 'green'];
    app1.playerNames = ['Captain Yellow', 'Azure Bot', 'Crimson Human', 'Green'];
    app1.types = ['human', 'computer', 'human', 'human'];
    app1.setMode('advantage');
    app1.setAdvantagePreset('custom');
    app1.customBlueSix = 44;
    app1.customRedSix = 11;
    app1.applyDicePreset();
    app1.acceptSharedRules(true);
    app1.difficulty = 'hard';
    app1.maxConsecutiveSixes = 0;
    app1.startGame();

    const firstSessionId = app1.sessionStore.sessionId();

    // Complete match -> GAME_OVER persisted
    app1.engine.players[0].tokens = Array(4).fill(app1.engine.route.finish);
    app1.engine.players[0].finished = 4;
    app1.engine.players[1].tokens = Array(4).fill(app1.engine.route.finish);
    app1.engine.players[1].finished = 4;
    app1.engine.players[2].tokens = [22, -1, -1, -1];
    app1.engine.ranking = [1, 2, 3];
    app1.engine.phase = 'GAME_OVER';
    app1.save();

    // Simulate full browser reload into fresh App instance
    const reloaded = TestBed.createComponent(App);
    reloaded.detectChanges();
    const app2 = reloaded.componentInstance;
    expect(app2.screen).toBe('game');
    expect(app2.engine.phase).toBe('GAME_OVER');

    // Change global user preferences on Home screen BEFORE replaying!
    app2.screen = 'home';
    app2.onDifficultySettingChange('easy');
    app2.onMaxConsecutiveSixesSettingChange(3);
    app2.toggleTheme();
    expect(app2.hasResumableMatch()).toBe(false);
    expect(app2.hasCompletedMatch()).toBe(true);

    // Replay 1 (after reload + global preference changes): MUST preserve original match configuration!
    app2.replayMatch();
    app2.turnManager.cancelBotSchedule();
    const replay1SessionId = app2.sessionStore.sessionId();
    expect(replay1SessionId).not.toBe(firstSessionId);
    expect(app2.engine.players).toHaveLength(3);
    expect(app2.engine.players.map(p => p.name)).toEqual([
      'Captain Yellow',
      'Azure Bot',
      'Crimson Human'
    ]);
    expect(app2.engine.players.map(p => p.color)).toEqual(['yellow', 'blue', 'red']);
    expect(app2.engine.players.map(p => p.type)).toEqual(['human', 'computer', 'human']);
    expect(app2.engine.players.every(p => p.tokens.every(t => t === -1))).toBe(true);
    expect(app2.engine.ranking).toEqual([]);
    expect(app2.gameMode).toBe('advantage');
    expect(app2.advantagePreset).toBe('custom');
    expect(app2.activeBlueGreenSixPercent).toBe(44);
    expect(app2.activeRedYellowSixPercent).toBe(11);
    expect(app2.difficulty).toBe('hard');
    expect(app2.engine.maxConsecutiveSixes).toBe(0);

    // Replay 2 (consecutive replay)
    app2.replayMatch();
    app2.turnManager.cancelBotSchedule();
    expect(app2.sessionStore.sessionId()).not.toBe(replay1SessionId);
    expect(app2.engine.players.map(p => p.color)).toEqual(['yellow', 'blue', 'red']);
  });

  it('operates in memory-only mode when storage is disabled, displays honest warning, and supports Continue Game within session', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Disabled', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Disabled', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Disabled', 'SecurityError');
    });

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.engine.players[0].tokens = [6, -1, -1, -1];
    fixture.detectChanges();

    // Storage warning banner displayed with exact required copy
    expect(app.storageWarningMessage()).toBe(STORAGE_UNAVAILABLE_WARNING);
    expect(host.querySelector('.storage-warning-banner')?.textContent).toContain(
      STORAGE_UNAVAILABLE_WARNING
    );

    // Save & Exit never falsely claims "Game saved." when in memory-only mode
    app.backHome();
    fixture.detectChanges();
    expect(app.announcement).toBe(STORAGE_UNAVAILABLE_WARNING);
    expect(app.hasResumableMatch()).toBe(true);
    expect(app.resumableSummary()?.durable).toBe(false);

    // Continue Game works seamlessly within the active session via MemoryStorageAdapter!
    expect(app.continueGame()).toBe(true);
    expect(app.screen).toBe('game');
    expect(app.engine.players[0].tokens[0]).toBe(6);
  });

  it('handles unsupported future save UI, corrupt resume rejection, mid-match setting updates, and multi-tab UI recovery actions', () => {
    // 1. Boot with unsupported version 99 -> shows incompatible card on Home without deleting raw data
    const futureRaw = JSON.stringify({ version: 99, future: true });
    localStorage.setItem(SAVE_STORAGE_KEY, futureRaw);

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    expect(app.screen).toBe('home');
    expect(app.unsupportedSaveVersion()).toBe(99);
    expect(host.querySelector('.incompatible-card')?.textContent).toContain('v99');
    expect(app.resumeSavedMatch()).toBe(false);

    // Discard incompatible save via UI method
    app.discardSavedMatch();
    fixture.detectChanges();
    expect(app.unsupportedSaveVersion()).toBeNull();
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // 2. Corrupt save rejected on resumeSavedMatch()
    localStorage.setItem(SAVE_STORAGE_KEY, '{corrupt-json');
    expect(app.resumeSavedMatch()).toBe(false);
    expect(app.screen).toBe('home');

    // 3. Active mid-match settings updates & multi-tab conflict banner UI actions
    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.onMaxConsecutiveSixesSettingChange(0);
    app.onDifficultySettingChange('hard');
    expect(app.sessionStore.configuration()?.maxConsecutiveSixes).toBe(0);
    expect(app.sessionStore.configuration()?.difficulty).toBe('hard');

    // Simulate external tab revision bump and trigger conflict banner
    const stored = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!);
    stored.revision = 50;
    stored.lastWriterTabId = 'external-tab';
    stored.engine.players[0].tokens[0] = 19;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(stored));
    app.sessionFacade.handleExternalStorageCheck();
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    expect(host.querySelector('.conflict-banner')).toBeTruthy();
    app.resolveMultiTabSync();
    fixture.detectChanges();
    expect(app.engine.players[0].tokens[0]).toBe(19);
    expect(app.multiTabConflict()).toBeNull();

    // Takeover action and empty-storage sync fallback
    app.resolveMultiTabTakeover();
    expect(app.sessionStore.revision()).toBeGreaterThanOrEqual(51);
    localStorage.removeItem(SAVE_STORAGE_KEY);
    app.resolveMultiTabSync();
    expect(app.screen).toBe('home');
  });
});
