import { Inject, Injectable, OnDestroy, Optional, computed, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  PLATFORM_ENVIRONMENT_PROBE,
  PlatformEnvironmentProbe,
  RuntimePlatform
} from './platform.models';

export function createDefaultEnvironmentProbe(): PlatformEnvironmentProbe {
  return {
    isNativePlatform: () => {
      try {
        return Capacitor.isNativePlatform();
      } catch {
        return false;
      }
    },
    getPlatform: () => {
      try {
        return Capacitor.getPlatform();
      } catch {
        return 'web';
      }
    },
    isPluginAvailable: (pluginName: string) => {
      try {
        return Capacitor.isPluginAvailable(pluginName);
      } catch {
        return false;
      }
    },
    isStandaloneDisplayMode: () => {
      if (typeof window === 'undefined') return false;
      const navStandalone = Boolean(
        typeof navigator !== 'undefined' && (navigator as { standalone?: boolean }).standalone
      );
      if (typeof window.matchMedia === 'function') {
        try {
          return Boolean(window.matchMedia('(display-mode: standalone)').matches) || navStandalone;
        } catch {
          return navStandalone;
        }
      }
      return navStandalone;
    }
  };
}

export function detectRuntimePlatform(
  probe: PlatformEnvironmentProbe = createDefaultEnvironmentProbe()
): RuntimePlatform {
  if (probe.isNativePlatform() && probe.getPlatform() === 'android') {
    return 'ANDROID_NATIVE';
  }
  if (probe.isStandaloneDisplayMode?.()) {
    return 'PWA';
  }
  return 'WEB';
}

export function isNativeAndroidRuntime(probe?: PlatformEnvironmentProbe): boolean {
  return detectRuntimePlatform(probe) === 'ANDROID_NATIVE';
}

/**
 * Official Capacitor-backed runtime platform classification service (`P06.2` & `P06.9`).
 * Distinguishes `WEB`, `PWA`, and `ANDROID_NATIVE` without relying on fragile user-agent sniffing.
 */
@Injectable({ providedIn: 'root' })
export class PlatformService implements OnDestroy {
  private readonly probe: PlatformEnvironmentProbe;
  private readonly platformState = signal<RuntimePlatform>('WEB');
  private displayMql: MediaQueryList | null = null;
  private readonly onDisplayModeChange = (): void => {
    this.platformState.set(detectRuntimePlatform(this.probe));
  };

  readonly platform = this.platformState.asReadonly();
  readonly isAndroidNative = computed<boolean>(() => this.platformState() === 'ANDROID_NATIVE');
  readonly isPwaStandalone = computed<boolean>(() => this.platformState() === 'PWA');
  readonly isWebBrowser = computed<boolean>(() => this.platformState() === 'WEB');
  readonly shouldRegisterServiceWorker = computed<boolean>(
    () => this.platformState() !== 'ANDROID_NATIVE'
  );

  constructor(@Optional() @Inject(PLATFORM_ENVIRONMENT_PROBE) probe?: PlatformEnvironmentProbe) {
    this.probe = probe ?? createDefaultEnvironmentProbe();
    this.platformState.set(detectRuntimePlatform(this.probe));
    if (
      this.platformState() !== 'ANDROID_NATIVE' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      try {
        this.displayMql = window.matchMedia('(display-mode: standalone)');
        this.displayMql?.addEventListener?.('change', this.onDisplayModeChange);
      } catch {
        this.displayMql = null;
      }
    }
  }

  isPluginAvailable(pluginName: string): boolean {
    return this.probe.isPluginAvailable(pluginName);
  }

  refresh(): RuntimePlatform {
    const detected = detectRuntimePlatform(this.probe);
    this.platformState.set(detected);
    return detected;
  }

  ngOnDestroy(): void {
    this.displayMql?.removeEventListener?.('change', this.onDisplayModeChange);
    this.displayMql = null;
  }
}
