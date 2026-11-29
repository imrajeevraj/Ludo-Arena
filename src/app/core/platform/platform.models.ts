import { InjectionToken } from '@angular/core';

export type RuntimePlatform = 'WEB' | 'PWA' | 'ANDROID_NATIVE';

export interface SafeAreaInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const ZERO_SAFE_AREA_INSETS: SafeAreaInsets = Object.freeze({
  top: 0,
  right: 0,
  bottom: 0,
  left: 0
});

export interface PlatformEnvironmentProbe {
  isNativePlatform(): boolean;
  getPlatform(): string;
  isPluginAvailable(pluginName: string): boolean;
  isStandaloneDisplayMode?(): boolean;
}

export interface NativeKeyValueDriver {
  readonly backendName: string;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface NativeAppLifecycleDriver {
  addAppStateListener(
    listener: (state: { isActive: boolean }) => void
  ): Promise<() => Promise<void>>;
  addBackButtonListener(
    listener: (event: { canGoBack: boolean }) => void
  ): Promise<() => Promise<void>>;
  exitApp(): Promise<void>;
}

export interface NativeHapticsDriver {
  impactLight(): Promise<void>;
  impactMedium(): Promise<void>;
  impactHeavy(): Promise<void>;
  notifySuccess(): Promise<void>;
}

export interface NativeSystemUiDriver {
  setSystemUiMode(darkSurface: boolean, immersive: boolean): Promise<void>;
  getSafeAreaInsets(): Promise<SafeAreaInsets>;
  hideSplashScreen(): Promise<void>;
}

export const PLATFORM_ENVIRONMENT_PROBE = new InjectionToken<PlatformEnvironmentProbe>(
  'PLATFORM_ENVIRONMENT_PROBE'
);

export const NATIVE_KV_DRIVER = new InjectionToken<NativeKeyValueDriver>('NATIVE_KV_DRIVER');

export const NATIVE_LIFECYCLE_DRIVER = new InjectionToken<NativeAppLifecycleDriver>(
  'NATIVE_LIFECYCLE_DRIVER'
);

export const NATIVE_HAPTICS_DRIVER = new InjectionToken<NativeHapticsDriver>(
  'NATIVE_HAPTICS_DRIVER'
);

export const NATIVE_SYSTEM_UI_DRIVER = new InjectionToken<NativeSystemUiDriver>(
  'NATIVE_SYSTEM_UI_DRIVER'
);
