import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../app/core/animation/animation-clock';
import { CAREER_BACKEND } from '../../app/core/career/career.service';
import { createProfile, emptyLedger } from '../../app/core/career/career-ledger';
import { SAVE_STORAGE_KEY } from '../../app/core/models/persistence.models';
import { PREFS_STORAGE_KEY } from '../../app/core/models/preferences.models';
import type { CareerBackend } from '../../app/core/career/career-storage';

function createMemoryCareerBackend(initialLedgerJson: string | null = null): CareerBackend {
  let raw = initialLedgerJson;
  return {
    async transact<T>(op: (current: string | null) => { result: T; write?: string }): Promise<T> {
      const out = op(raw);
      if (out.write !== undefined) raw = out.write;
      return out.result;
    }
  };
}

describe('App & GameSessionFacade End-to-End Workflows — Radial Arenas, Career, Settings, Rank Banner & Sync', () => {
  let clock: ManualFrameClock;

  beforeEach(async () => {
    localStorage.clear();
    clock = new ManualFrameClock(0);
    const seed = emptyLedger('personal');
    createProfile(seed, 'profile-00000000-0000-4000-8000-000000000001', 'Captain Aria', 1, 'red');
    createProfile(seed, 'profile-00000000-0000-4000-8000-000000000002', 'Pilot Zane', 2, 'blue');

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock },
        { provide: CAREER_BACKEND, useValue: createMemoryCareerBackend(JSON.stringify(seed)) }
      ]
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('opens Career screen, configures 6-player setup with profiles & per-seat AI skill, and opens Rules/Settings modals', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    // Open Career screen via Home DOM link and return Home
    const rootEl = fixture.nativeElement as HTMLElement;
    Array.from(rootEl.querySelectorAll<HTMLButtonElement>('.home-links button'))
      .find(b => b.textContent?.includes('Career'))!
      .click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(rootEl.querySelector('.career-header button')).not.toBeNull();
    });
    expect(app.screen).toBe('career');
    rootEl.querySelector<HTMLButtonElement>('.career-header button')!.click();
    fixture.detectChanges();
    expect(app.screen).toBe('home');

    // Verify Home screen omits the removed arena selection cards and exposes only the 3 primary game modes
    expect(rootEl.querySelector('.home-arenas')).toBeNull();
    expect(rootEl.querySelector('.arena-mode-row')).toBeNull();
    expect(rootEl.querySelectorAll('.home-actions button')).toHaveLength(3);

    // Click Play Offline and select 6 Players via Players at Table
    rootEl.querySelector<HTMLButtonElement>('.home-actions button')!.click();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');
    expect(rootEl.querySelector('.arena-mode-row')).toBeNull();
    const countSelect = rootEl.querySelector<HTMLSelectElement>('select[name="playerCount"]')!;
    countSelect.value = '6';
    countSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(app.playerCount).toBe(6);
    expect(app.resolvedBoard.boardId).toBe('hexagonal-arena');

    // Friends pass-and-play & Quick Duel preset
    app.setupFriendsPassAndPlay();
    expect(app.playerCount).toBe(4);
    expect(app.humanSeatCount).toBe(4);
    app.applyYellowVsRedPreset();
    expect(app.playerCount).toBe(2);
    expect(app.selectedColors.slice(0, 2)).toEqual(['yellow', 'red']);

    // Configure 6-player table with Career profile + per-seat computer skill via DOM selects
    await app.career.refresh();
    app.setup(0);
    app.setPlayerCount(6);
    app.onPlayerTypeChange(1, 'computer');
    fixture.detectChanges();

    const skillSelect = rootEl.querySelector<HTMLSelectElement>('#player-difficulty-1')!;
    skillSelect.value = 'hard';
    skillSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(app.seatDifficulties[1]).toBe('hard');

    const profileSelect0 = rootEl.querySelector<HTMLSelectElement>('#player-profile-0')!;
    profileSelect0.value = 'profile-00000000-0000-4000-8000-000000000001';
    profileSelect0.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(app.playerNames[0]).toBe('Captain Aria');
    // Duplicate profile selection on seat 2 is ignored
    app.selectCareerProfile(2, 'profile-00000000-0000-4000-8000-000000000001');
    expect(app.profileIds[2]).toBeNull();

    // Exercise setup mode/preset/consent DOM controls
    app.setPlayerCount(4);
    app.setMode('advantage');
    fixture.detectChanges();
    const presetSel = rootEl.querySelector<HTMLSelectElement>('select[name="advantagePreset"]')!;
    presetSel.value = 'mild';
    presetSel.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const consentCheckbox = rootEl.querySelector<HTMLInputElement>('.setup-screen input[type="checkbox"]')!;
    consentCheckbox.checked = true;
    consentCheckbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(app.sharedRulesAccepted()).toBe(true);

    // Exercise Rules and Settings modals via DOM selects/buttons
    app.openRules();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('OFFICIAL ARENA GUIDE');

    app.openSettings();
    fixture.detectChanges();
    const speedSel = rootEl.querySelector<HTMLSelectElement>('select[name="animationSpeed"]')!;
    speedSel.value = 'fast';
    speedSel.dispatchEvent(new Event('change'));
    const diffSel = rootEl.querySelector<HTMLSelectElement>('select[name="difficulty"]')!;
    diffSel.value = 'hard';
    diffSel.dispatchEvent(new Event('change'));
    const sixesSel = rootEl.querySelector<HTMLSelectElement>('select[name="maxConsecutiveSixes"]')!;
    sixesSel.value = '0';
    sixesSel.dispatchEvent(new Event('change'));
    app.onVisualQualityChange('BALANCED');
    app.onAudioVolumeChange('50');
    app.onAudioVolumeChange('not-a-number');
    app.toggleTheme();
    app.toggleSound();
    app.toggleSound();
    Array.from(rootEl.querySelectorAll<HTMLButtonElement>('.setting-choice'))
      .find(b => b.textContent?.includes('On') || b.textContent?.includes('Off'))!
      .click();
    app.toggleHaptics();
    app.closeModal();
    fixture.detectChanges();

    expect(app.animationSpeed).toBe('fast');
    expect(app.visualQuality).toBe('BALANCED');
    expect(app.audioVolumePercent).toBe(50);
  });

  it('runs a 6-player radial game, animates radial moves, shows mid-match rank banner, and handles fullscreen', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(0);
    app.setPlayerCount(6);
    app.startGame();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-radial-board')).not.toBeNull();
    });

    expect(app.screen).toBe('game');
    expect(app.engine.boardId).toBe('hexagonal-arena');
    expect(fixture.nativeElement.querySelector('app-radial-board')).not.toBeNull();

    // Advance Player 1's 4th token to finish in a 6-player match (game continues -> triggers Rank Banner!)
    const finishPos = app.engine.route.finish;
    app.engine.players[0].tokens = [finishPos, finishPos, finishPos, finishPos - 1];
    app.engine.players[0].finished = 3;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [3];
    app.coordinator.restoreWaitingForTokenSelection();

    const movePromise = app.selectToken(3, 'human', true);
    clock.flushAll(60, 4000);
    await movePromise;
    fixture.detectChanges();

    expect(app.engine.players[0].finished).toBe(4);
    expect(app.engine.phase).not.toBe('GAME_OVER');
    expect(app.activeRankBanner()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.rank-banner-stage')).not.toBeNull();

    // Auto-dismiss banner via scheduler
    clock.flushAll(60, 5000);
    fixture.detectChanges();
    expect(app.activeRankBanner()).toBeNull();

    // Exercise Web & Android fullscreen toggles
    const reqFs = vi.fn().mockResolvedValue(undefined);
    const exitFs = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: reqFs,
      configurable: true
    });
    Object.defineProperty(document, 'exitFullscreen', {
      value: exitFs,
      configurable: true
    });
    app.toggleFullscreen();
    await Promise.resolve();
    expect(reqFs).toHaveBeenCalled();

    vi.spyOn(app.platform, 'isAndroidNative').mockReturnValue(true);
    vi.spyOn(app.systemUi, 'toggleImmersiveMode').mockResolvedValue(true);
    app.toggleFullscreen();
    await Promise.resolve();
    expect(app.isFullscreen).toBe(true);
  });

  it('handles confirmation dialogs, unsupported save replacement, multi-tab conflicts, and facade guards', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    // Reject invalid board configuration in facade
    const badRes = app.sessionFacade.createAndStartSession({
      players: [{ id: 1, name: 'Solo', color: 'red', type: 'human' }],
      gameMode: 'classic',
      advantagePreset: 'strong',
      difficulty: 'medium',
      maxConsecutiveSixes: 3,
      extraTurnOnCapture: true
    });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.detail).toBe('INVALID_BOARD_CONFIGURATION');
    }

    // Start match, pause via openSetupPreservingActiveMatch, trigger Replace Save dialog
    app.setup(0);
    app.startGame();
    fixture.detectChanges();
    expect(app.sessionFacade.captureEngineSnapshot().players).toHaveLength(4);

    app.openSetupPreservingActiveMatch();
    fixture.detectChanges();
    expect(app.screen).toBe('setup');
    expect(app.hasResumableMatch()).toBe(true);

    app.requestStartGame();
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(true);
    expect(fixture.nativeElement.querySelector('#replace-save-title')).not.toBeNull();

    app.cancelReplaceSaveConfirm();
    expect(app.showReplaceSaveConfirm).toBe(false);

    app.requestStartGame();
    app.confirmReplaceAndStartGame();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Pending confirmation dialogs: save-and-exit, restart-match, discard-save
    app.requestSaveAndExitMatch();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#session-confirm-title')?.textContent).toContain('Save');
    app.cancelPendingSessionAction();
    expect(app.pendingConfirmAction).toBeNull();

    app.requestSaveAndExitMatch();
    app.confirmPendingSessionAction();
    fixture.detectChanges();
    expect(app.screen).toBe('home');

    app.requestDiscardSavedMatch();
    fixture.detectChanges();
    app.confirmPendingSessionAction();
    fixture.detectChanges();
    expect(app.hasResumableMatch()).toBe(false);

    // Unsupported future schema version banner on Home
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ version: 99, sessionId: 'future-save-001' }));
    app.sessionFacade.refreshStoredSummaries();
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(app.unsupportedSaveVersion()).toBe(99);
    expect(fixture.nativeElement.textContent).toContain('v99');
    app.discardSavedMatch();
    fixture.detectChanges();
    expect(app.unsupportedSaveVersion()).toBeNull();

    // Multi-tab external update & external discard handling + storage events
    app.setup(0);
    app.startGame();
    fixture.detectChanges();

    const storedRaw = localStorage.getItem(SAVE_STORAGE_KEY)!;
    const parsed = JSON.parse(storedRaw);
    parsed.revision += 5;
    parsed.lastWriterTabId = 'tab-remote-peer';
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(parsed));

    window.dispatchEvent(new StorageEvent('storage', { key: PREFS_STORAGE_KEY }));
    window.dispatchEvent(new StorageEvent('storage', { key: SAVE_STORAGE_KEY }));
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    expect(app.multiTabConflict()?.kind).toBe('EXTERNAL_UPDATE');
    const conflictButtons = fixture.nativeElement.querySelectorAll(
      '.conflict-banner .banner-btn'
    ) as NodeListOf<HTMLButtonElement>;
    expect(conflictButtons.length).toBe(2);
    // Click Save Here button in conflict banner
    conflictButtons[1].click();
    fixture.detectChanges();
    expect(app.multiTabConflict()).toBeNull();

    // Trigger EXTERNAL_UPDATE again and click Sync Latest button
    const updatedRaw = localStorage.getItem(SAVE_STORAGE_KEY)!;
    const updatedParsed = JSON.parse(updatedRaw);
    updatedParsed.revision += 3;
    updatedParsed.lastWriterTabId = 'tab-remote-peer-2';
    delete updatedParsed.engine.stats;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(updatedParsed));
    app.sessionFacade.handleExternalStorageCheck();
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.conflict-banner .banner-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(app.multiTabConflict()).toBeNull();

    // External discard -> resolveMultiTabSync falls back to Home
    localStorage.removeItem(SAVE_STORAGE_KEY);
    app.sessionFacade.handleExternalStorageCheck();
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    expect(app.multiTabConflict()?.kind).toBe('EXTERNAL_DISCARD');
    app.resolveMultiTabSync();
    fixture.detectChanges();
    expect(app.screen).toBe('home');

    // Career hard-AI 1-human match completion, careerRewards(), and retryCareerCompletion()
    await app.career.refresh();
    app.setup(1);
    app.difficulty = 'hard';
    app.selectCareerProfile(0, 'profile-00000000-0000-4000-8000-000000000001');
    app.startGame();
    const fin = app.engine.route.finish;
    app.engine.players[0].tokens = [fin, fin, fin, fin - 1];
    app.engine.players[0].finished = 3;
    app.engine.dice = 1;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [3];
    app.coordinator.restoreWaitingForTokenSelection();
    const winMove = app.selectToken(3, 'human', true);
    clock.flushAll(60, 4000);
    await winMove;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(app.careerRewards()).toContain('Captain Aria earned');
    });
    expect(app.engine.phase).toBe('GAME_OVER');
    expect(app.careerRewards()).toContain('Captain Aria earned');
    app.sessionFacade.retryCareerCompletion();
    app.backHome();
    fixture.detectChanges();
    expect(app.hasCompletedMatch()).toBe(true);
    (fixture.nativeElement.querySelector('.replay-home-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    app.requestRestartMatch();
    app.confirmPendingSessionAction();
    expect(app.screen).toBe('setup');
  });
});
