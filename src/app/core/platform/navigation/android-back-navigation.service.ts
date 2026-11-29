import { Inject, Injectable, OnDestroy, Optional, signal } from '@angular/core';
import { NATIVE_LIFECYCLE_DRIVER, NativeAppLifecycleDriver } from '../platform.models';
import { PlatformService } from '../platform.service';
import { createCapacitorAppLifecycleDriver } from '../lifecycle/android-lifecycle.service';

export type BackNavigationOutcome =
  | 'CLOSED_DIALOG'
  | 'CANCELLED_CONFIRMATION'
  | 'QUEUED_DURING_ANIMATION'
  | 'OPENED_SAVE_EXIT_CONFIRM'
  | 'RETURNED_HOME_FROM_WINNER'
  | 'RETURNED_HOME_FROM_SETUP'
  | 'EXITED_APP'
  | 'UNHANDLED';

export interface BackNavigationTarget {
  hasOpenInfoOrSettingsModal(): boolean;
  closeInfoOrSettingsModal(): void;
  hasOpenConfirmationDialog(): boolean;
  cancelConfirmationDialog(): void;
  getCurrentScreen(): 'home' | 'setup' | 'game';
  isMatchCompleted(): boolean;
  isAnimationInFlight(): boolean;
  openSaveAndExitConfirmation(): void;
  returnToHome(): void;
}

/**
 * Predictable Android Hardware Back Button & System Back Gesture Service (`P06.5`).
 *
 * Priority Policy:
 * 1. Open Rules or Settings dialog -> close dialog
 * 2. Open Confirmation dialog -> cancel confirmation
 * 3. Active Match (`game`, not `GAME_OVER`):
 *    - If roll/move animation is mid-flight, queue confirmation until turn settles (`0` torn transactions!)
 *    - Otherwise open explicit Save & Exit confirmation dialog (never silently discards match!)
 * 4. Completed Match / Winner screen -> save/preserve completed summary & return Home
 * 5. Match Setup -> non-destructively return Home
 * 6. Home screen -> `App.exitApp()`
 */
@Injectable({ providedIn: 'root' })
export class AndroidBackNavigationService implements OnDestroy {
  private readonly driver: NativeAppLifecycleDriver;
  private removeBackListener: (() => Promise<void>) | null = null;
  private target: BackNavigationTarget | null = null;
  private attached = false;
  private queuedSaveExitConfirm = false;

  private readonly lastOutcomeSignal = signal<BackNavigationOutcome | null>(null);
  readonly lastOutcome = this.lastOutcomeSignal.asReadonly();

  constructor(
    private readonly platform: PlatformService,
    @Optional() @Inject(NATIVE_LIFECYCLE_DRIVER) driver?: NativeAppLifecycleDriver
  ) {
    this.driver = driver ?? createCapacitorAppLifecycleDriver();
  }

  registerTarget(target: BackNavigationTarget | null): void {
    this.target = target;
    if (!target) {
      this.queuedSaveExitConfirm = false;
    }
  }

  hasQueuedBackConfirmation(): boolean {
    return this.queuedSaveExitConfirm;
  }

  /**
   * Invoked by `App` once an in-flight roll or token movement settles so any queued back request
   * opens the Save & Exit confirmation cleanly at a stable checkpoint boundary.
   */
  flushQueuedBackRequestIfIdle(): boolean {
    if (!this.queuedSaveExitConfirm || !this.target) return false;
    if (this.target.isAnimationInFlight()) return false;
    this.queuedSaveExitConfirm = false;
    if (this.target.getCurrentScreen() === 'game' && !this.target.isMatchCompleted()) {
      this.target.openSaveAndExitConfirmation();
      this.lastOutcomeSignal.set('OPENED_SAVE_EXIT_CONFIRM');
      return true;
    }
    return false;
  }

  async attach(forceEnableForTests = false): Promise<boolean> {
    if (this.attached) return true;
    if (!forceEnableForTests && !this.platform.isAndroidNative()) {
      return false;
    }
    try {
      this.removeBackListener = await this.driver.addBackButtonListener(() => {
        void this.handleBackPress();
      });
      this.attached = true;
      return true;
    } catch {
      this.attached = false;
      return false;
    }
  }

  async handleBackPress(): Promise<BackNavigationOutcome> {
    const t = this.target;
    if (!t) {
      this.lastOutcomeSignal.set('UNHANDLED');
      return 'UNHANDLED';
    }

    if (t.hasOpenInfoOrSettingsModal()) {
      t.closeInfoOrSettingsModal();
      this.lastOutcomeSignal.set('CLOSED_DIALOG');
      return 'CLOSED_DIALOG';
    }

    if (t.hasOpenConfirmationDialog()) {
      t.cancelConfirmationDialog();
      this.lastOutcomeSignal.set('CANCELLED_CONFIRMATION');
      return 'CANCELLED_CONFIRMATION';
    }

    const screen = t.getCurrentScreen();
    if (screen === 'game') {
      if (t.isMatchCompleted()) {
        this.queuedSaveExitConfirm = false;
        t.returnToHome();
        this.lastOutcomeSignal.set('RETURNED_HOME_FROM_WINNER');
        return 'RETURNED_HOME_FROM_WINNER';
      }
      if (t.isAnimationInFlight()) {
        this.queuedSaveExitConfirm = true;
        this.lastOutcomeSignal.set('QUEUED_DURING_ANIMATION');
        return 'QUEUED_DURING_ANIMATION';
      }
      t.openSaveAndExitConfirmation();
      this.lastOutcomeSignal.set('OPENED_SAVE_EXIT_CONFIRM');
      return 'OPENED_SAVE_EXIT_CONFIRM';
    }

    if (screen === 'setup') {
      this.queuedSaveExitConfirm = false;
      t.returnToHome();
      this.lastOutcomeSignal.set('RETURNED_HOME_FROM_SETUP');
      return 'RETURNED_HOME_FROM_SETUP';
    }

    this.queuedSaveExitConfirm = false;
    try {
      await this.driver.exitApp();
    } catch {
      // Ignore exit errors in non-native environments
    }
    this.lastOutcomeSignal.set('EXITED_APP');
    return 'EXITED_APP';
  }

  async detach(): Promise<void> {
    this.queuedSaveExitConfirm = false;
    if (this.removeBackListener) {
      const removeFn = this.removeBackListener;
      this.removeBackListener = null;
      try {
        await removeFn();
      } catch {
        // Ignore listener removal errors
      }
    }
    this.attached = false;
  }

  ngOnDestroy(): void {
    void this.detach();
  }
}
