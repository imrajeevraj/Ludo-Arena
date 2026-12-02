import { Injectable, OnDestroy, computed, signal } from '@angular/core';

export type VisualQualityMode = 'AUTO' | 'HIGH' | 'BALANCED' | 'LOW' | 'REDUCED_MOTION';

export type HapticEvent =
  | 'DICE_ROLL'
  | 'DICE_LANDING'
  | 'TOKEN_LANDING'
  | 'CAPTURE'
  | 'TOKEN_FINISH'
  | 'VICTORY';

export interface HapticProvider {
  trigger(event: HapticEvent): void;
}

export interface EffectiveQualityProfile {
  readonly effectiveTier: 'HIGH' | 'BALANCED' | 'LOW' | 'REDUCED_MOTION';
  readonly reducedMotion: boolean;
  readonly maxTrails: number;
  readonly maxLandingPulses: number;
  readonly maxCaptureBursts: number;
  readonly enableShadows: boolean;
  readonly enableParticles: boolean;
  readonly enableBounce: boolean;
}

const PROFILES: Record<EffectiveQualityProfile['effectiveTier'], EffectiveQualityProfile> = {
  HIGH: {
    effectiveTier: 'HIGH',
    reducedMotion: false,
    maxTrails: 6,
    maxLandingPulses: 5,
    maxCaptureBursts: 4,
    enableShadows: true,
    enableParticles: true,
    enableBounce: true
  },
  BALANCED: {
    effectiveTier: 'BALANCED',
    reducedMotion: false,
    maxTrails: 4,
    maxLandingPulses: 3,
    maxCaptureBursts: 3,
    enableShadows: true,
    enableParticles: true,
    enableBounce: true
  },
  LOW: {
    effectiveTier: 'LOW',
    reducedMotion: false,
    maxTrails: 2,
    maxLandingPulses: 2,
    maxCaptureBursts: 2,
    enableShadows: false,
    enableParticles: false,
    enableBounce: false
  },
  REDUCED_MOTION: {
    effectiveTier: 'REDUCED_MOTION',
    reducedMotion: true,
    maxTrails: 0,
    maxLandingPulses: 1,
    maxCaptureBursts: 1,
    enableShadows: false,
    enableParticles: false,
    enableBounce: false
  }
};

const HAPTIC_PATTERNS: Record<HapticEvent, number | number[]> = {
  DICE_ROLL: 10,
  DICE_LANDING: 8,
  TOKEN_LANDING: 6,
  CAPTURE: [18, 25, 28],
  TOKEN_FINISH: [15, 20, 35],
  VICTORY: [15, 20, 35, 20, 40]
};

/**
 * Adaptive rendering quality controller, reactive `prefers-reduced-motion` tracker (`P04.10`),
 * and platform-neutral haptic abstraction (`P04.8`, ready for Phase 06 without native plugins).
 */
@Injectable({ providedIn: 'root' })
export class AnimationQualityService implements OnDestroy {
  readonly requestedMode = signal<VisualQualityMode>('AUTO');
  readonly osReducedMotion = signal<boolean>(this.queryOsReducedMotion());
  readonly adaptiveTier = signal<'HIGH' | 'BALANCED' | 'LOW'>('HIGH');

  private slowFrameStreak = 0;
  private fastFrameStreak = 0;
  private mediaQuery: MediaQueryList | null = null;
  private mediaListener: ((event: MediaQueryListEvent) => void) | null = null;
  private customHapticProvider: HapticProvider | null = null;

  readonly profile = computed<EffectiveQualityProfile>(() => {
    // Never increase motion against OS reduced-motion accessibility requirements (`P04.10`)
    if (this.osReducedMotion() || this.requestedMode() === 'REDUCED_MOTION') {
      return PROFILES.REDUCED_MOTION;
    }
    const mode = this.requestedMode();
    if (mode === 'AUTO') {
      return PROFILES[this.adaptiveTier()];
    }
    return PROFILES[mode];
  });

  readonly isReducedMotion = computed<boolean>(() => this.profile().reducedMotion);

  constructor() {
    this.attachMediaListener();
  }

  setMode(mode: VisualQualityMode): void {
    this.requestedMode.set(mode);
  }

  setHapticProvider(provider: HapticProvider | null): void {
    this.customHapticProvider = provider;
  }

  /**
   * Feeds measured frame delta (ms) into the hysteresis controller so `AUTO` mode degrades smoothly
   * under sustained frame drops without oscillating back and forth.
   */
  recordFrameInterval(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0 || deltaMs > 250) {
      // Ignore tab-backgrounding gaps (>250ms) so backgrounding does not falsely downgrade GPU tier
      return;
    }
    if (deltaMs > 24) {
      this.slowFrameStreak++;
      this.fastFrameStreak = 0;
      if (this.slowFrameStreak >= 12) {
        const current = this.adaptiveTier();
        if (current === 'HIGH') this.adaptiveTier.set('BALANCED');
        else if (current === 'BALANCED') this.adaptiveTier.set('LOW');
        this.slowFrameStreak = 0;
      }
    } else if (deltaMs <= 18.5) {
      this.fastFrameStreak++;
      this.slowFrameStreak = 0;
      if (this.fastFrameStreak >= 60) {
        const current = this.adaptiveTier();
        if (current === 'LOW') this.adaptiveTier.set('BALANCED');
        else if (current === 'BALANCED') this.adaptiveTier.set('HIGH');
        this.fastFrameStreak = 0;
      }
    }
  }

  triggerHaptic(event: HapticEvent, enabled = true): void {
    if (!enabled) return;
    if (this.customHapticProvider) {
      try {
        this.customHapticProvider.trigger(event);
      } catch {
        // Haptic errors must never impact gameplay
      }
      return;
    }
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if ((navigator as { userActivation?: { hasBeenActive?: boolean } }).userActivation?.hasBeenActive === false) {
      return;
    }
    try {
      navigator.vibrate(HAPTIC_PATTERNS[event]);
    } catch {
      // Ignore browser vibration restrictions
    }
  }

  refreshOsReducedMotion(): boolean {
    const val = this.queryOsReducedMotion();
    this.osReducedMotion.set(val);
    return val;
  }

  ngOnDestroy(): void {
    if (this.mediaQuery && this.mediaListener) {
      this.mediaQuery.removeEventListener?.('change', this.mediaListener);
    }
    this.mediaQuery = null;
    this.mediaListener = null;
  }

  private queryOsReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private attachMediaListener(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    try {
      this.mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.mediaListener = (ev: MediaQueryListEvent) => {
        this.osReducedMotion.set(ev.matches);
      };
      this.mediaQuery.addEventListener?.('change', this.mediaListener);
    } catch {
      this.mediaQuery = null;
    }
  }
}
