import { describe, expect, it, vi } from 'vitest';
import { MemoryStorageAdapter } from '../../persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../../persistence/resilient-storage.adapter';
import { PreferencesService } from '../../services/preferences.service';
import { NativeHapticsDriver } from '../platform.models';
import { PlatformService } from '../platform.service';
import { HapticFeedbackService, createCapacitorHapticsDriver } from './haptic-feedback.service';

describe('P06.8 — HapticFeedbackService Independent Preference, Hop Throttling & Fault Isolation', () => {
  it('maps game events to Capacitor native haptics, enforces 90ms hop cooldown, and respects independent Haptic feedback On/Off preference', async () => {
    const calls: string[] = [];
    const driver: NativeHapticsDriver = {
      impactLight: async () => {
        calls.push('light');
      },
      impactMedium: async () => {
        calls.push('medium');
      },
      impactHeavy: async () => {
        calls.push('heavy');
      },
      notifySuccess: async () => {
        calls.push('success');
      }
    };

    const prefs = new PreferencesService(
      new ResilientStorageAdapter(new MemoryStorageAdapter(), new MemoryStorageAdapter())
    );
    const androidPlatform = new PlatformService({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      isPluginAvailable: () => true
    });

    const svc = new HapticFeedbackService(androidPlatform, prefs, driver);
    expect(prefs.hapticsEnabled()).toBe(true);

    svc.triggerPrimaryTap();
    svc.trigger('DICE_ROLL');
    svc.trigger('DICE_LANDING');
    svc.trigger('TOKEN_LANDING');
    svc.trigger('TOKEN_LANDING'); // Throttled within 90ms cooldown!
    svc.trigger('CAPTURE');
    svc.trigger('TOKEN_FINISH');
    svc.trigger('VICTORY');

    await new Promise(r => setTimeout(r, 5));
    expect(calls).toEqual(['light', 'light', 'medium', 'light', 'heavy', 'success', 'success']);

    // Disable haptics independently while sound remains unmuted
    expect(prefs.toggleHaptics()).toBe(false);
    svc.resetThrottleForTests();
    svc.triggerPrimaryTap();
    svc.trigger('CAPTURE');
    await new Promise(r => setTimeout(r, 5));
    expect(calls).toHaveLength(7);

    // Re-enable and verify hardware rejection never throws
    expect(prefs.toggleHaptics()).toBe(true);
    const throwingSvc = new HapticFeedbackService(androidPlatform, prefs, {
      impactLight: async () => {
        throw new Error('No vibrator hardware');
      },
      impactMedium: async () => {
        throw new Error('No vibrator hardware');
      },
      impactHeavy: async () => {
        throw new Error('No vibrator hardware');
      },
      notifySuccess: async () => {
        throw new Error('No vibrator hardware');
      }
    });
    expect(() => throwingSvc.trigger('CAPTURE')).not.toThrow();

    // Web fallback uses navigator.vibrate safely
    const vibSpy = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      writable: true,
      value: vibSpy
    });
    const webSvc = new HapticFeedbackService(
      new PlatformService({
        isNativePlatform: () => false,
        getPlatform: () => 'web',
        isPluginAvailable: () => false
      }),
      prefs,
      driver
    );
    webSvc.triggerPrimaryTap();
    webSvc.trigger('VICTORY');
    expect(vibSpy).toHaveBeenCalledTimes(2);

    const defaultDriver = createCapacitorHapticsDriver();
    expect(typeof defaultDriver.impactLight).toBe('function');
  });
});
