import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PlatformService,
  createDefaultEnvironmentProbe,
  detectRuntimePlatform,
  isNativeAndroidRuntime
} from './platform.service';

describe('P06.2 — PlatformService & Runtime Platform Classification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('distinguishes WEB, PWA standalone, and ANDROID_NATIVE accurately', () => {
    const webSvc = new PlatformService({
      isNativePlatform: () => false,
      getPlatform: () => 'web',
      isPluginAvailable: () => false,
      isStandaloneDisplayMode: () => false
    });
    expect(webSvc.platform()).toBe('WEB');
    expect(webSvc.isWebBrowser()).toBe(true);
    expect(webSvc.isPwaStandalone()).toBe(false);
    expect(webSvc.isAndroidNative()).toBe(false);
    expect(webSvc.shouldRegisterServiceWorker()).toBe(true);
    expect(webSvc.isPluginAvailable('Haptics')).toBe(false);
    webSvc.ngOnDestroy();

    const pwaSvc = new PlatformService({
      isNativePlatform: () => false,
      getPlatform: () => 'web',
      isPluginAvailable: () => false,
      isStandaloneDisplayMode: () => true
    });
    expect(pwaSvc.platform()).toBe('PWA');
    expect(pwaSvc.isPwaStandalone()).toBe(true);
    expect(pwaSvc.isAndroidNative()).toBe(false);
    expect(pwaSvc.shouldRegisterServiceWorker()).toBe(true);
    pwaSvc.ngOnDestroy();

    const androidProbe = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      isPluginAvailable: (name: string) => name === 'DurableCheckpoint',
      isStandaloneDisplayMode: () => false
    };
    expect(detectRuntimePlatform(androidProbe)).toBe('ANDROID_NATIVE');
    expect(isNativeAndroidRuntime(androidProbe)).toBe(true);

    const androidSvc = new PlatformService(androidProbe);
    expect(androidSvc.platform()).toBe('ANDROID_NATIVE');
    expect(androidSvc.isAndroidNative()).toBe(true);
    expect(androidSvc.isWebBrowser()).toBe(false);
    expect(androidSvc.shouldRegisterServiceWorker()).toBe(false);
    expect(androidSvc.isPluginAvailable('DurableCheckpoint')).toBe(true);
    expect(androidSvc.refresh()).toBe('ANDROID_NATIVE');
    androidSvc.ngOnDestroy();
  });

  it('updates reactively when matchMedia display-mode changes and handles default Capacitor probe safely', () => {
    const defaultProbe = createDefaultEnvironmentProbe();
    expect(defaultProbe.isNativePlatform()).toBe(false);
    expect(defaultProbe.getPlatform()).toBe('web');
    expect(typeof defaultProbe.isPluginAvailable('App')).toBe('boolean');
    expect(typeof defaultProbe.isStandaloneDisplayMode?.()).toBe('boolean');

    let standalone = false;
    const listenerHolder: { cb?: () => void } = {};
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        get matches() {
          return standalone;
        },
        addEventListener: (_t: string, cb: () => void) => {
          listenerHolder.cb = cb;
        },
        removeEventListener: vi.fn()
      }))
    });

    try {
      const svc = new PlatformService();
      expect(svc.platform()).toBe('WEB');
      standalone = true;
      listenerHolder.cb?.();
      expect(svc.platform()).toBe('PWA');
      svc.ngOnDestroy();

      // Verify resilience when matchMedia or Capacitor throws
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: () => {
          throw new Error('matchMedia error');
        }
      });
      expect(defaultProbe.isStandaloneDisplayMode?.()).toBe(false);
      const fallbackSvc = new PlatformService();
      expect(fallbackSvc.platform()).toBe('WEB');
      fallbackSvc.ngOnDestroy();
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: origMatchMedia
      });
    }
  });
});
