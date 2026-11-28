import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { LudoBoardComponent } from '../../../app/features/game/ludo-board.component';
import { WinnerCelebrationComponent } from '../../../app/features/game/winner-celebration.component';

describe('P05.1, P05.5 & P05.6 — Design System Assets, Yard/Board Selection Labels & Winner Standings', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('renders original SVG brand/mode/avatar assets and describes yard-release, capture, safe-star, and step legal moves accurately', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    // Home SVG crest & status strip
    expect(host.querySelector('img.brand-crest')?.getAttribute('src')).toBe(
      'assets/branding/ludo-arena-logo.svg'
    );
    expect(host.querySelector('.home-status-strip')?.textContent).toContain('Offline');

    // Setup SVG mode illustrations & player avatars
    app.setup(0);
    fixture.detectChanges();
    expect(host.querySelectorAll('img.mode-illust')).toHaveLength(2);
    expect(host.querySelectorAll('img.seat-avatar')).toHaveLength(4);

    // Start 2P match and configure 4 distinct legal-move categories simultaneously on dice = 6:
    // Token 0: in yard (-1) -> Exit Yard ★
    // Token 1: pos 2 -> +6 = pos 8 (safe star [2,6]) -> Safe ★
    // Token 2: pos 21 -> +6 = pos 27 (opponent Yellow at pos 1 = COMMON_PATH[27]) -> Capture!
    // Token 3: pos 10 -> +6 = pos 16 (normal route step) -> Step +6
    app.setPlayerCount(2);
    app.startGame();
    app.engine.players[0].tokens = [-1, 2, 21, 10];
    app.engine.players[1].tokens = [1, -1, -1, -1];
    app.engine.dice = 6;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0, 1, 2, 3];
    app.coordinator.restoreWaitingForTokenSelection();
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const boardComp = fixture.debugElement.query(By.directive(LudoBoardComponent))
      .componentInstance as LudoBoardComponent;
    const options = boardComp.legalMoveOptions();
    expect(options.map(o => o.shortLabel)).toEqual([
      'Token 1 · Exit Yard ★',
      'Token 2 · Safe ★',
      'Token 3 · Capture!',
      'Token 4 · Step +6'
    ]);

    // Click legal yard slot button directly to release Token 1
    const yardSelectBtn = host.querySelector<HTMLButtonElement>('.yard-slot-btn.can-select')!;
    expect(yardSelectBtn).toBeTruthy();
    expect(yardSelectBtn.getAttribute('aria-label')).toContain('legal move');
    yardSelectBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(app.engine.players[0].tokens[0]).toBe(0);

    // Verify WinnerCelebrationComponent includes unranked trailing player in orderedStandings
    app.engine.players[0].tokens = [57, 57, 57, 57];
    app.engine.players[0].finished = 4;
    app.engine.ranking = [1]; // Player 2 has not yet been pushed to ranking array
    app.engine.phase = 'GAME_OVER';
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const winnerComp = fixture.debugElement.query(By.directive(WinnerCelebrationComponent))
      .componentInstance as WinnerCelebrationComponent;
    expect(winnerComp.orderedStandings()).toHaveLength(2);
    expect(winnerComp.winnerColor()).toBe('red');
  });

  it('covers board token visual states (HOME, ENTERING_HOME, FINISHED, STACKED, legacy movingToken), easy/rolling/moving pod badges, and input validation guards', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    // Validation & clamping guards in Setup
    app.setup(1);
    app.difficulty = 'easy';
    app.setMode('advantage');
    app.setAdvantagePreset('custom');
    app.onCustomBlueInput('140'); // Clamps to 99 with notice
    app.onCustomRedInput('0'); // Clamps to 1 with notice
    expect(app.customBlueSix).toBe(99);
    expect(app.customRedSix).toBe(1);
    expect(app.customProbabilityNotice).toContain('adjusted');

    // Duplicate color blocks canStartGame()
    app.selectedColors = ['red', 'red', 'green', 'blue'];
    expect(app.canStartGame()).toBe(false);
    app.requestStartGame();
    expect(app.screen).toBe('setup');

    // Non-finite custom probability blocks canStartGame()
    app.selectedColors = ['red', 'yellow', 'green', 'blue'];
    app.onCustomBlueInput('NaN');
    expect(app.customProbabilityError).toContain('finite');
    expect(app.canStartGame()).toBe(false);

    // Valid config -> start game and exercise board/pod states
    app.resetCustomProbabilities();
    app.startGame();
    app.turnManager.cancelBotSchedule();

    // Exercise onAudioVolumeChange NaN guard & null confirmPendingSessionAction
    const prevVol = app.audioVolumePercent;
    app.onAudioVolumeChange('not-a-number');
    expect(app.audioVolumePercent).toBe(prevVol);
    app.confirmPendingSessionAction();
    app.cancelPendingSessionAction();

    // Place tokens in ENTERING_HOME (53), FINISHED (57), STACKED (two at 8), and legacy movingToken
    app.engine.players[0].tokens = [53, 57, 8, 8];
    app.engine.players[0].finished = 1;
    app.movingToken = { playerId: 2, token: 0, color: 'yellow', row: 6, col: 12 };
    app.engine.currentPlayerIndex = 1; // Computer (AI·EASY)
    app.engine.phase = 'MOVING';
    app.animatingMove = true;
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const yellowPanel = host.querySelector('app-player-panel.panel-yellow')!;
    expect(yellowPanel.textContent).toContain('AI·EASY');
    expect(yellowPanel.textContent).toContain('MOVING...');

    app.animatingMove = false;
    app.engine.phase = 'ROLLING';
    app.rolling = true;
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(yellowPanel.textContent).toContain('ROLLING...');

    const boardComp = fixture.debugElement.query(By.directive(LudoBoardComponent))
      .componentInstance as LudoBoardComponent;
    expect(boardComp.getCellCenter(7, 7).xPercent).toBeCloseTo(50, 2);
    boardComp.selectYardToken(null);
    boardComp.selectCell(0, 0); // Empty quadrant cell no-op

    // Mock non-zero bounding rect on board element to exercise measureBoard() positive dimensions
    const boardNative = fixture.nativeElement.querySelector('.board') as HTMLElement;
    vi.spyOn(boardNative, 'getBoundingClientRect').mockReturnValue({
      width: 480,
      height: 480,
      top: 0,
      left: 0,
      right: 480,
      bottom: 480,
      x: 0,
      y: 0,
      toJSON: () => ({})
    });
    boardComp.measureBoard();
    expect(boardComp.boardBounds()).toEqual({ width: 480, height: 480 });

    // Exercise App setters, fullscreen request/exit branches, defensive roll/select guards, and pagehide/pageshow
    app.darkTheme = true;
    expect(app.darkTheme).toBe(true);
    app.darkTheme = false;
    expect(app.darkTheme).toBe(false);
    app.muted = true;
    expect(app.muted).toBe(true);
    app.muted = false;

    // Roll/select early-exit guards
    app.rolling = true;
    await app.rollDice(1, true);
    await app.selectToken(0, 'human');
    app.rolling = false;
    app.engine.phase = 'SELECTING_TOKEN';
    app.engine.currentPlayerIndex = 0;
    await app.selectToken(99, 'human'); // Invalid token index guard

    // Fullscreen request & exit branches
    const reqFs = vi.fn().mockResolvedValue(undefined);
    const exitFs = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: reqFs
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFs
    });
    app.toggleFullscreen();
    await Promise.resolve();
    expect(reqFs).toHaveBeenCalledOnce();
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => document.documentElement
    });
    app.toggleFullscreen();
    await Promise.resolve();
    expect(exitFs).toHaveBeenCalledOnce();
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => null
    });

    // Background pagehide / pageshow lifecycle handlers while in game
    app.engine.phase = 'WAITING_FOR_ROLL';
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));

    // Unsupported version on resumeSavedMatch() & startGame() guards
    localStorage.setItem('ludo-arena-save', JSON.stringify({ version: 99 }));
    expect(app.resumeSavedMatch()).toBe(false);
    expect(app.announcement).toContain('v99');
    localStorage.removeItem('ludo-arena-save');
    app.playerCount = 1;
    app.startGame();
    expect(app.canStartGame()).toBe(false);

    // Exercise AnimationQualityService hysteresis (HIGH -> BALANCED -> LOW -> BALANCED -> HIGH) & custom HapticProvider
    const q = app.animationQuality;
    q.setMode('AUTO');
    q.adaptiveTier.set('HIGH');
    q.recordFrameInterval(500); // Ignored tab-backgrounding gap
    for (let i = 0; i < 25; i++) q.recordFrameInterval(32); // Step down twice to LOW
    expect(q.adaptiveTier()).toBe('LOW');
    for (let i = 0; i < 125; i++) q.recordFrameInterval(14); // Step back up twice to HIGH
    expect(q.adaptiveTier()).toBe('HIGH');

    const hapticEvents: string[] = [];
    q.setHapticProvider({ trigger: ev => hapticEvents.push(ev) });
    q.triggerHaptic('CAPTURE', true);
    q.triggerHaptic('CAPTURE', false);
    expect(hapticEvents).toEqual(['CAPTURE']);
    q.setHapticProvider({
      trigger: () => {
        throw new Error('Haptic hardware unavailable');
      }
    });
    expect(() => q.triggerHaptic('VICTORY', true)).not.toThrow();
    q.setHapticProvider(null);

    // Exercise GameAudioService suspendForBackground & resumeFromForeground
    const origAudio = globalThis.AudioContext;
    class LifecycleStubAudioCtx {
      state = 'running';
      currentTime = 0;
      destination = {};
      suspend = () => {
        this.state = 'suspended';
        return Promise.resolve();
      };
      resume = () => {
        this.state = 'running';
        return Promise.resolve();
      };
      createOscillator = () => ({
        type: 'sine',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        start: () => {},
        stop: () => {},
        disconnect: () => {},
        onended: null
      });
      createGain = () => ({
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
        disconnect: () => {}
      });
    }
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: LifecycleStubAudioCtx
    });
    try {
      app.audio.muted = false;
      app.audio.play('roll');
      expect(app.audio.activeVoiceCount()).toBeGreaterThanOrEqual(1);
      app.audio.suspendForBackground();
      expect(app.audio.activeVoiceCount()).toBe(0);
      app.audio.resumeFromForeground();
    } finally {
      Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        writable: true,
        value: origAudio
      });
    }
  });
});
