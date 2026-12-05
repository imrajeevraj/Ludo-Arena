import { Subject } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { PREFS_STORAGE_KEY } from '../../../app/core/models/preferences.models';
import { SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';
import { GameAudioService } from '../../../app/core/services/game-audio.service';
import { BeforeInstallPromptEvent } from '../../../app/core/services/pwa-install.service';

describe('P05.1, P05.4 & P05.8 — Theme Persistence Isolation, Visual Quality, Volume, Setup Controls & Session Confirmations', () => {
  const versionUpdates$ = new Subject<VersionEvent>();
  const activateUpdate = vi.fn().mockResolvedValue(true);

  beforeEach(() => {
    localStorage.clear();
    activateUpdate.mockClear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        {
          provide: SwUpdate,
          useValue: {
            isEnabled: true,
            versionUpdates: versionUpdates$.asObservable(),
            activateUpdate
          }
        }
      ]
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('exercises Home topbar, PWA install/update banners, Setup sliders/selects/reset, Settings session buttons, and preference reload', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
    );

    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    // 1. SwUpdate VERSION_READY banner in app.html
    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'v1' },
      latestVersion: { hash: 'v2' }
    });
    app.revision.update(v => v + 1);
    fixture.detectChanges();
    const updateBtn = host.querySelector<HTMLButtonElement>('.update-banner .banner-btn')!;
    expect(updateBtn).toBeTruthy();
    updateBtn.click();
    await fixture.whenStable();
    expect(activateUpdate).toHaveBeenCalledOnce();

    // 2. iOS manual install link & hint banner in app.html
    const installLink = host.querySelector<HTMLButtonElement>('.install-link-btn')!;
    expect(installLink).toBeTruthy();
    installLink.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(app.pwaInstall.showManualInstallGuidance()).toBe(true);
    host.querySelector<HTMLButtonElement>('.install-hint-card .banner-btn')!.click();
    fixture.detectChanges();
    expect(app.pwaInstall.showManualInstallGuidance()).toBe(false);

    // Also verify accepted beforeinstallprompt announcement
    const promptEvt = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
    }) as BeforeInstallPromptEvent;
    window.dispatchEvent(promptEvt);
    await app.installPwa();
    expect(app.announcement).toContain('installation accepted');

    // 3. Home topbar controls: theme, rules, settings
    const topbarControls = host.querySelectorAll<HTMLButtonElement>('.home-topbar-controls .round-control');
    topbarControls[1].click(); // toggleTheme
    fixture.detectChanges();
    expect(app.darkTheme).toBe(true);
    topbarControls[2].click(); // openRules
    fixture.detectChanges();
    expect(app.showRules).toBe(true);
    app.closeModal();
    topbarControls[3].click(); // openSettings
    fixture.detectChanges();
    expect(app.showSettings).toBe(true);

    // 4. Settings: visualQuality & audioVolume persistence + reload & external sync
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ sentinel: 'untouched' }));
    const qualitySelect = host.querySelector<HTMLSelectElement>('select[name="visualQuality"]')!;
    qualitySelect.value = 'LOW';
    qualitySelect.dispatchEvent(new Event('change'));
    const volumeSlider = host.querySelector<HTMLInputElement>('input[name="audioVolume"]')!;
    expect(volumeSlider.type).toBe('range');
    expect(volumeSlider.classList.contains('arena-slider')).toBe(true);
    expect(host.querySelector('.modal-sticky-header .modal-close')).not.toBeNull();
    expect(document.documentElement.classList.contains('dark-theme')).toBe(app.darkTheme);
    volumeSlider.value = '50';
    volumeSlider.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(app.visualQuality).toBe('LOW');
    expect(app.audioVolumePercent).toBe(50);
    expect(volumeSlider.style.getPropertyValue('--slider-pct')).toBe('50%');
    expect(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!)).toEqual({ sentinel: 'untouched' });

    // Reload preferences & external sync with stored visualQuality & volume
    const reloadedPrefs = app.preferences.loadAndMigrate();
    expect(reloadedPrefs.visualQuality).toBe('LOW');
    expect(reloadedPrefs.volume).toBe(0.5);
    app.preferences.syncFromExternalStorage();
    expect(app.preferences.volume()).toBe(0.5);

    // Switch Settings -> Rules via About shortcut
    host.querySelector<HTMLButtonElement>('.about-section .text-control')!.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(true);
    app.closeModal();

    // 5. Setup screen DOM controls: setup-rules-btn, setupDifficulty, setupMaxSixes, range sliders, reset-prob-btn
    localStorage.removeItem(SAVE_STORAGE_KEY);
    app.setup(0);
    fixture.detectChanges();

    host.querySelector<HTMLButtonElement>('.setup-rules-btn')!.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(true);
    app.closeModal();
    fixture.detectChanges();

    const setupDiff = host.querySelector<HTMLSelectElement>('select[name="setupDifficulty"]')!;
    setupDiff.value = 'hard';
    setupDiff.dispatchEvent(new Event('change'));
    const setupSixes = host.querySelector<HTMLSelectElement>('select[name="setupMaxSixes"]')!;
    setupSixes.value = '0';
    setupSixes.dispatchEvent(new Event('change'));

    app.setMode('advantage');
    app.setAdvantagePreset('custom');
    fixture.detectChanges();

    const rangeInputs = host.querySelectorAll<HTMLInputElement>('.prob-control-row input[type="range"]');
    rangeInputs[0].value = '60';
    rangeInputs[0].dispatchEvent(new Event('input'));
    rangeInputs[1].value = '15';
    rangeInputs[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(app.activeBlueGreenSixPercent).toBe(60);
    expect(app.activeRedYellowSixPercent).toBe(15);
    expect(app.activeRedYellowOtherFacePercent).toBeCloseTo(17, 1);

    host.querySelector<HTMLButtonElement>('.reset-prob-btn')!.click();
    fixture.detectChanges();
    expect(app.customBlueSix).toBe(35);
    expect(app.customRedSix).toBe(8);

    // 6. Start game -> Settings Session buttons (Save & Exit, Continue Saved Match, Discard Saved Match, Restart Match)
    app.setMode('classic');
    app.startGame();
    fixture.detectChanges();

    // Open Settings during active game -> click Save & Exit session button
    app.openSettings();
    fixture.detectChanges();
    const gameSessionBtns = host.querySelectorAll<HTMLButtonElement>('.session-actions-grid .session-btn');
    gameSessionBtns[0].click(); // Save & Exit
    fixture.detectChanges();
    expect(app.screen).toBe('home');
    expect(app.hasResumableMatch()).toBe(true);

    // Open Settings on Home with saved match -> click Continue Saved Match
    app.openSettings();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.session-actions-grid .primary-button')!.click();
    fixture.detectChanges();
    expect(app.screen).toBe('game');

    // Open Settings in Game -> click Restart Match -> Cancel first, then Confirm
    app.openSettings();
    fixture.detectChanges();
    host.querySelectorAll<HTMLButtonElement>('.session-actions-grid .session-btn')[1].click();
    fixture.detectChanges();
    expect(app.pendingConfirmAction).toBe('restart-match');
    host.querySelector<HTMLButtonElement>('.discard-confirm-modal .secondary-button')!.click(); // Cancel
    fixture.detectChanges();
    expect(app.pendingConfirmAction).toBeNull();

    app.requestRestartMatch();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.discard-confirm-modal .primary-button')!.click(); // Confirm
    fixture.detectChanges();
    expect(app.screen).toBe('setup');

    // Save a match again and test Discard Saved Match from Settings on Home
    app.startGame();
    app.backHome();
    app.openSettings();
    fixture.detectChanges();
    host.querySelector<HTMLButtonElement>('.session-actions-grid .secondary-button')!.click();
    fixture.detectChanges();
    expect(app.pendingConfirmAction).toBe('discard-save');
    host.querySelector<HTMLButtonElement>('.discard-confirm-modal .primary-button')!.click();
    fixture.detectChanges();
    expect(app.hasResumableMatch()).toBe(false);
  });

  it('pre-warms GameAudioService AudioContext safely without throwing', () => {
    const origCtx = globalThis.AudioContext;
    const resumeSpy = vi.fn().mockResolvedValue(undefined);
    class StubCtx {
      state = 'suspended';
      resume = resumeSpy;
    }
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      writable: true,
      value: StubCtx
    });
    try {
      const audio = new GameAudioService();
      audio.warmUp();
      expect(resumeSpy).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(globalThis, 'AudioContext', {
        configurable: true,
        writable: true,
        value: origCtx
      });
    }
  });
});
