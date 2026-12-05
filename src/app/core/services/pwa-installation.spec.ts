import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { BeforeInstallPromptEvent, PwaInstallService } from './pwa-install.service';

describe('P05.11 — PwaInstallService Install Prompt, Standalone Mode, Offline Status & SW Updates (REC-025)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('captures beforeinstallprompt, handles accepted/dismissed outcomes honestly, and transitions to standalone on appinstalled', async () => {
    const svc = new PwaInstallService();
    expect(svc.canPromptInstall()).toBe(false);
    expect(await svc.triggerInstall()).toBe('unavailable');

    // Simulate browser beforeinstallprompt -> user dismisses first prompt
    const promptSpy1 = vi.fn().mockResolvedValue(undefined);
    const ev1 = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: promptSpy1,
      userChoice: Promise.resolve({ outcome: 'dismissed' as const, platform: 'web' })
    }) as BeforeInstallPromptEvent;
    window.dispatchEvent(ev1);

    expect(ev1.defaultPrevented).toBe(true);
    expect(svc.canPromptInstall()).toBe(true);
    expect(svc.showInstallAction()).toBe(true);
    expect(await svc.triggerInstall()).toBe('dismissed');
    expect(promptSpy1).toHaveBeenCalledOnce();
    expect(svc.canPromptInstall()).toBe(false);

    // Second beforeinstallprompt -> user accepts -> appinstalled marks standalone
    const promptSpy2 = vi.fn().mockResolvedValue(undefined);
    const ev2 = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: promptSpy2,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
    }) as BeforeInstallPromptEvent;
    window.dispatchEvent(ev2);
    expect(await svc.triggerInstall()).toBe('accepted');

    window.dispatchEvent(new Event('appinstalled'));
    expect(svc.isStandalone()).toBe(true);
    expect(svc.showInstallAction()).toBe(false);
    expect(await svc.triggerInstall()).toBe('unavailable');

    // Online / offline transitions
    window.dispatchEvent(new Event('offline'));
    expect(svc.isOnline()).toBe(false);
    window.dispatchEvent(new Event('online'));
    expect(svc.isOnline()).toBe(true);

    svc.ngOnDestroy();
  });

  it('provides manual iOS install guidance when applicable and integrates with SwUpdate VERSION_READY', async () => {
    const versionUpdates$ = new Subject<VersionEvent>();
    const activateUpdate = vi.fn().mockResolvedValue(true);
    const mockSwUpdate = {
      isEnabled: true,
      versionUpdates: versionUpdates$.asObservable(),
      activateUpdate
    } as unknown as SwUpdate;

    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
    );

    const svc = new PwaInstallService(mockSwUpdate);
    expect(svc.supportsManualIosInstall()).toBe(true);
    expect(svc.showInstallAction()).toBe(true);
    expect(await svc.triggerInstall()).toBe('manual-guidance');
    expect(svc.showManualInstallGuidance()).toBe(true);
    svc.dismissManualGuidance();
    expect(svc.showManualInstallGuidance()).toBe(false);

    // Emit VERSION_READY from SwUpdate
    expect(svc.updateAvailable()).toBe(false);
    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' }
    });
    expect(svc.updateAvailable()).toBe(true);
    await svc.activateUpdate();
    expect(activateUpdate).toHaveBeenCalledOnce();
    expect(svc.updateAvailable()).toBe(false);

    // Handle activateUpdate rejection & missing SwUpdate gracefully
    activateUpdate.mockRejectedValueOnce(new Error('SW update failed'));
    expect(await svc.activateUpdate()).toBe(false);
    const noSwSvc = new PwaInstallService();
    expect(await noSwSvc.activateUpdate()).toBe(false);

    // Handle prompt() rejection gracefully as dismissed without throwing
    const rejectPromptEvt = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn().mockRejectedValue(new Error('User gesture expired')),
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
    }) as BeforeInstallPromptEvent;
    window.dispatchEvent(rejectPromptEvt);
    expect(await noSwSvc.triggerInstall()).toBe('dismissed');

    noSwSvc.ngOnDestroy();
    svc.ngOnDestroy();

    // Verify matchMedia('(display-mode: standalone)') initial detection and live 'change' event
    const listenerRef: { changeHandler?: (ev: MediaQueryListEvent) => void } = {};
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        addEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => {
          listenerRef.changeHandler = cb;
        },
        removeEventListener: vi.fn()
      }))
    });
    try {
      const standaloneSvc = new PwaInstallService();
      expect(standaloneSvc.isStandalone()).toBe(true);
      expect(standaloneSvc.supportsManualIosInstall()).toBe(false);
      expect(await standaloneSvc.triggerInstall()).toBe('unavailable');
      listenerRef.changeHandler?.({ matches: false } as MediaQueryListEvent);
      expect(standaloneSvc.isStandalone()).toBe(false);
      standaloneSvc.ngOnDestroy();
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: origMatchMedia
      });
    }
  });
});
