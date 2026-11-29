import { Inject, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { NATIVE_LIFECYCLE_DRIVER, NativeAppLifecycleDriver } from '../platform.models';
import { PlatformService } from '../platform.service';
import { NativeStorageAdapter } from '../storage/native-storage.adapter';

export interface LifecycleSessionCallbacks {
  onBackground(): void | Promise<void>;
  onForeground(): void | Promise<void>;
}

export function createCapacitorAppLifecycleDriver(): NativeAppLifecycleDriver {
  return {
    async addAppStateListener(listener) {
      const { App } = await import('@capacitor/app');
      const handle = await App.addListener('appStateChange', listener);
      return () => handle.remove();
    },
    async addBackButtonListener(listener) {
      const { App } = await import('@capacitor/app');
      const handle = await App.addListener('backButton', listener);
      return () => handle.remove();
    },
    async exitApp() {
      const { App } = await import('@capacitor/app');
      await App.exitApp();
    }
  };
}

/**
 * Android Native Lifecycle & Process-Recovery Coordinator (`P06.4`).
 *
 * Bridges Capacitor `appStateChange` (`pause` / `resume`) to Ludo Arena's session checkpointing,
 * animation fast-forward, bot-timer cancellation, audio suspension, and native write-queue flushing,
 * while deduplicating redundant OS + WebView visibility transitions.
 */
@Injectable({ providedIn: 'root' })
export class AndroidLifecycleService implements OnDestroy {
  private readonly driver: NativeAppLifecycleDriver;
  private removeAppStateListener: (() => Promise<void>) | null = null;
  private sessionCallbacks: LifecycleSessionCallbacks | null = null;
  private attached = false;
  private lastIsActive: boolean | null = true;

  private readonly isActiveSignal = signal<boolean>(true);
  private readonly backgroundCountSignal = signal<number>(0);
  private readonly foregroundCountSignal = signal<number>(0);

  readonly isActive = this.isActiveSignal.asReadonly();
  readonly backgroundCount = this.backgroundCountSignal.asReadonly();
  readonly foregroundCount = this.foregroundCountSignal.asReadonly();

  constructor(
    private readonly platform: PlatformService,
    private readonly nativeStorage: NativeStorageAdapter,
    @Optional() @Inject(NATIVE_LIFECYCLE_DRIVER) driver?: NativeAppLifecycleDriver
  ) {
    this.driver = driver ?? createCapacitorAppLifecycleDriver();
  }

  registerSessionCallbacks(callbacks: LifecycleSessionCallbacks | null): void {
    this.sessionCallbacks = callbacks;
  }

  async attach(forceEnableForTests = false): Promise<boolean> {
    if (this.attached) return true;
    if (!forceEnableForTests && !this.platform.isAndroidNative()) {
      return false;
    }
    try {
      this.removeAppStateListener = await this.driver.addAppStateListener(state => {
        void this.handleAppStateChange(Boolean(state.isActive));
      });
      this.attached = true;
      return true;
    } catch {
      this.attached = false;
      return false;
    }
  }

  async handleAppStateChange(isActive: boolean): Promise<void> {
    if (this.lastIsActive === isActive) {
      return;
    }
    this.lastIsActive = isActive;
    this.isActiveSignal.set(isActive);

    if (!isActive) {
      this.backgroundCountSignal.update(n => n + 1);
      await this.sessionCallbacks?.onBackground();
      if (this.nativeStorage.initialized()) {
        await this.nativeStorage.flushPendingWrites();
      }
      return;
    }

    this.foregroundCountSignal.update(n => n + 1);
    await this.sessionCallbacks?.onForeground();
  }

  async detach(): Promise<void> {
    if (this.removeAppStateListener) {
      const removeFn = this.removeAppStateListener;
      this.removeAppStateListener = null;
      try {
        await removeFn();
      } catch {
        // Ignore teardown errors
      }
    }
    this.attached = false;
  }

  ngOnDestroy(): void {
    void this.detach();
  }
}
