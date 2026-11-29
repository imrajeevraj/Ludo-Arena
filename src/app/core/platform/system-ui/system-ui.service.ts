import { Inject, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  NATIVE_SYSTEM_UI_DRIVER,
  NativeSystemUiDriver,
  SafeAreaInsets,
  ZERO_SAFE_AREA_INSETS
} from '../platform.models';
import { PlatformService } from '../platform.service';

interface DurableSystemUiBridge {
  getSafeAreaInsets(): Promise<SafeAreaInsets>;
  setSystemUiMode(options: { darkSurface: boolean; immersive: boolean }): Promise<void>;
}

const DurableSystemUi = registerPlugin<DurableSystemUiBridge>('DurableCheckpoint');

function sanitizeInsetPx(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(160, Math.max(0, Math.round(value)));
}

export function createCapacitorSystemUiDriver(): NativeSystemUiDriver {
  return {
    async setSystemUiMode(darkSurface: boolean, immersive: boolean): Promise<void> {
      const hasCustomBridge = (() => {
        try {
          return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DurableCheckpoint');
        } catch {
          return false;
        }
      })();
      if (hasCustomBridge) {
        await DurableSystemUi.setSystemUiMode({ darkSurface, immersive });
        return;
      }
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setStyle({ style: darkSurface ? Style.Dark : Style.Light });
      if (immersive) {
        await StatusBar.hide();
      } else {
        await StatusBar.show();
      }
    },
    async getSafeAreaInsets(): Promise<SafeAreaInsets> {
      const hasCustomBridge = (() => {
        try {
          return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DurableCheckpoint');
        } catch {
          return false;
        }
      })();
      if (!hasCustomBridge) {
        return ZERO_SAFE_AREA_INSETS;
      }
      const raw = await DurableSystemUi.getSafeAreaInsets();
      return {
        top: sanitizeInsetPx(raw?.top),
        right: sanitizeInsetPx(raw?.right),
        bottom: sanitizeInsetPx(raw?.bottom),
        left: sanitizeInsetPx(raw?.left)
      };
    },
    async hideSplashScreen(): Promise<void> {
      const { SplashScreen } = await import('@capacitor/splash-screen');
      await SplashScreen.hide({ fadeOutDuration: 120 });
    }
  };
}

/**
 * Edge-to-Edge Safe-Area Insets, System Bar Appearance, Immersive Mode & Splash Coordinator (`P06.6` & `P06.7`).
 */
@Injectable({ providedIn: 'root' })
export class SystemUiService implements OnDestroy {
  private readonly driver: NativeSystemUiDriver;
  private readonly insetsSignal = signal<SafeAreaInsets>(ZERO_SAFE_AREA_INSETS);
  private readonly immersiveSignal = signal<boolean>(false);
  private splashHidden = false;
  private resizeListener: (() => void) | null = null;

  readonly insets = this.insetsSignal.asReadonly();
  readonly isImmersive = this.immersiveSignal.asReadonly();

  constructor(
    private readonly platform: PlatformService,
    @Optional() @Inject(NATIVE_SYSTEM_UI_DRIVER) driver?: NativeSystemUiDriver
  ) {
    this.driver = driver ?? createCapacitorSystemUiDriver();
    if (this.platform.isAndroidNative() && typeof window !== 'undefined') {
      this.resizeListener = () => {
        void this.refreshSafeAreaInsets();
      };
      window.addEventListener('resize', this.resizeListener);
      window.addEventListener('orientationchange', this.resizeListener);
    }
  }

  async refreshSafeAreaInsets(): Promise<SafeAreaInsets> {
    if (!this.platform.isAndroidNative()) {
      return this.insetsSignal();
    }
    try {
      const raw = await this.driver.getSafeAreaInsets();
      const clean: SafeAreaInsets = Object.freeze({
        top: sanitizeInsetPx(raw?.top),
        right: sanitizeInsetPx(raw?.right),
        bottom: sanitizeInsetPx(raw?.bottom),
        left: sanitizeInsetPx(raw?.left)
      });
      this.insetsSignal.set(clean);
      this.applyCssSafeAreaVariables(clean);
      return clean;
    } catch {
      return this.insetsSignal();
    }
  }

  applyCssSafeAreaVariables(insets: SafeAreaInsets): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement.style;
    root.setProperty('--native-safe-top', `${sanitizeInsetPx(insets.top)}px`);
    root.setProperty('--native-safe-right', `${sanitizeInsetPx(insets.right)}px`);
    root.setProperty('--native-safe-bottom', `${sanitizeInsetPx(insets.bottom)}px`);
    root.setProperty('--native-safe-left', `${sanitizeInsetPx(insets.left)}px`);
  }

  async syncSystemBars(darkSurface: boolean): Promise<void> {
    if (!this.platform.isAndroidNative()) return;
    try {
      await this.driver.setSystemUiMode(darkSurface, this.immersiveSignal());
    } catch {
      // Ignore system UI bridge errors on unsupported environments
    }
  }

  async toggleImmersiveMode(darkSurface: boolean): Promise<boolean> {
    const target = !this.immersiveSignal();
    if (this.platform.isAndroidNative()) {
      try {
        await this.driver.setSystemUiMode(darkSurface, target);
        this.immersiveSignal.set(target);
        await this.refreshSafeAreaInsets();
        return target;
      } catch {
        return this.immersiveSignal();
      }
    }

    if (typeof document === 'undefined') return false;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        this.immersiveSignal.set(true);
        return true;
      }
      await document.exitFullscreen?.();
      this.immersiveSignal.set(false);
      return false;
    } catch {
      return this.immersiveSignal();
    }
  }

  async hideSplashScreenOnce(): Promise<void> {
    if (this.splashHidden || !this.platform.isAndroidNative()) return;
    this.splashHidden = true;
    try {
      await this.driver.hideSplashScreen();
    } catch {
      // Never block startup if SplashScreen plugin is unavailable
    }
  }

  ngOnDestroy(): void {
    if (this.resizeListener && typeof window !== 'undefined') {
      window.removeEventListener('resize', this.resizeListener);
      window.removeEventListener('orientationchange', this.resizeListener);
      this.resizeListener = null;
    }
  }
}
