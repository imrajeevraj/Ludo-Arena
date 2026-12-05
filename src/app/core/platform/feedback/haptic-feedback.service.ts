import { Inject, Injectable, Optional } from '@angular/core';
import { HapticEvent, HapticProvider } from '../../animation/animation-quality.service';
import { PreferencesService } from '../../services/preferences.service';
import { NATIVE_HAPTICS_DRIVER, NativeHapticsDriver } from '../platform.models';
import { PlatformService } from '../platform.service';

const WEB_FALLBACK_PATTERNS: Record<HapticEvent | 'PRIMARY_TAP', number | number[]> = {
  PRIMARY_TAP: 8,
  DICE_ROLL: 10,
  DICE_LANDING: 12,
  TOKEN_LANDING: 6,
  CAPTURE: [18, 24, 30],
  TOKEN_FINISH: [14, 20, 32],
  VICTORY: [15, 20, 35, 20, 40]
};

const HOP_COOLDOWN_MS = 90;

export function createCapacitorHapticsDriver(): NativeHapticsDriver {
  return {
    async impactLight() {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: ImpactStyle.Light });
    },
    async impactMedium() {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: ImpactStyle.Medium });
    },
    async impactHeavy() {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: ImpactStyle.Heavy });
    },
    async notifySuccess() {
      const { Haptics, NotificationType } = await import('@capacitor/haptics');
      await Haptics.notification({ type: NotificationType.Success });
    }
  };
}

/**
 * Platform-Aware Haptic Feedback Service (`P06.8`).
 *
 * - Respects the user's independent `Haptic feedback: On / Off` preference (`PreferencesService.hapticsEnabled()`).
 * - Uses Capacitor native `Haptics` on `ANDROID_NATIVE` and bounded `navigator.vibrate` fallback on `WEB`.
 * - Rate-limits `TOKEN_LANDING` events (`90 ms` minimum spacing) so rapid multi-step token hops never vibrate
 *   on every frame, and isolates all hardware/plugin exceptions so haptics can never block gameplay.
 */
@Injectable({ providedIn: 'root' })
export class HapticFeedbackService implements HapticProvider {
  private readonly driver: NativeHapticsDriver;
  private lastHopHapticAt = -Infinity;

  constructor(
    private readonly platform: PlatformService,
    private readonly preferences: PreferencesService,
    @Optional() @Inject(NATIVE_HAPTICS_DRIVER) driver?: NativeHapticsDriver
  ) {
    this.driver = driver ?? createCapacitorHapticsDriver();
  }

  triggerPrimaryTap(): void {
    if (!this.preferences.hapticsEnabled()) return;
    if (this.platform.isAndroidNative()) {
      void this.driver.impactLight().catch(() => undefined);
      return;
    }
    this.vibrateWebFallback(WEB_FALLBACK_PATTERNS.PRIMARY_TAP);
  }

  trigger(event: HapticEvent): void {
    if (!this.preferences.hapticsEnabled()) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (event === 'TOKEN_LANDING') {
      if (now - this.lastHopHapticAt < HOP_COOLDOWN_MS) {
        return;
      }
      this.lastHopHapticAt = now;
    }

    if (this.platform.isAndroidNative()) {
      void this.dispatchNativeHaptic(event).catch(() => undefined);
      return;
    }

    this.vibrateWebFallback(WEB_FALLBACK_PATTERNS[event]);
  }

  resetThrottleForTests(): void {
    this.lastHopHapticAt = -Infinity;
  }

  private async dispatchNativeHaptic(event: HapticEvent): Promise<void> {
    switch (event) {
      case 'DICE_ROLL':
      case 'TOKEN_LANDING':
        await this.driver.impactLight();
        break;
      case 'DICE_LANDING':
        await this.driver.impactMedium();
        break;
      case 'CAPTURE':
        await this.driver.impactHeavy();
        break;
      case 'TOKEN_FINISH':
      case 'VICTORY':
        await this.driver.notifySuccess();
        break;
    }
  }

  private vibrateWebFallback(pattern: number | number[]): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if ((navigator as { userActivation?: { hasBeenActive?: boolean } }).userActivation?.hasBeenActive === false) {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore browser vibration restrictions
    }
  }
}
