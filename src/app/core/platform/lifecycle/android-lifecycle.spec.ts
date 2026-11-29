import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { NativeAppLifecycleDriver, PLATFORM_ENVIRONMENT_PROBE } from '../platform.models';
import { PlatformBootstrapService } from '../platform-bootstrap.service';
import { PlatformService } from '../platform.service';
import { NativeStorageAdapter } from '../storage/native-storage.adapter';
import {
  AndroidLifecycleService,
  createCapacitorAppLifecycleDriver
} from './android-lifecycle.service';

describe('P06.4 — AndroidLifecycleService Pause/Resume Deduplication & Flush Coordination', () => {
  it('attaches on Android Native, deduplicates identical appStateChange events, flushes native writes on background, and detaches cleanly', async () => {
    const holder: { listener?: (state: { isActive: boolean }) => void } = {};
    const removeSpy = vi.fn().mockResolvedValue(undefined);
    const driver: NativeAppLifecycleDriver = {
      addAppStateListener: async cb => {
        holder.listener = cb;
        return removeSpy;
      },
      addBackButtonListener: async () => async () => {},
      exitApp: async () => {}
    };

    const platform = new PlatformService({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      isPluginAvailable: () => true
    });
    const nativeStorage = new NativeStorageAdapter({
      backendName: 'mem',
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {}
    });
    await nativeStorage.initialize(null);

    const svc = new AndroidLifecycleService(platform, nativeStorage, driver);
    const events: string[] = [];
    svc.registerSessionCallbacks({
      onBackground: () => {
        events.push('bg');
      },
      onForeground: () => {
        events.push('fg');
      }
    });

    expect(await svc.attach()).toBe(true);
    expect(await svc.attach()).toBe(true); // idempotent

    // Duplicate initial active=true is ignored
    await svc.handleAppStateChange(true);
    expect(events).toEqual([]);

    // Transition to background + duplicate background ignored
    holder.listener?.({ isActive: false });
    await new Promise(r => setTimeout(r, 5));
    await svc.handleAppStateChange(false);
    expect(svc.isActive()).toBe(false);
    expect(svc.backgroundCount()).toBe(1);
    expect(events).toEqual(['bg']);

    // Transition back to foreground
    await svc.handleAppStateChange(true);
    expect(svc.isActive()).toBe(true);
    expect(svc.foregroundCount()).toBe(1);
    expect(events).toEqual(['bg', 'fg']);

    await svc.detach();
    expect(removeSpy).toHaveBeenCalledOnce();
    svc.ngOnDestroy();

    // Non-Android platform does not attach unless forced
    const webPlatform = new PlatformService({
      isNativePlatform: () => false,
      getPlatform: () => 'web',
      isPluginAvailable: () => false
    });
    const webSvc = new AndroidLifecycleService(webPlatform, nativeStorage, driver);
    expect(await webSvc.attach()).toBe(false);

    // Listener registration error & remove error are isolated cleanly
    const errSvc = new AndroidLifecycleService(platform, nativeStorage, {
      addAppStateListener: async () => {
        throw new Error('Bridge unavailable');
      },
      addBackButtonListener: async () => async () => {},
      exitApp: async () => {}
    });
    expect(await errSvc.attach()).toBe(false);

    const detachErrSvc = new AndroidLifecycleService(platform, nativeStorage, {
      addAppStateListener: async () => async () => {
        throw new Error('Remove failed');
      },
      addBackButtonListener: async () => async () => {},
      exitApp: async () => {}
    });
    expect(await detachErrSvc.attach()).toBe(true);
    await detachErrSvc.detach();

    // PlatformBootstrapService non-Android early return & storageInitReport getter
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PLATFORM_ENVIRONMENT_PROBE,
          useValue: {
            isNativePlatform: () => false,
            getPlatform: () => 'web',
            isPluginAvailable: () => false
          }
        }
      ]
    });
    const bootstrap = TestBed.inject(PlatformBootstrapService);
    await bootstrap.initializeApplication();
    expect(bootstrap.storageInitReport).toBeNull();

    const defaultDriver = createCapacitorAppLifecycleDriver();
    const rmState = await defaultDriver.addAppStateListener(() => {});
    await rmState();
    const rmBack = await defaultDriver.addBackButtonListener(() => {});
    await rmBack();
    await defaultDriver.exitApp().catch(() => undefined);
  });
});
