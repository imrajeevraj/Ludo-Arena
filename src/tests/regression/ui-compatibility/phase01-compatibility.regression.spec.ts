import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { GameEngine } from '../../../app/core/engine/game-engine';
import { Player, PlayerColor } from '../../../app/core/models/game.models';
import { DiceProbabilityService } from '../../../app/core/services/dice.service';
import { GameAudioService, GameSound } from '../../../app/core/services/game-audio.service';

describe('Phase 01 UI Compatibility, Engine Edge Paths & Audio/Celebration Verification (Sections 9 & 10)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('verifies Home, Setup, 2P/3P/4P modes, Quick Preset, themes, sound toggle, rules/settings dialogs, and all 4 board orientations', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    // Home screen renders cleanly
    expect(app.screen).toBe('home');
    expect(host.querySelector('.home-screen')).toBeTruthy();

    // Theme & sound toggles persist preferences and update state
    app.toggleTheme();
    expect(app.darkTheme).toBe(true);
    expect(localStorage.getItem('ludo-arena-theme')).toBe('dark');
    app.toggleSound();
    expect(app.muted).toBe(true);
    expect(app.audio.muted).toBe(true);

    // Rules & Settings dialogs render and close cleanly
    app.showRules = true;
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(host.querySelector('.rules-list')?.textContent).toContain('three consecutive 6s');
    app.showRules = false;
    app.showSettings = true;
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(host.querySelector('.settings-modal')?.textContent).toContain('Consecutive sixes');
    app.showSettings = false;
    app.revision.update(v => v + 1);

    // Setup flows: 2P, 3P, 4P, Quick Preset, Classic & Advantage modes (Mild, Strong, Custom)
    app.setup(0);
    expect(app.screen).toBe('setup');
    for (const count of [2, 3, 4]) {
      app.setPlayerCount(count);
      expect(app.setupColors).toHaveLength(count);
    }

    app.applyYellowVsRedPreset();
    expect(app.playerCount).toBe(2);
    expect(app.setupColors).toEqual(['yellow', 'red']);

    app.setMode('advantage');
    app.setAdvantagePreset('mild');
    expect(app.activeBlueGreenSixPercent).toBe(25);
    app.setAdvantagePreset('strong');
    expect(app.activeBlueGreenSixPercent).toBe(35);
    app.setMode('classic');
    expect(app.diceService.config.advantage).toBe(false);

    // Verify all 4 anchor color orientations (red, green, yellow, blue) render board + yard + pods cleanly
    const orientations: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
    for (const anchor of orientations) {
      app.setup(0);
      app.setPlayerCount(4);
      const idx = orientations.indexOf(anchor);
      app.selectedColors = [
        orientations[idx],
        orientations[(idx + 1) % 4],
        orientations[(idx + 2) % 4],
        orientations[(idx + 3) % 4]
      ];
      app.startGame();
      app.engine.players[0].tokens = [-1, 0, 52, 57];
      app.engine.players[0].finished = 1;
      fixture.detectChanges();
      expect(host.querySelector('app-ludo-board')).toBeTruthy();
    }

    // diceDots patterns cover 1..6 and fallback
    for (const face of [1, 2, 3, 4, 5, 6, 99]) {
      expect(app.diceDots(face).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('verifies interactive DOM button clicks across Home, Setup, Game topbar, Modals, and Winner Celebration', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    // Click Home "How to Play" link and close modal via close button
    const homeLinks = host.querySelectorAll<HTMLButtonElement>('.home-links button');
    homeLinks[0]?.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(true);
    host.querySelector<HTMLButtonElement>('.modal-close')?.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(false);

    // Click Home "Game Settings" link, toggle theme & sound buttons inside modal, close via backdrop
    homeLinks[1]?.click();
    fixture.detectChanges();
    const settingButtons = host.querySelectorAll<HTMLButtonElement>('.setting-choice');
    settingButtons[0]?.click();
    settingButtons[1]?.click();
    fixture.detectChanges();
    host.querySelector<HTMLDivElement>('.modal-backdrop')?.click();
    fixture.detectChanges();
    expect(app.showSettings).toBe(false);

    // Click Home "Play Offline" button -> enters Setup screen
    host.querySelector<HTMLButtonElement>('.home-actions .primary-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');

    // Click Quick Preset, Advantage mode, Classic mode, then Start Game button
    host.querySelector<HTMLButtonElement>('.preset-btn')?.click();
    fixture.detectChanges();
    const modeButtons = host.querySelectorAll<HTMLButtonElement>('.mode-grid button');
    modeButtons[1]?.click();
    fixture.detectChanges();
    modeButtons[0]?.click();
    fixture.detectChanges();
    app.types = ['human', 'human', 'human', 'human'];
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.setup-screen .primary-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Click Game topbar How to Play, Sound, Settings, Fullscreen, and Winner modal buttons
    const topbarBtns = host.querySelectorAll<HTMLButtonElement>('.topbar-actions .game-icon-btn');
    topbarBtns[0]?.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.modal-close')?.click();
    fixture.detectChanges();
    topbarBtns[2]?.click();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.fullscreen-btn')?.click();
    fixture.detectChanges();

    // Trigger GAME_OVER and click WinnerCelebrationComponent New Setup button
    app.engine.players[0].tokens = Array(4).fill(app.engine.route.finish);
    app.engine.resolveTurn(1, 0, true);
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(app.engine.phase).toBe('GAME_OVER');
    host.querySelector<HTMLButtonElement>('app-winner-celebration .secondary-button')?.click();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');
  });

  it('verifies WinnerCelebrationComponent rendering, ranking display, Replay, Save & Exit, and valid session restoration', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;

    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();

    // Move final token to finish match -> GAME_OVER renders WinnerCelebrationComponent
    app.engine.players[0].tokens = [56, 56, 56, 55];
    app.engine.players[0].finished = 3;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [3];
    app.coordinator.restoreWaitingForTokenSelection();

    await app.selectToken(3);
    fixture.detectChanges();

    expect(app.engine.phase).toBe('GAME_OVER');
    const host = fixture.nativeElement as HTMLElement;
    const winnerModal = host.querySelector('app-winner-celebration');
    expect(winnerModal).toBeTruthy();
    expect(winnerModal?.textContent).toContain('Red Player wins!');

    // Replay match resets to WAITING_FOR_ROLL
    app.replayMatch();
    fixture.detectChanges();
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(host.querySelector('app-winner-celebration')).toBeNull();

    // Save in SELECTING_TOKEN and verify fresh App instance restores SELECTING_TOKEN + diceDisplayByPlayer cleanly
    app.engine.players[0].tokens = [5, 55, -1, -1];
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.diceDisplayByPlayer.set(1, 3);
    app.save();
    app.backHome();
    expect(app.screen).toBe('home');

    const restoredFixture = TestBed.createComponent(App);
    restoredFixture.detectChanges();
    const restoredApp = restoredFixture.componentInstance;
    expect(restoredApp.screen).toBe('game');
    expect(restoredApp.engine.phase).toBe('SELECTING_TOKEN');
    expect(restoredApp.validTokens).toEqual([0]);
    expect(restoredApp.diceResults[1]).toBe(3);
  });

  it('verifies computer-turn roll & move execution end-to-end and fullscreen toggle safety', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    app.turnManager.botRollDelayMs = 5;
    app.turnManager.botSelectDelayMs = 5;

    let rngState = 7;
    app.diceService.setRandomSource(() => {
      // First roll returns > 5/6 so Classic rolls 6, second roll returns 0.1 so Classic rolls 1
      rngState++;
      return rngState === 8 ? 0.95 : 0.1;
    });

    app.setup(0);
    app.setPlayerCount(2);
    app.types = ['computer', 'human', 'human', 'human'];
    app.startGame();

    await vi.waitFor(
      () => {
        expect(app.engine.players[0].tokens.some(pos => pos >= 0)).toBe(true);
      },
      { timeout: 1500, interval: 15 }
    );
    app.turnManager.cancelBotSchedule();

    // Fullscreen toggle handles missing/resolved browser APIs safely
    expect(() => app.toggleFullscreen()).not.toThrow();
  });

  it('verifies GameEngine and DiceProbabilityService defensive error branches', () => {
    const engine = new GameEngine();
    expect(() => engine.nextTurn()).toThrow('Cannot advance turn without at least 2 players');

    const badPlayers: Player[] = [
      { id: 0, name: 'BadId', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ];
    expect(() => engine.start(badPlayers)).toThrow();

    const blankNamePlayers: Player[] = [
      { id: 1, name: '   ', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ];
    expect(() => engine.start(blankNamePlayers)).toThrow();

    const validPlayers: Player[] = [
      { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
    ];
    engine.start(validPlayers);
    engine.currentPlayerIndex = 99; // Out-of-bounds index safely normalizes in nextTurn
    engine.nextTurn();
    expect(engine.currentPlayerIndex).toBe(1);
    engine.rollNoMove(3); // All in yard -> resolves turn to Player 1
    expect(engine.currentPlayerIndex).toBe(0);
    expect(() => engine.resolveTurn(3, -1, false)).toThrow();

    // evaluateRoll when active player already finished all 4 tokens safely advances turn
    engine.players[0].tokens = [57, 57, 57, 57];
    engine.players[0].finished = 4;
    expect(engine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
    expect(engine.phase).toBe('GAME_OVER');
    expect(() => engine.evaluateRoll(4)).toThrow();
    engine.resolveTurn(4, 0, false); // Safe no-op in GAME_OVER
    expect(engine.dice).toBeNull();

    // DiceProbabilityService validation guards
    const dice = new DiceProbabilityService();
    expect(() => dice.setPreset('invalid' as 'fair')).toThrow();
    expect(() => dice.setCustomSixPercentages(0, 50)).toThrow();
    expect(() => dice.setCustom({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 }, { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 }, -0.5)).toThrow();
    expect(() => dice.roll('purple' as PlayerColor)).toThrow();
    dice.setPreset('strong');
    expect(() => dice.roll('blue', [0])).toThrow();
    dice.setCustomSixPercentages(40, 10, 0.1);
    expect(dice.roll('blue', [6])).toBeGreaterThanOrEqual(1);
    expect(dice.roll('red', [6])).toBeGreaterThanOrEqual(1);
    dice.setRandomSource(() => 1.5);
    expect(() => dice.roll('red')).toThrow('Random source must return a value in [0, 1)');
    expect(dice.isLocked()).toBe(false);
  });

  it('verifies GameAudioService synthesizes all cue categories safely with Web Audio API', () => {
    const originalAudioContext = globalThis.AudioContext;
    class StubOscillator {
      type: OscillatorType = 'sine';
      frequency = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      connect = vi.fn();
      start = vi.fn();
      stop = vi.fn();
    }
    class StubGain {
      gain = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      connect = vi.fn();
    }
    class StubAudioContext {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createOscillator = vi.fn(() => new StubOscillator());
      createGain = vi.fn(() => new StubGain());
    }
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: StubAudioContext
    });

    try {
      const audio = new GameAudioService();
      const allSounds: GameSound[] = [
        'roll',
        'move',
        'capture',
        'home',
        'dice-activate',
        'dice-tumble',
        'dice-settle',
        'token-takeoff',
        'token-land',
        'safe-star',
        'home-entry',
        'extra-turn',
        'victory'
      ];
      for (const sound of allSounds) {
        expect(() => audio.play(sound)).not.toThrow();
      }
      audio.muted = true;
      expect(() => audio.play('victory')).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        writable: true,
        value: originalAudioContext
      });
    }
  });
});
