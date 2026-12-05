import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManualFrameClock } from '../animation/animation-clock';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { AnimationScheduler } from '../animation/animation-scheduler';
import {
  createCapacitorHapticsDriver,
  HapticFeedbackService
} from '../platform/feedback/haptic-feedback.service';
import type { NativeHapticsDriver } from '../platform/platform.models';
import { PlatformService } from '../platform/platform.service';
import {
  EXPECTED_ANDROID_APP_ID,
  EXPECTED_COMMERCIAL_ANDROID_APP_ID,
  validateAndroidSecurityConfiguration
} from '../platform/security/android-security-policy';
import { GameAudioService } from './game-audio.service';
import { PreferencesService } from './preferences.service';
import { TokenAnimationService } from './token-animation.service';
import { VisualEffectsService } from './visual-effects.service';

describe('TokenAnimationService — Cancellation, Safe-Star, Reduced-Motion Finish & Error Recovery', () => {
  it('cancels in-flight hop and capture timelines deterministically and clears transient keys', async () => {
    const clock = new ManualFrameClock(0);
    const scheduler = new AnimationScheduler(clock);
    const service = new TokenAnimationService(scheduler);

    expect(service.getYardSlotDisplayCoord('bottom-left', 0)).toEqual([10.42, 1.42]);

    const hopPromise = service.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [
        [12, 6],
        [11, 6],
        [10, 6]
      ],
      isHomeRelease: false
    });
    clock.advance(40);
    expect(service.isAnimating()).toBe(true);
    service.cancel();
    await hopPromise;
    expect(service.lastOutcome()).toBe('CANCELLED');
    expect(service.activeMotion()).toBeNull();
    expect(service.activeTokenKey()).toBeNull();

    const capturePromise = service.animateCaptures({
      captures: [
        {
          playerId: 2,
          tokenIndex: 1,
          color: 'green',
          fromDisplayCoord: [6, 2],
          reversePath: [
            [6, 2],
            [6, 1]
          ],
          toYardDisplayCoord: [2, 2]
        }
      ],
      attackerColor: 'red'
    });
    clock.advance(30);
    expect(service.capturedTokenKeys().has('2-1')).toBe(true);
    service.cancel();
    await capturePromise;
    expect(service.lastOutcome()).toBe('CANCELLED');
    expect(service.capturedMotions()).toEqual([]);
    expect(service.capturedTokenKeys().size).toBe(0);
  });

  it('triggers safe-star landing effects, reduced-motion home completion, low-tier linear settle, and cleans up errors', async () => {
    const clock = new ManualFrameClock(0);
    const quality = new AnimationQualityService();
    quality.setMode('LOW');
    const scheduler = new AnimationScheduler(clock);
    const service = new TokenAnimationService(scheduler, quality);
    const effects = new VisualEffectsService(scheduler, quality);
    const audio = new GameAudioService();
    const playSpy = vi.spyOn(audio, 'play').mockImplementation(() => {});
    const pulseSpy = vi.spyOn(effects, 'spawnLandingPulse');
    const homeSpy = vi.spyOn(effects, 'spawnHomeCompletion');

    // 1. Safe-star cell landing with LOW quality (enableBounce = false)
    const safeHop = service.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [8, 1],
      stepDisplayCoords: [[8, 2]],
      isHomeRelease: false,
      isSafeStarCell: (r, c) => r === 8 && c === 2,
      effects,
      audio
    });
    clock.flushAll(60, 2000);
    await safeHop;
    expect(pulseSpy).toHaveBeenCalledWith(8, 2, 'red', 'safe-star', 320);
    expect(playSpy).toHaveBeenCalledWith('safe-star');

    // 2. Reduced-motion final home completion
    await service.animateTokenHops({
      playerId: 1,
      tokenIndex: 1,
      color: 'red',
      startDisplayCoord: [8, 7],
      stepDisplayCoords: [[7, 7]],
      isHomeRelease: false,
      finishedCount: 2,
      isFinalHomeCell: (r, c) => r === 7 && c === 7,
      reducedMotion: true,
      effects,
      audio
    });
    expect(homeSpy).toHaveBeenCalledWith(7, 7, 'red', 1, 1, 2, 180);
    expect(playSpy).toHaveBeenCalledWith('home');

    // 3. Error recovery inside hop timeline
    vi.spyOn(effects, 'setUnderGlow').mockImplementationOnce(() => {
      throw new Error('Synthetic glow error');
    });
    const failingHop = service.animateTokenHops({
      playerId: 1,
      tokenIndex: 2,
      color: 'red',
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [[12, 6]],
      isHomeRelease: false,
      effects
    });
    clock.flushAll(60, 1000);
    await expect(failingHop).rejects.toThrow('Synthetic glow error');
    expect(service.lastOutcome()).toBe('FAILED');
    expect(service.activeMotion()).toBeNull();
    expect(service.activeTokenKey()).toBeNull();
  });
});

describe('AnimationQualityService, HapticFeedbackService & AndroidSecurityPolicy', () => {
  const originalMatchMedia = window.matchMedia;
  const originalVibrate = navigator.vibrate;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(navigator, 'vibrate', {
      value: originalVibrate,
      configurable: true,
      writable: true
    });
  });

  it('tracks OS reduced-motion media changes, adaptive frame hysteresis, and haptic provider fallbacks', () => {
    const callbacks: ((ev: MediaQueryListEvent) => void)[] = [];
    const removeSpy = vi.fn();
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: (_: string, cb: (ev: MediaQueryListEvent) => void) => {
        callbacks.push(cb);
      },
      removeEventListener: removeSpy
    }));

    const vibrateSpy = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateSpy,
      configurable: true,
      writable: true
    });

    const quality = new AnimationQualityService();
    expect(quality.profile().effectiveTier).toBe('HIGH');

    // Degrade HIGH -> BALANCED -> LOW on sustained >24ms frames
    for (let i = 0; i < 24; i++) quality.recordFrameInterval(30);
    expect(quality.adaptiveTier()).toBe('LOW');

    // Upgrade LOW -> BALANCED -> HIGH on sustained <=18.5ms frames
    for (let i = 0; i < 120; i++) quality.recordFrameInterval(16);
    expect(quality.adaptiveTier()).toBe('HIGH');

    // OS reduced motion event overrides tier
    callbacks[0]?.({ matches: true } as MediaQueryListEvent);
    expect(quality.isReducedMotion()).toBe(true);
    expect(quality.profile().effectiveTier).toBe('REDUCED_MOTION');

    // Custom haptic provider exception isolation + browser vibrate fallback
    quality.setHapticProvider({
      trigger() {
        throw new Error('Hardware busy');
      }
    });
    expect(() => quality.triggerHaptic('CAPTURE', true)).not.toThrow();
    quality.setHapticProvider(null);
    quality.triggerHaptic('VICTORY', true);
    expect(vibrateSpy).toHaveBeenCalled();

    quality.ngOnDestroy();
    expect(removeSpy).toHaveBeenCalled();
  });

  it('dispatches native and web haptics with hop throttling and Capacitor driver wrapper', async () => {
    const calls: string[] = [];
    const mockDriver: NativeHapticsDriver = {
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
    const nativePlatform = { isAndroidNative: () => true } as unknown as PlatformService;
    const prefs = new PreferencesService();
    if (!prefs.hapticsEnabled()) {
      prefs.toggleHaptics();
    }

    const haptics = new HapticFeedbackService(nativePlatform, prefs, mockDriver);
    haptics.triggerPrimaryTap();
    haptics.trigger('DICE_ROLL');
    haptics.trigger('DICE_LANDING');
    haptics.trigger('CAPTURE');
    haptics.trigger('VICTORY');
    haptics.trigger('TOKEN_LANDING');
    haptics.trigger('TOKEN_LANDING'); // suppressed by 90ms hop cooldown
    expect(calls).toEqual(['light', 'light', 'medium', 'heavy', 'success', 'light']);

    haptics.resetThrottleForTests();
    haptics.trigger('TOKEN_LANDING');
    expect(calls).toHaveLength(7);

    // Verify default Capacitor driver factory constructs all 4 methods cleanly
    const capDriver = createCapacitorHapticsDriver();
    expect(typeof capDriver.impactLight).toBe('function');
    expect(typeof capDriver.impactMedium).toBe('function');
    expect(typeof capDriver.impactHeavy).toBe('function');
    expect(typeof capDriver.notifySuccess).toBe('function');
  });

  it('enforces all Personal and Commercial Android manifest & WebView security invariants', () => {
    const commercialClean = validateAndroidSecurityConfiguration({
      appId: EXPECTED_COMMERCIAL_ANDROID_APP_ID,
      minSdk: 26,
      targetSdk: 36,
      compileSdk: 36,
      usesCleartextTraffic: false,
      androidScheme: 'https',
      allowMixedContent: false,
      webContentsDebuggingEnabledInRelease: false,
      allowNavigationHosts: ['localhost'],
      requestedPermissions: [
        'android.permission.VIBRATE',
        'com.smvmsoftware.ludoarena.commercial.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
      ]
    });
    expect(commercialClean).toEqual({ valid: true, violations: [] });

    const invalid = validateAndroidSecurityConfiguration({
      appId: 'com.example.rogue',
      minSdk: 21,
      targetSdk: 33,
      compileSdk: 33,
      usesCleartextTraffic: true,
      serverUrl: 'https://evil.example',
      androidScheme: 'http',
      allowMixedContent: true,
      webContentsDebuggingEnabledInRelease: true,
      allowFileAccess: true,
      allowContentAccess: true,
      allowFileAccessFromFileURLs: true,
      allowUniversalAccessFromFileURLs: true,
      supportMultipleWindows: true,
      allowNavigationHosts: ['localhost', 'evil.example'],
      requestedPermissions: [
        'android.permission.CAMERA',
        'com.example.CUSTOM_UNAPPROVED'
      ]
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.violations.length).toBeGreaterThanOrEqual(13);

    // Cross-edition receiver permission rejected
    const crossPerm = validateAndroidSecurityConfiguration({
      appId: EXPECTED_ANDROID_APP_ID,
      minSdk: 26,
      targetSdk: 36,
      compileSdk: 36,
      usesCleartextTraffic: false,
      androidScheme: 'https',
      allowMixedContent: false,
      webContentsDebuggingEnabledInRelease: false,
      allowNavigationHosts: ['localhost'],
      requestedPermissions: [
        'com.smvmsoftware.ludoarena.commercial.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
      ]
    });
    expect(crossPerm.valid).toBe(false);
  });
});
