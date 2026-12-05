import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { AIDecisionService } from '../../../app/core/ai/services/ai-decision.service';
import { PersistedGameV1 } from '../../../app/core/models/persistence.models';
import { BrowserStorageAdapter } from '../../../app/core/persistence/browser-storage.adapter';
import { PRIMARY_STORAGE_ADAPTER } from '../../../app/core/persistence/storage-adapter';

describe('P03.9 — AI Persistence Compatibility, Mid-Turn Resume & Memory-Only Mode', () => {
  beforeEach(async () => {
    localStorage.clear();
    await new AIDecisionService().loadAdvancedSearch();
  });

  it('preserves Save & Continue, Replay difficulty, and deterministic mid-turn computer token selection', async () => {
    TestBed.configureTestingModule({ imports: [App] });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    app.turnManager.botRollDelayMs = 15;
    app.turnManager.botSelectDelayMs = 15;

    // Start 2P match: Human (Red) vs Hard Bot (Yellow)
    app.setup(1);
    app.difficulty = 'hard';
    app.startGame();
    app.turnManager.cancelBotSchedule();

    // Put Computer (index 1, Yellow) in SELECTING_TOKEN with 2 legal moves
    app.engine.currentPlayerIndex = 1;
    app.engine.players[1].tokens = [10, 42, -1, -1];
    app.engine.dice = 4;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0, 1];
    app.coordinator.restoreWaitingForTokenSelection();

    // Save & Exit during computer's SELECTING_TOKEN phase
    app.backHome();
    expect(app.screen).toBe('home');
    expect(app.hasResumableMatch()).toBe(true);

    // Resume saved match from Home screen without reload
    expect(app.resumeSavedMatch()).toBe(true);
    expect(app.screen).toBe('game');
    expect(app.difficulty).toBe('hard');
    expect(app.engine.currentPlayerIndex).toBe(1);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
    expect(app.engine.dice).toBe(4);

    // Wait for scheduled Hard AI to compute and execute its move
    await new Promise(resolve => setTimeout(resolve, 60));

    // Computer should have advanced one of its legal tokens and handed turn to Human (index 0)
    expect(app.engine.players[1].tokens).toEqual([10, 46, -1, -1]);
    expect(app.engine.currentPlayerIndex).toBe(0);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');

    // Replay preserves 'hard' difficulty and 2-player setup
    app.replayMatch();
    expect(app.difficulty).toBe('hard');
    expect(app.engine.players.length).toBe(2);
    expect(app.sessionStore.configuration()?.difficulty).toBe('hard');
  });

  it('migrates legacy V1 saves during computer SELECTING_TOKEN and executes AI 2.0 cleanly in memory-only mode', async () => {
    const legacyV1: PersistedGameV1 = {
      version: 1,
      players: [
        { id: 1, name: 'Human', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 },
        { id: 2, name: 'Bot', color: 'green', type: 'computer', tokens: [5, 38, -1, -1], finished: 0, captured: 0 }
      ],
      currentPlayerIndex: 1,
      phase: 'SELECTING_TOKEN',
      dice: 3,
      consecutiveSixes: 0,
      maxConsecutiveSixes: 3,
      gameMode: 'classic',
      difficulty: 'hard',
      ranking: [],
      history: [{ playerId: 1, dice: 6, captures: 0, timestamp: 1700000001000 }]
    };
    localStorage.setItem('ludo-arena-save', JSON.stringify(legacyV1));

    TestBed.configureTestingModule({ imports: [App] });
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    app.turnManager.botSelectDelayMs = 15;
    fixture.detectChanges();

    expect(app.screen).toBe('game');
    expect(app.difficulty).toBe('hard');
    expect(app.engine.currentPlayerIndex).toBe(1);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');

    await new Promise(resolve => setTimeout(resolve, 60));
    // Hard AI moves Token 0 (5 -> 8, safe star square) to avoid stepping Token 1 (38 -> 41, COMMON_PATH[2]) 2 steps ahead of Red at COMMON_PATH[0]
    expect(app.engine.players[1].tokens).toEqual([8, 38, -1, -1]);
    expect(app.engine.currentPlayerIndex).toBe(0);

    // Also verify memory-only storage mode with AI turn
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        {
          provide: PRIMARY_STORAGE_ADAPTER,
          useValue: new BrowserStorageAdapter(() => undefined)
        }
      ]
    });
    const memFixture = TestBed.createComponent(App);
    const memApp = memFixture.componentInstance;
    memApp.diceAnimation.timeScale = 0;
    memApp.tokenAnimation.timeScale = 0;
    memFixture.detectChanges();

    memApp.setup(1);
    memApp.difficulty = 'medium';
    memApp.startGame();
    memApp.turnManager.cancelBotSchedule();

    memApp.engine.currentPlayerIndex = 1;
    memApp.engine.players[1].tokens = [12, 28, -1, -1];
    memApp.engine.dice = 5;
    memApp.engine.phase = 'SELECTING_TOKEN';

    const move = memApp.botPlayer.chooseMove(memApp.engine, 'medium');
    expect([0, 1]).toContain(move);
    expect(memApp.storageHealth().mode).toBe('memory-only');
  });

  it('supports interactive DOM controls across home, setup, modals, settings, and active computer matches', () => {
    TestBed.configureTestingModule({ imports: [App] });
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    app.turnManager.botRollDelayMs = 5000;
    app.turnManager.botSelectDelayMs = 5000;
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;

    // Home topbar + links: sound toggle, rules modal, settings modal (theme/sound/close)
    root.querySelector<HTMLButtonElement>('.home-topbar .round-control')?.click();
    fixture.detectChanges();
    expect(app.muted).toBe(true);

    const homeLinks = root.querySelectorAll<HTMLButtonElement>('.home-links button');
    homeLinks[0]?.click(); // How to Play
    fixture.detectChanges();
    expect(app.showRules).toBe(true);
    root.querySelector<HTMLButtonElement>('.modal-close')?.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(false);

    homeLinks[1]?.click(); // Game Settings
    fixture.detectChanges();
    expect(app.showSettings).toBe(true);
    const settingChoices = root.querySelectorAll<HTMLButtonElement>('.setting-choice');
    settingChoices[0]?.click(); // toggleTheme
    settingChoices[1]?.click(); // toggleSound
    fixture.detectChanges();
    root.querySelector<HTMLElement>('.modal-backdrop')?.click();
    fixture.detectChanges();
    expect(app.showSettings).toBe(false);

    // Home -> Setup -> Preset -> Advantage Custom -> Classic -> Back Home -> Setup -> Start Game
    const homeActions = root.querySelectorAll<HTMLButtonElement>('.home-actions button');
    homeActions[2]?.click(); // Play vs Computer
    fixture.detectChanges();
    expect(app.screen).toBe('setup');

    root.querySelector<HTMLButtonElement>('.preset-btn')?.click();
    fixture.detectChanges();
    const modeBtns = root.querySelectorAll<HTMLButtonElement>('.mode-grid button');
    modeBtns[1]?.click(); // Advantage
    fixture.detectChanges();
    app.setAdvantagePreset('custom');
    fixture.detectChanges();
    modeBtns[0]?.click(); // Classic
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('.back-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('home');

    // Start game via Setup button
    app.setup(1);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.setup-screen .primary-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Game topbar controls: rules, sound, settings, save & exit
    const topbarBtns = root.querySelectorAll<HTMLButtonElement>('.topbar-actions .game-icon-btn');
    topbarBtns[0]?.click(); // Rules
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.modal-close')?.click();
    fixture.detectChanges();
    topbarBtns[2]?.click(); // Sound
    fixture.detectChanges();
    topbarBtns[3]?.click(); // Settings
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.modal-close')?.click();
    fixture.detectChanges();

    // Save & exit -> Continue button -> New game replace confirmation cancel & confirm
    root.querySelector<HTMLButtonElement>('.game-topbar > .game-icon-btn')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('home');
    root.querySelector<HTMLButtonElement>('.continue-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Open setup preserving match & test replace-save modal cancel/confirm
    root.querySelectorAll<HTMLButtonElement>('.topbar-actions .game-icon-btn')[1]?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');
    root.querySelector<HTMLButtonElement>('.setup-screen .primary-button')?.click();
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(true);
    root.querySelectorAll<HTMLButtonElement>('.confirm-actions button')[1]?.click(); // Keep Saved Match
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(false);

    root.querySelector<HTMLButtonElement>('.setup-screen .primary-button')?.click();
    fixture.detectChanges();
    root.querySelectorAll<HTMLButtonElement>('.confirm-actions button')[0]?.click(); // Replace & Start
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    app.turnManager.cancelBotSchedule();
  });
});

