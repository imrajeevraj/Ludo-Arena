import { Injectable, Optional, signal } from '@angular/core';
import { AnimationQualityService } from '../animation/animation-quality.service';
import {
  AnimationHandle,
  AnimationScheduler,
  AnimationTerminalOutcome,
  TimelineSegmentSpec
} from '../animation/animation-scheduler';
import {
  dampedSpring,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  parabolicHop
} from '../animation/easing';
import {
  QuadrantSlot,
  computeCellCenter,
  getYardSlotDisplayCoord as getCanonicalYardSlotDisplayCoord
} from '../engine/board-geometry';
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
  captureCellMs: number;
  hopHeightCells: number;
  releaseHopHeightCells: number;
  midairScale: number;
  releaseMidairScale: number;
  landingCompressionY: number;
  landingExpansionX: number;
}

/**
 * Commercial-grade tuned token motion timings (`P04.4`, `P04.5`):
 * - Normal cell hop: 135ms (110-150ms range)
 * - Yard release arc: 215ms (180-250ms range)
 * - Final landing settle: 85ms (70-120ms range)
 * - Capture return: 95ms reaction, 26ms per reversed cell, 110ms to land in the yard
 */
export const DEFAULT_TOKEN_MOTION_SETTINGS: TokenMotionSettings = {
  stepDurationMs: 135,
  releaseDurationMs: 215,
  settleDurationMs: 85,
  captureReactMs: 95,
  captureCellMs: 26,
  hopHeightCells: 0.40,
  releaseHopHeightCells: 0.54,
  midairScale: 1.07,
  releaseMidairScale: 1.08,
  landingCompressionY: 0.92,
  landingExpansionX: 1.07
};

@Injectable({ providedIn: 'root' })
export class TokenAnimationService {
  private readonly scheduler: AnimationScheduler;
  private readonly quality: AnimationQualityService | null;

  /** High-frequency 60/144Hz motion state consumed ONLY by isolated `ActiveMotionOverlayComponent` (`REC-026`). */
  readonly activeMotion = signal<ActiveTokenMotion | null>(null);
  readonly capturedMotions = signal<CapturedTokenMotion[]>([]);
  readonly finishingTokens = signal<Set<string>>(new Set());
  readonly visitedDisplaySteps = signal<[number, number][]>([]);
  readonly lastOutcome = signal<AnimationTerminalOutcome>('COMPLETED');

  /**
   * Low-frequency transient identity signals (emit ONLY when a move/capture starts or ends, NOT per frame).
   * Consumed by `LudoBoardComponent` to hide moving/captured tokens in the static layer with 0 per-frame board CD.
   */
  readonly activeTokenKey = signal<string | null>(null);
  readonly capturedTokenKeys = signal<ReadonlySet<string>>(new Set());

  /** Configurable timing multiplier (1 for normal gameplay, smaller for fast unit tests). */
  timeScale = 1;

  private activeRunId = 0;
  private activeHandle: AnimationHandle | null = null;
  private readonly finishPopHandles = new Set<AnimationHandle>();
  private pendingResolve: (() => void) | null = null;

  constructor(
    @Optional() scheduler?: AnimationScheduler,
    @Optional() quality?: AnimationQualityService
  ) {
    this.scheduler = scheduler ?? new AnimationScheduler();
    this.quality = quality ?? null;
  }

  getCellCenter(row: number, column: number, boardBounds: BoardBounds = { width: 540, height: 540 }): CellCenter {
    return computeCellCenter(row, column, boardBounds);
  }

  getYardSlotDisplayCoord(quadrantSlot: QuadrantSlot, slotIndex: number): [number, number] {
    return getCanonicalYardSlotDisplayCoord(quadrantSlot, slotIndex);
  }

  /**
   * Canonical parabolic elevation curve: height(t) = -4 * hopHeight * t * (1 - t) (`P04.4`).
   */
  computeHopLift(t: number, maxHopHeightCells: number): number {
    return parabolicHop(t, maxHopHeightCells);
  }

  isAnimating(): boolean {
    return this.activeMotion() !== null || this.capturedMotions().length > 0;
  }

  activeFinishPopCount(): number {
    return this.finishPopHandles.size;
  }

  /**
   * Background-tab fast-forward policy (`P04.9` / `REC-020`): completes any in-flight hop/capture
   * frame track cleanly without stalling on throttled background timers.
   */
  fastForwardActiveMotion(): void {
    if (this.activeHandle?.isActive()) {
      this.activeHandle.finishImmediately();
    }
  }

  cancel(): void {
    this.activeRunId++;
    const handle = this.activeHandle;
    this.activeHandle = null;
    handle?.cancel();

    // Clear 100% of tracked finish-pop timers (closes REC-020 timer leak)
    for (const popHandle of [...this.finishPopHandles]) {
      popHandle.cancel();
    }
    this.finishPopHandles.clear();
    if (this.finishingTokens().size > 0) {
      this.finishingTokens.set(new Set());
    }

    this.activeMotion.set(null);
    this.activeTokenKey.set(null);
    this.capturedMotions.set([]);
    if (this.capturedTokenKeys().size > 0) {
      this.capturedTokenKeys.set(new Set());
    }
    this.lastOutcome.set('CANCELLED');

    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve();
    }
  }

  /**
   * Animates a token step-by-step along the canonical engine path using a single continuous
   * `AnimationScheduler` timeline (0 inter-hop `setTimeout` gaps, frame-rate independent 30-144Hz).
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
    const tokenKey = `${playerId}-${tokenIndex}`;
    const effectiveReduced = reducedMotion || (this.quality?.isReducedMotion() ?? false);
    const qualityProfile = this.quality?.profile();
    const enableBounce = qualityProfile?.enableBounce ?? true;

    this.visitedDisplaySteps.set([]);

    try {
      if (effectiveReduced || this.timeScale <= 0) {
        this.visitedDisplaySteps.set([...stepDisplayCoords]);
        const finalCoord = stepDisplayCoords[stepDisplayCoords.length - 1];
        if (isFinalHomeCell?.(finalCoord[0], finalCoord[1])) {
          audio?.play('home');
        } else {
          audio?.play('token-land');
        }
        this.activeMotion.set(null);
        this.activeTokenKey.set(null);
        this.lastOutcome.set('COMPLETED');
        return;
      }

      const totalSteps = stepDisplayCoords.length;
      const segments: TimelineSegmentSpec[] = [];
      let prevCoord: [number, number] = startDisplayCoord;

      for (let stepIndex = 0; stepIndex < totalSteps; stepIndex++) {
        const from = prevCoord;
        const target = stepDisplayCoords[stepIndex];
        const isFirstRelease = isHomeRelease && stepIndex === 0;
        const isLastStep = stepIndex === totalSteps - 1;
        const enteringHome = isHomeLaneCell?.(target[0], target[1]) ?? false;
        const stepDurationMs = isFirstRelease ? settings.releaseDurationMs : settings.stepDurationMs;
        const maxHop = isFirstRelease ? settings.releaseHopHeightCells : settings.hopHeightCells;
        const peakScale = isFirstRelease ? settings.releaseMidairScale : settings.midairScale;

        segments.push({
          name: `hop-${stepIndex}`,
          stage: (stepIndex === 0 ? 'ANTICIPATION' : 'ACTIVE_MOTION') as 'ANTICIPATION' | 'ACTIVE_MOTION',
          durationMs: stepDurationMs,
          onEnter: () => {
            audio?.play('token-takeoff');
            if (!isFirstRelease) {
              effects?.spawnTrail(Math.round(from[0]), Math.round(from[1]), color, 220);
            }
          },
          onUpdate: (t: number) => {
            const moveT = 0.2 * t + 0.8 * easeInOutCubic(t);
            const displayRow = lerp(from[0], target[0], moveT);
            const displayCol = lerp(from[1], target[1], moveT);
            const liftCells = this.computeHopLift(t, maxHop);
            const liftNorm = Math.min(1, Math.max(0, 4 * t * (1 - t)));

            let phase: TokenHopPhase = isFirstRelease ? 'RELEASING' : 'MIDAIR';
            let scaleX = 1;
            let scaleY = 1;

            if (t < 0.22) {
              phase = isFirstRelease ? 'RELEASING' : 'TAKEOFF';
              const localT = t / 0.22;
              scaleX = lerp(1, peakScale * 0.97, localT);
              scaleY = lerp(1, peakScale * 1.02, localT);
            } else if (t < 0.80) {
              phase = isFirstRelease ? 'RELEASING' : 'MIDAIR';
              scaleX = peakScale;
              scaleY = peakScale;
            } else {
              phase = 'LANDING';
              const localT = (t - 0.80) / 0.20;
              scaleX = lerp(peakScale, settings.landingExpansionX, localT);
              scaleY = lerp(peakScale, settings.landingCompressionY, localT);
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
              toRow: target[0],
              toCol: target[1],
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
              isHomeRelease: isFirstRelease,
              isEnteringHomeLane: enteringHome
            });
          },
          onExit: () => {
            this.visitedDisplaySteps.update(visited => [...visited, target]);
            const tr = Math.round(target[0]);
            const tc = Math.round(target[1]);
            if (isLastStep && isFinalHomeCell?.(tr, tc)) {
              effects?.spawnLandingPulse(tr, tc, color, 'finish', 420);
              audio?.play('home');
              this.triggerFinishPop(tokenKey);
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
                isFirstRelease ? 'release' : isLastStep ? 'final' : 'step',
                isLastStep ? 240 : 150
              );
              audio?.play('token-land');
            }
          }
        });

        prevCoord = target;
      }

      const finalCell = stepDisplayCoords[totalSteps - 1];
      segments.push({
        name: 'final-settle',
        stage: 'SETTLE' as const,
        durationMs: settings.settleDurationMs,
        onUpdate: (t: number) => {
          const s = enableBounce ? dampedSpring(t, 7, 10) : t;
          const scaleX = lerp(settings.landingExpansionX, 1, s);
          const scaleY = lerp(settings.landingCompressionY, 1, s);
          this.activeMotion.set({
            playerId,
            tokenIndex,
            color,
            fromRow: finalCell[0],
            fromCol: finalCell[1],
            toRow: finalCell[0],
            toCol: finalCell[1],
            displayRow: finalCell[0],
            displayCol: finalCell[1],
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
        }
      });

      this.activeTokenKey.set(tokenKey);

      let capturedError: unknown = null;
      let hadError = false;

      await new Promise<void>(resolve => {
        this.pendingResolve = resolve;
        this.activeHandle = this.scheduler.runTimeline(segments, {
          tag: `token-hop-${tokenKey}`,
          timeScale: this.timeScale,
          onComplete: () => {
            if (this.activeRunId === runId) {
              this.activeHandle = null;
              effects?.setUnderGlow(null);
              this.activeMotion.set(null);
              this.activeTokenKey.set(null);
              this.lastOutcome.set('COMPLETED');
            }
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
          },
          onCancel: () => {
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            this.lastOutcome.set('CANCELLED');
            resolve();
          },
          onError: error => {
            hadError = true;
            capturedError = error;
            this.activeHandle = null;
            this.activeMotion.set(null);
            this.activeTokenKey.set(null);
            this.lastOutcome.set('FAILED');
            try {
              effects?.setUnderGlow(null);
            } catch {
              // Ignore secondary cleanup error
            }
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve();
          }
        });
      });

      if (hadError) {
        throw capturedError;
      }
    } catch (error) {
      if (this.activeRunId === runId) {
        this.activeHandle?.cancel();
        this.activeHandle = null;
        this.pendingResolve = null;
        this.activeMotion.set(null);
        this.activeTokenKey.set(null);
        this.lastOutcome.set('FAILED');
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
   * Retraces each captured token?s track independently on the shared frame scheduler.
   */
  async animateCaptures(params: {
    captures: {
      playerId: number;
      tokenIndex: number;
      color: PlayerColor;
      fromDisplayCoord: [number, number];
      reversePath: readonly [number, number][];
      toYardDisplayCoord: [number, number];
    }[];
    attackerColor: PlayerColor;
    effects?: VisualEffectsService;
    audio?: GameAudioService;
    reducedMotion?: boolean;
    settings?: TokenMotionSettings;
    checkpoint?: Promise<unknown>;
    shouldSettle?: () => boolean;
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
    const effectiveReduced = reducedMotion || (this.quality?.isReducedMotion() ?? false);

    try {
      if (!effectiveReduced && this.timeScale > 0) {
        this.capturedTokenKeys.set(new Set(captures.map(c => `${c.playerId}-${c.tokenIndex}`)));
      }
      if (params.checkpoint) await params.checkpoint;
      if (this.activeRunId !== runId) return;

      if (params.shouldSettle?.()) {
        this.capturedMotions.set([]);
        this.capturedTokenKeys.set(new Set());
        this.lastOutcome.set('COMPLETED');
        return;
      }
      const impactCell = captures[0].fromDisplayCoord;
      effects?.spawnCaptureBurst(
        Math.round(impactCell[0]), Math.round(impactCell[1]), attackerColor, captures[0].color, 440
      );
      audio?.play('capture');

      if (effectiveReduced || this.timeScale <= 0) {
        this.lastOutcome.set('COMPLETED');
        return;
      }
      const landingMs = 110;
      const paths = captures.map(token => [...token.reversePath, token.toYardDisplayCoord]);
      const duration = Math.max(...paths.map(path => (path.length - 2) * settings.captureCellMs + landingMs));

      let capturedError: unknown = null;
      let hadError = false;

      await new Promise<void>(resolve => {
        this.pendingResolve = resolve;
        this.activeHandle = this.scheduler.runTimeline(
          [
            {
              name: 'capture-impact-react',
              stage: 'IMPACT',
              durationMs: settings.captureReactMs,
              onUpdate: t => {
                const shake = Math.sin(t * Math.PI * 5) * 0.14 * (1 - t);
                const popScale = 1 + 0.24 * Math.sin(t * Math.PI);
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
              }
            },
            {
              name: 'capture-yard-return',
              stage: 'ACTIVE_MOTION',
              durationMs: duration,
              onUpdate: progress => {
                const elapsed = progress * duration;
                this.capturedMotions.set(captures.map((token, index) => {
                  const path = paths[index];
                  const boardSegments = path.length - 2;
                  const boardDuration = boardSegments * settings.captureCellMs;
                  const landing = elapsed >= boardDuration;
                  const segment = landing ? boardSegments : Math.floor(elapsed / settings.captureCellMs);
                  const fraction = landing ? Math.min(1, (elapsed - boardDuration) / landingMs)
                    : (elapsed / settings.captureCellMs) - segment;
                  const from = path[segment];
                  const to = path[segment + 1];
                  const blend = landing ? easeOutCubic(fraction) : fraction;
                  return {
                    key: `${token.playerId}-${token.tokenIndex}`,
                    playerId: token.playerId,
                    tokenIndex: token.tokenIndex,
                    color: token.color,
                    displayRow: lerp(from[0], to[0], blend),
                    displayCol: lerp(from[1], to[1], blend),
                    liftCells: parabolicHop(fraction, landing ? 0.36 : 0.13),
                    scale: 1 + Math.sin(fraction * Math.PI) * 0.08,
                    rotationDeg: 0,
                    phase: 'RETURNING'
                  };
                }));
              }
            }
          ],
          {
            tag: 'capture-return',
            timeScale: this.timeScale,
            onComplete: () => {
              if (this.activeRunId === runId) {
                this.activeHandle = null;
                this.capturedMotions.set([]);
                this.capturedTokenKeys.set(new Set());
                this.lastOutcome.set('COMPLETED');
              }
              if (this.pendingResolve === resolve) this.pendingResolve = null;
              resolve();
            },
            onCancel: () => {
              if (this.pendingResolve === resolve) this.pendingResolve = null;
              this.lastOutcome.set('CANCELLED');
              resolve();
            },
            onError: error => {
              hadError = true;
              capturedError = error;
              this.activeHandle = null;
              this.capturedMotions.set([]);
              this.capturedTokenKeys.set(new Set());
              this.lastOutcome.set('FAILED');
              if (this.pendingResolve === resolve) this.pendingResolve = null;
              resolve();
            }
          }
        );
      });

      if (hadError) {
        throw capturedError;
      }
    } catch (error) {
      if (this.activeRunId === runId) {
        this.activeHandle?.cancel();
        this.activeHandle = null;
        this.pendingResolve = null;
        this.capturedMotions.set([]);
        this.capturedTokenKeys.set(new Set());
        this.lastOutcome.set('FAILED');
      }
      throw error;
    }
  }

  private triggerFinishPop(tokenKey: string): void {
    this.finishingTokens.update(set => {
      const next = new Set(set);
      next.add(tokenKey);
      return next;
    });
    const handle = this.scheduler.scheduleDelayed(
      Math.max(16, 650 * Math.max(0.05, this.timeScale)),
      () => {
        this.finishPopHandles.delete(handle);
        this.finishingTokens.update(set => {
          const next = new Set(set);
          next.delete(tokenKey);
          return next;
        });
      },
      `finish-pop-${tokenKey}`
    );
    this.finishPopHandles.add(handle);
  }
}
