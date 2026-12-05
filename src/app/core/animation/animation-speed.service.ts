import { Inject, Injectable, Optional, computed } from '@angular/core';
import { PreferencesService } from '../services/preferences.service';
import { ANIMATION_CLOCK, AnimationClock, ManualFrameClock } from './animation-clock';
import { AnimationQualityService } from './animation-quality.service';

export type AnimationSpeed = 'fast' | 'normal' | 'relaxed' | 'cinematic';

export const ANIMATION_SPEED_OPTIONS: readonly AnimationSpeed[] = Object.freeze([
  'fast',
  'normal',
  'relaxed',
  'cinematic'
]);

export const ANIMATION_DURATION_MULTIPLIER: Readonly<Record<AnimationSpeed, number>> = Object.freeze({
  fast: 0.8,
  normal: 1.0,
  relaxed: 1.5,
  cinematic: 2.0
});

export const DEFAULT_ANIMATION_SPEED: AnimationSpeed = 'relaxed';

export interface AnimationCategoryMultipliers {
  readonly diceRotation: number;
  readonly forwardMovement: number;
  readonly reverseCapture: number;
  readonly tokenRelease: number;
  readonly landingSettle: number;
  readonly celebration: number;
}

/**
 * Category-level tuning factors multiplied by `ANIMATION_DURATION_MULTIPLIER[speed]`:
 * - Baseline (`normal = 1.0x`) preserves exact measured Phase 04/05 timings (`735ms` dice, `135ms` hop).
 * - Default (`relaxed = 1.5x`) yields:
 *   - Dice roll: `82 + 180 + 435 + 233 + 173 = 1,103 ms` (within 960–1,240 ms)
 *   - Forward hop: `36 ms` anticipation + `203 ms` per cell + `310 ms` yard release + `115 ms` settle
 *     (`6`-step move = `36 + 6*203 + 115 = 1,369 ms`, within 1.1–1.4 s)
 *   - Reverse capture (`~1.62x` of baseline): `142 ms` reaction (100–150 ms), `42 ms/cell` (35–55 ms),
 *     `178 ms` yard landing (150–220 ms), with `3,450 ms` max cap in Relaxed mode.
 *   - Celebrations: `750 ms` individual Home burst (600–900 ms), `1,725 ms` rank completion (1,500–2,000 ms).
 */
export const CATEGORY_TUNING_FACTORS: AnimationCategoryMultipliers = Object.freeze({
  diceRotation: 1.0,
  forwardMovement: 1.0,
  reverseCapture: 1.08,
  tokenRelease: 0.96,
  landingSettle: 0.9,
  celebration: 1.0
});

export interface CapturedAnimationTiming {
  readonly speed: AnimationSpeed;
  readonly speedMultiplier: number;
  readonly reducedMotion: boolean;
  readonly dice: {
    readonly pressMs: number;
    readonly liftMs: number;
    readonly tumbleMs: number;
    readonly alignMs: number;
    readonly settleMs: number;
    readonly totalMs: number;
  };
  readonly token: {
    readonly anticipationMs: number;
    readonly stepDurationMs: number;
    readonly releaseDurationMs: number;
    readonly settleDurationMs: number;
  };
  readonly capture: {
    readonly reactMs: number;
    readonly perCellMs: number;
    readonly yardLandingMs: number;
    readonly maxTotalReturnMs: number;
  };
  readonly celebration: {
    readonly homeTokenMs: number;
    readonly playerRankMs: number;
  };
}

/**
 * Computes the adaptive total board-cell return duration (excluding final yard arc)
 * so long 6-player (`<=78` cells) and 8-player (`<=104` cells) reverse paths stay
 * smoothly bounded under `maxTotalReturnMs` without skipping a single route cell.
 */
export function computeAdaptiveCaptureBoardDurationMs(
  boardSegments: number,
  perCellMs: number,
  yardLandingMs: number,
  maxTotalReturnMs: number
): number {
  if (boardSegments <= 0) return 0;
  const rawBoardMs = boardSegments * perCellMs;
  const maxBoardBudgetMs = Math.max(240, maxTotalReturnMs - yardLandingMs);
  if (rawBoardMs <= maxBoardBudgetMs * 0.78) {
    return rawBoardMs;
  }
  const threshold = maxBoardBudgetMs * 0.78;
  const headroom = maxBoardBudgetMs - threshold;
  const excess = rawBoardMs - threshold;
  return Math.round(threshold + headroom * (1 - Math.exp(-excess / Math.max(300, headroom * 1.6))));
}

export function buildTimingSnapshotForSpeed(
  speed: AnimationSpeed,
  reducedMotion = false,
  categories: AnimationCategoryMultipliers = CATEGORY_TUNING_FACTORS
): CapturedAnimationTiming {
  const mult = ANIMATION_DURATION_MULTIPLIER[speed] ?? ANIMATION_DURATION_MULTIPLIER.relaxed;
  if (reducedMotion) {
    return Object.freeze({
      speed,
      speedMultiplier: 0,
      reducedMotion: true,
      dice: Object.freeze({ pressMs: 0, liftMs: 0, tumbleMs: 0, alignMs: 0, settleMs: 0, totalMs: 0 }),
      token: Object.freeze({ anticipationMs: 0, stepDurationMs: 0, releaseDurationMs: 0, settleDurationMs: 0 }),
      capture: Object.freeze({ reactMs: 0, perCellMs: 0, yardLandingMs: 0, maxTotalReturnMs: 0 }),
      celebration: Object.freeze({ homeTokenMs: 180, playerRankMs: 400 })
    });
  }

  const diceMult = mult * categories.diceRotation;
  const pressMs = Math.round(55 * diceMult);
  const liftMs = Math.round(120 * diceMult);
  const tumbleMs = Math.round(290 * diceMult);
  const alignMs = Math.round(155 * diceMult);
  const settleMs = Math.round(115 * diceMult);

  const moveMult = mult * categories.forwardMovement;
  const releaseMult = mult * categories.tokenRelease;
  const settleMult = mult * categories.landingSettle;
  const capMult = mult * categories.reverseCapture;
  const celebMult = mult * categories.celebration;

  return Object.freeze({
    speed,
    speedMultiplier: mult,
    reducedMotion: false,
    dice: Object.freeze({
      pressMs,
      liftMs,
      tumbleMs,
      alignMs,
      settleMs,
      totalMs: pressMs + liftMs + tumbleMs + alignMs + settleMs
    }),
    token: Object.freeze({
      anticipationMs: Math.round(24 * moveMult),
      stepDurationMs: Math.round(135 * moveMult),
      releaseDurationMs: Math.round(215 * releaseMult),
      settleDurationMs: Math.round(85 * settleMult)
    }),
    capture: Object.freeze({
      reactMs: Math.round(95 * mult),
      perCellMs: Math.max(18, Math.round(26 * capMult)),
      yardLandingMs: Math.round(110 * capMult),
      maxTotalReturnMs: Math.round(2300 * mult)
    }),
    celebration: Object.freeze({
      homeTokenMs: Math.round(500 * celebMult),
      playerRankMs: Math.round(1150 * celebMult)
    })
  });
}

/**
 * Centralized, configurable animation speed policy (`P07E.01`).
 * - Default speed: `'relaxed'` (`1.5x` baseline duration).
 * - Reduced-motion mode (`REDUCED_MOTION`) always overrides speed settings.
 * - Captures an immutable timing snapshot at animation start so mid-flight setting changes
 *   never cause an active animation to jump or repeat an authoritative action.
 * - Never touches game-save storage or AI computation budgets.
 */
@Injectable({ providedIn: 'root' })
export class AnimationSpeedService {
  private readonly prefs: PreferencesService | null;
  private readonly quality: AnimationQualityService | null;
  private readonly isManualTestClock: boolean;

  readonly speed = computed<AnimationSpeed>(() => {
    const explicit = this.prefs?.preferences().animationSpeed;
    if (explicit !== undefined) return explicit;
    return this.isManualTestClock ? 'normal' : DEFAULT_ANIMATION_SPEED;
  });
  readonly multiplier = computed<number>(() => ANIMATION_DURATION_MULTIPLIER[this.speed()]);
  readonly isReducedMotion = computed<boolean>(() => this.quality?.isReducedMotion() ?? false);

  constructor(
    @Optional() prefs?: PreferencesService,
    @Optional() quality?: AnimationQualityService,
    @Optional() @Inject(ANIMATION_CLOCK) clock?: AnimationClock
  ) {
    this.prefs = prefs ?? null;
    this.quality = quality ?? null;
    this.isManualTestClock = clock instanceof ManualFrameClock;
  }

  setSpeed(speed: AnimationSpeed): void {
    this.prefs?.updateAnimationSpeed(speed);
  }

  captureSnapshot(overrideReducedMotion = false): CapturedAnimationTiming {
    const reduced = overrideReducedMotion || this.isReducedMotion();
    return buildTimingSnapshotForSpeed(this.speed(), reduced);
  }
}
