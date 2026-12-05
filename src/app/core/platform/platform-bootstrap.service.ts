import { Injectable } from '@angular/core';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { ResilientStorageAdapter } from '../persistence/resilient-storage.adapter';
import { PreferencesService } from '../services/preferences.service';
import { GameSessionFacade } from '../state/game-session.facade';
import { HapticFeedbackService } from './feedback/haptic-feedback.service';
import { AndroidLifecycleService } from './lifecycle/android-lifecycle.service';
import { AndroidBackNavigationService } from './navigation/android-back-navigation.service';
import { PlatformService } from './platform.service';
import { PlatformPwaIsolationService } from './pwa/platform-pwa-isolation.service';
import {
  NativeStorageAdapter,
  NativeStorageInitReport
} from './storage/native-storage.adapter';
import { SystemUiService } from './system-ui/system-ui.service';

/**
 * Application Bootstrap Coordinator (`P06.2`, `P06.3`, `P06.4`, `P06.6`, `P06.8`, `P06.9`).
 *
 * Executed via Angular's `provideAppInitializer` so Android native storage preloading and
 * legacy WebView save migration complete strictly BEFORE `App.ngOnInit()` restores preferences
 * or active matches.
 */
@Injectable({ providedIn: 'root' })
export class PlatformBootstrapService {
  private lastInitReport: NativeStorageInitReport | null = null;

  constructor(
    private readonly platform: PlatformService,
    private readonly nativeStorage: NativeStorageAdapter,
    private readonly resilientStorage: ResilientStorageAdapter,
    private readonly preferences: PreferencesService,
    private readonly sessionFacade: GameSessionFacade,
    private readonly animationQuality: AnimationQualityService,
    private readonly haptics: HapticFeedbackService,
    private readonly androidLifecycle: AndroidLifecycleService,
    private readonly backNavigation: AndroidBackNavigationService,
    private readonly systemUi: SystemUiService,
    private readonly pwaIsolation: PlatformPwaIsolationService
  ) {}

  get storageInitReport(): NativeStorageInitReport | null {
    return this.lastInitReport;
  }

  async initializeApplication(): Promise<void> {
    this.animationQuality.setHapticProvider(this.haptics);

    if (!this.platform.isAndroidNative()) {
      return;
    }

    // Wire asynchronous native write failure reporting directly into ResilientStorageAdapter
    this.nativeStorage.onAsyncFailure((key, errorCode) => {
      this.resilientStorage.notifyAsyncPrimaryFailure(key, errorCode);
    });

    const legacyStorage = (() => {
      try {
        return typeof globalThis !== 'undefined' ? globalThis.localStorage : null;
      } catch {
        return null;
      }
    })();

    this.lastInitReport = await this.nativeStorage.initialize(legacyStorage);

    // Reload preferences & stored session summaries now that the native storage barrier is ready
    const prefs = this.preferences.loadAndMigrate();
    this.sessionFacade.refreshStoredSummaries();

    await Promise.all([
      this.pwaIsolation.enforceNativeServiceWorkerCleanup(),
      this.androidLifecycle.attach(),
      this.backNavigation.attach(),
      this.systemUi.refreshSafeAreaInsets(),
      this.systemUi.syncSystemBars(prefs.theme === 'dark')
    ]);
  }
}
