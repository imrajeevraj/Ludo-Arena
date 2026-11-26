import { Injectable, signal } from '@angular/core';
import {
  ActiveTokenMotion,
  BoardBounds,
  CapturedTokenMotion,
  CellCenter,
  TokenHopPhase
} from '../models/animation.models';
import { PlayerColor } from '../models/game.models';
import { GameAudioService } from './game-audio.service';
import { VisualEffectsService } from './visual-effects.service';

export interface TokenMotionSettings {
  stepDurationMs: number;
  releaseDurationMs: number;
  settleDurationMs: number;
  captureReactMs: number;
  captureReturnMs: number;
  hopHeightCells: number;
  releaseHopHeightCells: number;
  midairScale: number;
  releaseMidairScale: number;
  landingCompressionY: number;
  landingExpansionX: number;
}

export const DEFAULT_TOKEN_MOTION_SETTINGS: TokenMotionSettings = {
  stepDurationMs: 195,
  releaseDurationMs: 265,
  settleDurationMs: 95,
  captureReactMs: 140,
  captureReturnMs: 310,
  hopHeightCells: 0.38,
  releaseHopHeightCells: 0.52,
  midairScale: 1.24,
  releaseMidairScale: 1.28,
  landingCompressionY: 0.93,
  landingExpansionX: 1.07
};

/**
 * Fractional cell centers (in 0..14 display grid space) for the 4 circular yard slots
 * inside each of the four 6x6 quadrants:
 * - top-left quadrant (rows 0..5, cols 0..5)
 * - top-right quadrant (rows 0..5, cols 9..14)
 * - bottom-left quadrant (rows 9..14, cols 0..5)
 * - bottom-right quadrant (rows 9..14, cols 9..14)
 */
const QUADRANT_YARD_CENTERS: Record<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', [number, number][]> = {
  'top-left': [
    [1.42, 1.42],
    [1.42, 3.58],
    [3.58, 1.42],
    [3.58, 3.58]
  ],
  'top-right': [
    [1.42, 10.42],
    [1.42, 12.58],
    [3.58, 10.42],
    [3.58, 12.58]
  ],
  'bottom-left': [
    [10.42, 1.42],
    [10.42, 3.58],
    [12.58, 1.42],
    [12.58, 3.58]
  ],
  'bottom-right': [
    [10.42, 10.42],
    [10.42, 12.58],
    [12.58, 10.42],
    [12.58, 12.58]
  ]
};

@Injectable({ providedIn: 'root' })
export class TokenAnimationService {
  readonly activeMotion = signal<ActiveTokenMotion | null>(null);
  readonly capturedMotions = signal<CapturedTokenMotion[]>([]);
  readonly finishingTokens = signal<Set<string>>(new Set());
  readonly visitedDisplaySteps = signal<[number, number][]>([]);

  /** Configurable timing multiplier (1 for normal gameplay, smaller for fast unit tests) */
  timeScale = 1;

  private activeRunId = 0;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingResolve: (() => void) | null = null;

  /**
   * Computes percentage and pixel center coordinates for any logical/fractional display row & col
   * relative to the current rendered board bounds (Section 16).
   */
  getCellCenter(row: number, column: number, boardBounds: BoardBounds = { width: 540, height: 540 }): CellCenter {
    const safeWidth = Math.max(15, boardBounds.width);
    const safeHeight = Math.max(15, boardBounds.height);
    const xPercent = ((column + 0.5) / 15) * 100;
    const yPercent = ((row + 0.5) / 15) * 100;
    return {
      row,
      col: column,
      xPercent,
      yPercent,
      xPx: (xPercent / 100) * safeWidth,
      yPx: (yPercent / 100) * safeHeight,
      cellSizePx: safeWidth / 15
    };
  }

  getYardSlotDisplayCoord(
    quadrantSlot: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right',
    slotIndex: number
  ): [number, number] {
    const slots = QUADRANT_YARD_CENTERS[quadrantSlot];
    return slots[slotIndex % 4] ?? slots[0];
  }

  /**
   * Elevation curve: lift(t) = -height * sin(pi * t) (Section 6.C).
   */
  computeHopLift(t: number, maxHopHeightCells: number): number {
    const clamped = Math.max(0, Math.min(1, t));
    return -maxHopHeightCells * Math.sin(Math.PI * clamped);
  }

  isAnimating(): boolean {
    return this.activeMotion() !== null || this.capturedMotions().length > 0;
  }

  cancel(): void {
    this.activeRunId++;
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    this.activeMotion.set(null);
    this.capturedMotions.set([]);
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve();
    }
  }

  /**
   * Animates a token step-by-step along an ordered sequence of display coordinates.
   * For N steps, plays N distinct consecutive cell hops (takeoff -> midair arc -> landing squash -> settle).
   */
  async animateTokenHops(params: {
    playerId: number;
    tokenIndex: number;
    color: PlayerColor;
    startDisplayCoord: [number, number];
    stepDisplayCoords: [number, number][];
    isHomeRelease: boolean;
    isSafeStarCell?: (row: number, col: number) => boolean;
    isHomeLaneCell?: (row: number, col: number) => boolean;
    isFinalHomeCell?: (row: number, col: number) => boolean;
    effects?: VisualEffectsService;
    audio?: GameAudioService;
    reducedMotion?: boolean;
    settings?: TokenMotionSettings;
  }): Promise<void> {
    const {
      playerId,
      tokenIndex,
      color,
      startDisplayCoord,
      stepDisplayCoords,
      isHomeRelease,
      isSafeStarCell,
      isHomeLaneCell,
      isFinalHomeCell,
      effects,
      audio,
      reducedMotion = false,
      settings = DEFAULT_TOKEN_MOTION_SETTINGS
    } = params;

    if (!stepDisplayCoords.length) return;
    const runId = ++this.activeRunId;
    this.visitedDisplaySteps.set([]);

    try {
      if (reducedMotion || this.timeScale <= 0) {
        this.visitedDisplaySteps.set([...stepDisplayCoords]);
        const finalCoord = stepDisplayCoords[stepDisplayCoords.length - 1];
        if (isFinalHomeCell?.(finalCoord[0], finalCoord[1])) {
          audio?.play('home');
        } else {
          audio?.play('token-land');
        }
        this.activeMotion.set(null);
        return;
      }

      let currentFrom = startDisplayCoord;
      const totalSteps = stepDisplayCoords.length;

      for (let stepIndex = 0; stepIndex < totalSteps; stepIndex++) {
        if (this.activeRunId !== runId) return;
        const target = stepDisplayCoords[stepIndex];
        const enteringHome = isHomeLaneCell?.(target[0], target[1]) ?? false;
        const durationMs = Math.max(
          16,
          (isHomeRelease && stepIndex === 0 ? settings.releaseDurationMs : settings.stepDurationMs) * this.timeScale
        );
        const maxHop = isHomeRelease && stepIndex === 0 ? settings.releaseHopHeightCells : settings.hopHeightCells;
        const peakScale = isHomeRelease && stepIndex === 0 ? settings.releaseMidairScale : settings.midairScale;

        audio?.play('token-takeoff');
        if (!isHomeRelease || stepIndex > 0) {
          effects?.spawnTrail(Math.round(currentFrom[0]), Math.round(currentFrom[1]), color, 230);
        }

        await this.runSingleHop({
          runId,
          playerId,
          tokenIndex,
          color,
          from: currentFrom,
          to: target,
          stepIndex,
          totalSteps,
          durationMs,
          maxHop,
          peakScale,
          settings,
          isHomeRelease: isHomeRelease && stepIndex === 0,
          isEnteringHomeLane: enteringHome,
          effects
        });

        if (this.activeRunId !== runId) return;

        this.visitedDisplaySteps.update(visited => [...visited, target]);
        currentFrom = target;

        const isLastStep = stepIndex === totalSteps - 1;
        const tr = Math.round(target[0]);
        const tc = Math.round(target[1]);

        if (isLastStep && isFinalHomeCell?.(tr, tc)) {
          effects?.spawnLandingPulse(tr, tc, color, 'finish', 420);
          audio?.play('home');
          this.triggerFinishPop(`${playerId}-${tokenIndex}`);
        } else if (isLastStep && isSafeStarCell?.(tr, tc)) {
          effects?.spawnLandingPulse(tr, tc, color, 'safe-star', 320);
          audio?.play('safe-star');
        } else if (enteringHome) {
          effects?.spawnLandingPulse(tr, tc, color, 'home-entry', 230);
          audio?.play(isLastStep ? 'home-entry' : 'token-land');
        } else {
          effects?.spawnLandingPulse(
            tr,
            tc,
            color,
            isHomeRelease && stepIndex === 0 ? 'release' : isLastStep ? 'final' : 'step',
            isLastStep ? 240 : 150
          );
          audio?.play('token-land');
        }
      }

      if (this.activeRunId !== runId) return;

      // Final settling phase on destination cell
      const finalCell = stepDisplayCoords[stepDisplayCoords.length - 1];
      await this.runFinalSettle({
        runId,
        playerId,
        tokenIndex,
        color,
        cell: finalCell,
        totalSteps,
        durationMs: Math.max(12, settings.settleDurationMs * this.timeScale),
        settings
      });

      if (this.activeRunId === runId) {
        effects?.setUnderGlow(null);
        this.activeMotion.set(null);
      }
    } catch (error) {
      if (this.activeRunId === runId) {
        if (this.activeTimer !== null) {
          clearTimeout(this.activeTimer);
          this.activeTimer = null;
        }
        this.pendingResolve = null;
        this.activeMotion.set(null);
        try {
          effects?.setUnderGlow(null);
        } catch {
          // Ignore secondary cleanup error
        }
      }
      throw error;
    }
  }

  /**
   * Animates captured opponent token(s) reacting at the capture cell and returning smoothly to their home yard slot.
   */
  async animateCaptures(params: {
    captures: {
      playerId: number;
      tokenIndex: number;
      color: PlayerColor;
      fromDisplayCoord: [number, number];
      toYardDisplayCoord: [number, number];
    }[];
    attackerColor: PlayerColor;
    effects?: VisualEffectsService;
    audio?: GameAudioService;
    reducedMotion?: boolean;
    settings?: TokenMotionSettings;
  }): Promise<void> {
    const {
      captures,
      attackerColor,
      effects,
      audio,
      reducedMotion = false,
      settings = DEFAULT_TOKEN_MOTION_SETTINGS
    } = params;

    if (!captures.length) return;
    const runId = ++this.activeRunId;
    try {
      const impactCell = captures[0].fromDisplayCoord;
      effects?.spawnCaptureBurst(
        Math.round(impactCell[0]),
        Math.round(impactCell[1]),
        attackerColor,
        captures[0].color,
        440
      );
      audio?.play('capture');

      if (reducedMotion || this.timeScale <= 0) {
        this.capturedMotions.set([]);
        return;
      }

      const reactMs = Math.max(16, settings.captureReactMs * this.timeScale);
      const returnMs = Math.max(20, settings.captureReturnMs * this.timeScale);

      // Phase 1: Impact reaction shake/pop
      await new Promise<void>(resolve => {
        this.pendingResolve = resolve;
        const start = this.now();
        const frameInterval = Math.max(4, Math.min(16, reactMs / 8));
        const tick = () => {
          if (this.activeRunId !== runId) {
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
            return;
          }
          const t = Math.min(1, (this.now() - start) / reactMs);
          const shake = Math.sin(t * Math.PI * 5) * 0.14 * (1 - t);
          const popScale = 1 + 0.26 * Math.sin(t * Math.PI);
          this.capturedMotions.set(
            captures.map(c => ({
              key: `${c.playerId}-${c.tokenIndex}`,
              playerId: c.playerId,
              tokenIndex: c.tokenIndex,
              color: c.color,
              displayRow: c.fromDisplayCoord[0],
              displayCol: c.fromDisplayCoord[1] + shake,
              liftCells: -0.25 * Math.sin(t * Math.PI),
              scale: popScale,
              rotationDeg: Math.sin(t * Math.PI * 4) * 16,
              phase: 'REACTING'
            }))
          );
          if (t < 1) {
            this.activeTimer = setTimeout(tick, frameInterval);
          } else {
            this.activeTimer = null;
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
          }
        };
        tick();
      });

      if (this.activeRunId !== runId) return;

      // Phase 2: Smooth elevated arc back to home yard slot
      await new Promise<void>(resolve => {
        this.pendingResolve = resolve;
        const start = this.now();
        const frameInterval = Math.max(4, Math.min(16, returnMs / 16));
        const tick = () => {
          if (this.activeRunId !== runId) {
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
            return;
          }
          const t = Math.min(1, (this.now() - start) / returnMs);
          const ease = 1 - Math.pow(1 - t, 2.4);
          const lift = -0.65 * Math.sin(Math.PI * t);
          this.capturedMotions.set(
            captures.map(c => ({
              key: `${c.playerId}-${c.tokenIndex}`,
              playerId: c.playerId,
              tokenIndex: c.tokenIndex,
              color: c.color,
              displayRow: c.fromDisplayCoord[0] + (c.toYardDisplayCoord[0] - c.fromDisplayCoord[0]) * ease,
              displayCol: c.fromDisplayCoord[1] + (c.toYardDisplayCoord[1] - c.fromDisplayCoord[1]) * ease,
              liftCells: lift,
              scale: 1.15 - 0.15 * ease,
              rotationDeg: (1 - ease) * 12,
              phase: 'RETURNING'
            }))
          );
          if (t < 1) {
            this.activeTimer = setTimeout(tick, frameInterval);
          } else {
            this.activeTimer = null;
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
          }
        };
        tick();
      });

      if (this.activeRunId === runId) {
        this.capturedMotions.set([]);
      }
    } catch (error) {
      if (this.activeRunId === runId) {
        if (this.activeTimer !== null) {
          clearTimeout(this.activeTimer);
          this.activeTimer = null;
        }
        this.pendingResolve = null;
        this.capturedMotions.set([]);
      }
      throw error;
    }
  }

  private runSingleHop(params: {
    runId: number;
    playerId: number;
    tokenIndex: number;
    color: PlayerColor;
    from: [number, number];
    to: [number, number];
    stepIndex: number;
    totalSteps: number;
    durationMs: number;
    maxHop: number;
    peakScale: number;
    settings: TokenMotionSettings;
    isHomeRelease: boolean;
    isEnteringHomeLane: boolean;
    effects?: VisualEffectsService;
  }): Promise<void> {
    const {
      runId,
      playerId,
      tokenIndex,
      color,
      from,
      to,
      stepIndex,
      totalSteps,
      durationMs,
      maxHop,
      peakScale,
      settings,
      isHomeRelease,
      isEnteringHomeLane,
      effects
    } = params;

    return new Promise<void>(resolve => {
      this.pendingResolve = resolve;
      const start = this.now();
      const frameInterval = Math.max(4, Math.min(16, durationMs / 12));

      const step = () => {
        if (this.activeRunId !== runId) {
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve();
          return;
        }
        const elapsed = this.now() - start;
        const t = Math.min(1, elapsed / durationMs);

        // Smooth step interpolation: blends cosine ease-in-out with linear continuity
        const cosineEase = 0.5 - 0.5 * Math.cos(Math.PI * t);
        const moveT = 0.25 * t + 0.75 * cosineEase;

        const displayRow = from[0] + (to[0] - from[0]) * moveT;
        const displayCol = from[1] + (to[1] - from[1]) * moveT;
        const liftCells = this.computeHopLift(t, maxHop);
        const liftNorm = Math.sin(Math.PI * t);

        let phase: TokenHopPhase = isHomeRelease ? 'RELEASING' : 'MIDAIR';
        let scaleX = 1;
        let scaleY = 1;

        if (t < 0.22) {
          phase = isHomeRelease ? 'RELEASING' : 'TAKEOFF';
          const localT = t / 0.22;
          scaleX = 1 + (peakScale * 0.96 - 1) * localT;
          scaleY = 1 + (peakScale * 1.03 - 1) * localT;
        } else if (t < 0.80) {
          phase = isHomeRelease ? 'RELEASING' : 'MIDAIR';
          scaleX = peakScale;
          scaleY = peakScale;
        } else {
          phase = 'LANDING';
          const localT = (t - 0.80) / 0.20;
          // Approaches landing compression
          scaleX = peakScale + (settings.landingExpansionX - peakScale) * localT;
          scaleY = peakScale + (settings.landingCompressionY - peakScale) * localT;
        }

        effects?.setUnderGlow({
          row: displayRow,
          col: displayCol,
          color,
          intensity: 0.45 + 0.55 * liftNorm
        });

        this.activeMotion.set({
          playerId,
          tokenIndex,
          color,
          fromRow: from[0],
          fromCol: from[1],
          toRow: to[0],
          toCol: to[1],
          displayRow,
          displayCol,
          liftCells,
          scaleX,
          scaleY,
          shadowScale: 1 + 0.36 * liftNorm,
          shadowOpacity: 0.44 - 0.18 * liftNorm,
          phase,
          stepIndex,
          totalSteps,
          isHomeRelease,
          isEnteringHomeLane
        });

        if (t < 1) {
          this.activeTimer = setTimeout(step, frameInterval);
        } else {
          this.activeTimer = null;
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve();
        }
      };

      step();
    });
  }

  private runFinalSettle(params: {
    runId: number;
    playerId: number;
    tokenIndex: number;
    color: PlayerColor;
    cell: [number, number];
    totalSteps: number;
    durationMs: number;
    settings: TokenMotionSettings;
  }): Promise<void> {
    const { runId, playerId, tokenIndex, color, cell, totalSteps, durationMs, settings } = params;
    return new Promise<void>(resolve => {
      this.pendingResolve = resolve;
      const start = this.now();
      const frameInterval = Math.max(4, Math.min(16, durationMs / 6));

      const step = () => {
        if (this.activeRunId !== runId) {
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve();
          return;
        }
        const t = Math.min(1, (this.now() - start) / durationMs);
        // Elastic rebound from landing compression back to 1.0
        const scaleX = settings.landingExpansionX + (1 - settings.landingExpansionX) * t;
        const scaleY = settings.landingCompressionY + (1 - settings.landingCompressionY) * t;

        this.activeMotion.set({
          playerId,
          tokenIndex,
          color,
          fromRow: cell[0],
          fromCol: cell[1],
          toRow: cell[0],
          toCol: cell[1],
          displayRow: cell[0],
          displayCol: cell[1],
          liftCells: 0,
          scaleX,
          scaleY,
          shadowScale: 1,
          shadowOpacity: 0.42,
          phase: 'SETTLING',
          stepIndex: totalSteps - 1,
          totalSteps,
          isHomeRelease: false,
          isEnteringHomeLane: false
        });

        if (t < 1) {
          this.activeTimer = setTimeout(step, frameInterval);
        } else {
          this.activeTimer = null;
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve();
        }
      };

      step();
    });
  }

  private triggerFinishPop(tokenKey: string): void {
    this.finishingTokens.update(set => {
      const next = new Set(set);
      next.add(tokenKey);
      return next;
    });
    setTimeout(() => {
      this.finishingTokens.update(set => {
        const next = new Set(set);
        next.delete(tokenKey);
        return next;
      });
    }, 650);
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
