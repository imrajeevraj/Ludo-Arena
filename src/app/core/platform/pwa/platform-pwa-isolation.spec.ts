import { describe, expect, it, vi } from 'vitest';
import { PwaInstallService } from '../../services/pwa-install.service';
import { PlatformService } from '../platform.service';
import { PlatformPwaIsolationService } from './platform-pwa-isolation.service';

describe('P06.9 — PlatformPwaIsolationService & Native Web-Install Suppression', () => {
  it('disables Service Worker registration, unregisters stray SWs, and hides web install prompts on ANDROID_NATIVE while preserving Web PWA', async () => {
    const androidPlatform = new PlatformService({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      isPluginAvailable: () => true
    });
    const webPlatform = new PlatformService({
      isNativePlatform: () => false,
      getPlatform: () => 'web',
      isPluginAvailable: () => false
    });

    const androidIso = new PlatformPwaIsolationService(androidPlatform);
    const webIso = new PlatformPwaIsolationService(webPlatform);

    expect(androidIso.shouldEnableServiceWorker(false)).toBe(false);
    expect(webIso.shouldEnableServiceWorker(false)).toBe(true);
    expect(webIso.shouldEnableServiceWorker(true)).toBe(false);

    const unreg1 = vi.fn().mockResolvedValue(true);
    const unreg2 = vi.fn().mockRejectedValue(new Error('already removed'));
    const mockSwContainer = {
      getRegistrations: async () => [{ unregister: unreg1 }, { unregister: unreg2 }]
    };

    // Web platform never unregisters valid PWA service workers
    expect(await webIso.enforceNativeServiceWorkerCleanup(mockSwContainer)).toBe(0);
    expect(unreg1).not.toHaveBeenCalled();

    // Android Native unregisters stray service workers cleanly
    expect(await androidIso.enforceNativeServiceWorkerCleanup(mockSwContainer)).toBe(1);
    expect(unreg1).toHaveBeenCalledOnce();

    // PwaInstallService suppresses web install CTA & iOS manual hint on Android Native
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)');
    const nativePwa = new PwaInstallService(undefined, androidPlatform);
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: vi.fn().mockResolvedValue(undefined),
        userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' })
      })
    );
    expect(nativePwa.supportsManualIosInstall()).toBe(false);
    expect(nativePwa.showInstallAction()).toBe(false);
    nativePwa.ngOnDestroy();
    vi.restoreAllMocks();
  });
});
