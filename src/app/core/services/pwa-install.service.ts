import { Injectable, OnDestroy, Optional, computed, signal } from '@angular/core';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { Subscription } from 'rxjs';
import { PlatformService } from '../platform/platform.service';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'manual-guidance' | 'unavailable';

/**
 * Platform-aware PWA installation, standalone-mode, offline-status, and version-update service (`P05.11` / `REC-025`).
 * Never fabricates installation success, never auto-prompts intrusively, and degrades cleanly in unit tests.
 */
@Injectable({ providedIn: 'root' })
export class PwaInstallService implements OnDestroy {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private readonly canPromptState = signal(false);
  private readonly standaloneState = signal(false);
  private readonly onlineState = signal(true);
  private readonly manualGuidanceVisible = signal(false);
  private readonly updateReadyState = signal(false);
  private swSub: Subscription | null = null;

  private readonly onBeforeInstallPrompt = (event: Event): void => {
    const promptEvent = event as BeforeInstallPromptEvent;
    if (typeof promptEvent.prompt === 'function') {
      event.preventDefault();
      this.deferredPrompt = promptEvent;
      this.canPromptState.set(true);
    }
  };

  private readonly onAppInstalled = (): void => {
    this.deferredPrompt = null;
    this.canPromptState.set(false);
    this.manualGuidanceVisible.set(false);
    this.standaloneState.set(true);
  };

  private readonly onOnline = (): void => this.onlineState.set(true);
  private readonly onOffline = (): void => this.onlineState.set(false);
  private displayModeMql: MediaQueryList | null = null;
  private readonly onDisplayModeChange = (ev: MediaQueryListEvent): void => {
    this.standaloneState.set(ev.matches);
  };

  readonly isStandalone = this.standaloneState.asReadonly();
  readonly canPromptInstall = this.canPromptState.asReadonly();
  readonly isOnline = this.onlineState.asReadonly();
  readonly showManualInstallGuidance = this.manualGuidanceVisible.asReadonly();
  readonly updateAvailable = this.updateReadyState.asReadonly();

  readonly supportsManualIosInstall = computed<boolean>(() => {
    if (this.platform?.isAndroidNative()) return false;
    if (this.standaloneState() || this.canPromptState()) return false;
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/i.test(ua) && !/CriOS|FxiOS/i.test(ua);
  });

  readonly showInstallAction = computed<boolean>(
    () =>
      !this.platform?.isAndroidNative() &&
      !this.standaloneState() &&
      (this.canPromptState() || this.supportsManualIosInstall())
  );

  constructor(
    @Optional() private readonly swUpdate?: SwUpdate,
    @Optional() private readonly platform?: PlatformService
  ) {
    this.detectInitialEnvironment();
    if (this.swUpdate?.isEnabled) {
      this.swSub = this.swUpdate.versionUpdates.subscribe((evt: VersionEvent) => {
        if (evt.type === 'VERSION_READY') {
          this.updateReadyState.set(true);
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.swSub?.unsubscribe();
    this.swSub = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', this.onAppInstalled);
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
    }
    this.displayModeMql?.removeEventListener?.('change', this.onDisplayModeChange);
  }

  async triggerInstall(): Promise<InstallOutcome> {
    if (this.standaloneState()) {
      return 'unavailable';
    }
    if (this.deferredPrompt) {
      const promptRef = this.deferredPrompt;
      this.deferredPrompt = null;
      this.canPromptState.set(false);
      try {
        await promptRef.prompt();
        const choice = await promptRef.userChoice;
        if (choice?.outcome === 'accepted') {
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        return 'dismissed';
      }
    }
    if (this.supportsManualIosInstall()) {
      this.manualGuidanceVisible.set(true);
      return 'manual-guidance';
    }
    return 'unavailable';
  }

  dismissManualGuidance(): void {
    this.manualGuidanceVisible.set(false);
  }

  async activateUpdate(): Promise<boolean> {
    if (!this.swUpdate?.isEnabled) return false;
    try {
      await this.swUpdate.activateUpdate();
      this.updateReadyState.set(false);
      if (typeof location !== 'undefined' && typeof location.reload === 'function') {
        location.reload();
      }
      return true;
    } catch {
      return false;
    }
  }

  private detectInitialEnvironment(): void {
    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      this.onlineState.set(navigator.onLine);
    }
    if (typeof window === 'undefined') return;

    const navStandalone = Boolean((navigator as { standalone?: boolean }).standalone);
    if (typeof window.matchMedia === 'function') {
      this.displayModeMql = window.matchMedia('(display-mode: standalone)');
      this.standaloneState.set(Boolean(this.displayModeMql?.matches) || navStandalone);
      this.displayModeMql?.addEventListener?.('change', this.onDisplayModeChange);
    } else {
      this.standaloneState.set(navStandalone);
    }

    window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.onAppInstalled);
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
  }
}
