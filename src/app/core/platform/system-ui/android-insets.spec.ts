import { describe, expect, it, vi } from 'vitest';
import { NativeSystemUiDriver } from '../platform.models';
import { PlatformService } from '../platform.service';
import { SystemUiService, createCapacitorSystemUiDriver } from './system-ui.service';

describe('P06.6 & P06.7 — SystemUiService Safe-Area Insets, Immersive Mode & Native Splash', () => {
  it('applies clamped --native-safe-* CSS variables on Android, updates on orientationchange, toggles immersive mode, and hides splash once', async () => {
    const modeCalls: { darkSurface: boolean; immersive: boolean }[] = [];
    let currentInsets = { top: 44, right: 0, bottom: 24, left: 0 };
    const hideSplashSpy = vi.fn().mockResolvedValue(undefined);

    const driver: NativeSystemUiDriver = {
      setSystemUiMode: async (darkSurface, immersive) => {
        modeCalls.push({ darkSurface, immersive });
      },
      getSafeAreaInsets: async () => currentInsets,
      hideSplashScreen: hideSplashSpy
    };

    const androidPlatform = new PlatformService({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      isPluginAvailable: () => true
    });

    const svc = new SystemUiService(androidPlatform, driver);
    const applied = await svc.refreshSafeAreaInsets();
    expect(applied).toEqual({ top: 44, right: 0, bottom: 24, left: 0 });
    expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('44px');
    expect(document.documentElement.style.getPropertyValue('--native-safe-bottom')).toBe('24px');

    // Simulate rotation shifting cutout to left side + out-of-range clamping check
    currentInsets = { top: 0, right: 999, bottom: 16, left: -12 };
    window.dispatchEvent(new Event('orientationchange'));
    await new Promise(r => setTimeout(r, 5));
    expect(svc.insets()).toEqual({ top: 0, right: 160, bottom: 16, left: 0 });
    expect(document.documentElement.style.getPropertyValue('--native-safe-right')).toBe('160px');
    expect(document.documentElement.style.getPropertyValue('--native-safe-left')).toBe('0px');

    // System bar contrast & immersive toggle
    await svc.syncSystemBars(true);
    expect(modeCalls.at(-1)).toEqual({ darkSurface: true, immersive: false });
    expect(await svc.toggleImmersiveMode(true)).toBe(true);
    expect(svc.isImmersive()).toBe(true);
    expect(await svc.toggleImmersiveMode(true)).toBe(false);
    expect(svc.isImmersive()).toBe(false);

    // Splash dismissal is strictly one-shot
    await svc.hideSplashScreenOnce();
    await svc.hideSplashScreenOnce();
    expect(hideSplashSpy).toHaveBeenCalledOnce();
    svc.ngOnDestroy();

    // Web platform fallback uses Fullscreen API safely (both enter, exit, and error paths)
    const webPlatform = new PlatformService({
      isNativePlatform: () => false,
      getPlatform: () => 'web',
      isPluginAvailable: () => false
    });
    const webSvc = new SystemUiService(webPlatform, driver);
    expect(await webSvc.refreshSafeAreaInsets()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    await webSvc.syncSystemBars(false);
    await webSvc.hideSplashScreenOnce();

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
    expect(await webSvc.toggleImmersiveMode(false)).toBe(true);
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => document.documentElement
    });
    expect(await webSvc.toggleImmersiveMode(false)).toBe(false);
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => null
    });
    reqFs.mockRejectedValueOnce(new Error('Fullscreen denied'));
    expect(await webSvc.toggleImmersiveMode(false)).toBe(false);

    // Driver rejection resilience on Android Native
    const failingAndroidSvc = new SystemUiService(androidPlatform, {
      setSystemUiMode: async () => {
        throw new Error('UI mode failed');
      },
      getSafeAreaInsets: async () => {
        throw new Error('Insets failed');
      },
      hideSplashScreen: async () => {
        throw new Error('Splash failed');
      }
    });
    expect(await failingAndroidSvc.refreshSafeAreaInsets()).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0
    });
    await failingAndroidSvc.syncSystemBars(true);
    expect(await failingAndroidSvc.toggleImmersiveMode(true)).toBe(false);
    await failingAndroidSvc.hideSplashScreenOnce();
    failingAndroidSvc.ngOnDestroy();

    const defaultDriver = createCapacitorSystemUiDriver();
    expect(await defaultDriver.getSafeAreaInsets()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    await defaultDriver.setSystemUiMode(true, false).catch(() => undefined);
    await defaultDriver.setSystemUiMode(false, true).catch(() => undefined);
    await defaultDriver.hideSplashScreen().catch(() => undefined);

    const { Capacitor } = await import('@capacitor/core');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
    await defaultDriver.getSafeAreaInsets().catch(() => undefined);
    await defaultDriver.setSystemUiMode(true, true).catch(() => undefined);
    vi.spyOn(Capacitor, 'isNativePlatform').mockImplementation(() => {
      throw new Error('Bridge unavailable');
    });
    expect(await defaultDriver.getSafeAreaInsets()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    vi.restoreAllMocks();

    webSvc.applyCssSafeAreaVariables({ top: Number.NaN, right: 10, bottom: 20, left: 5 });
    expect(document.documentElement.style.getPropertyValue('--native-safe-top')).toBe('0px');
    webSvc.ngOnDestroy();
  });
});
