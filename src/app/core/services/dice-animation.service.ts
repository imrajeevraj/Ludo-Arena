import { Injectable, Optional, signal } from '@angular/core';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { AnimationSpeedService } from '../animation/animation-speed.service';
import {
  AnimationHandle,
  AnimationScheduler,
  AnimationTerminalOutcome
} from '../animation/animation-scheduler';
import {
  createPresentationRng,
  dampedSpring,
  easeInCubic,
  easeOutCubic,
  lerp
} from '../animation/easing';
import { Dice3DRotation, DiceAnimationSnapshot, DiceRollStage } from '../models/animation.models';
import { GameAudioService } from './game-audio.service';

/**
 * Target 3D Euler rotations (in degrees) that bring each die face (1..6) directly to the front viewer (+Z).
 * Cube faces in Dice3DComponent:
 * - Face 1: front  (rotateY(0deg))
 * - Face 2: back   (rotateY(180deg))
 * - Face 3: right  (rotateY(90deg))   -> cube needs rotateY(-90deg)
 * - Face 4: left   (rotateY(-90deg))  -> cube needs rotateY(90deg)
 * - Face 5: top    (rotateX(90deg))   -> cube needs rotateX(-90deg)
 * - Face 6: bottom (rotateX(-90deg))  -> cube needs rotateX(90deg)
 */
export const DICE_FACE_ROTATIONS: Record<number, Dice3DRotation> = {
  1: { x: 0, y: 0, z: 0 },
  2: { x: 0, y: 180, z: 0 },
  3: { x: 0, y: -90, z: 0 },
  4: { x: 0, y: 90, z: 0 },
  5: { x: -90, y: 0, z: 0 },
  6: { x: 90, y: 0, z: 0 }
};

export interface DiceTimingProfile {
  pressMs: number;
  liftMs: number;
  tumbleMs: number;
  alignMs: number;
  settleMs: number;
}

/**
 * Tuned 5-stage commercial dice timing (`P04.3`, total = 735ms within 700-950ms target).
 */
export const DEFAULT_DICE_TIMING: DiceTimingProfile = {
  pressMs: 55,
  liftMs: 120,
  tumbleMs: 290,
  alignMs: 155,
  settleMs: 115
};

const PRESS_START_SCALE = 0.96;
const PRESS_START_TWIST = 5;

@Injectable({ providedIn: 'root' })
export class DiceAnimationService {
  private readonly scheduler: AnimationScheduler;
  private readonly quality: AnimationQualityService | null;
  private readonly speedPolicy: AnimationSpeedService | null;

  readonly snapshot = signal<DiceAnimationSnapshot>({
    playerId: null,
    stage: 'IDLE',
    targetValue: 1,
    visibleValue: 1,
    rotation: { ...DICE_FACE_ROTATIONS[1] },
    scale: 1,
    liftPx: 0,
    shadowScale: 1,
    shadowBlurPx: 4,
    shadowOpacity: 0.35
  });

  readonly faceByPlayer = signal<Record<number, number>>({});
  readonly rotationByPlayer = signal<Record<number, Dice3DRotation>>({});
  readonly lastOutcome = signal<AnimationTerminalOutcome>('COMPLETED');
  readonly lastCapturedTiming = signal<DiceTimingProfile>({ ...DEFAULT_DICE_TIMING });

  private activeHandle: AnimationHandle | null = null;
  private pendingResolve: ((value: number) => void) | null = null;
  private activeRunId = 0;
  private rollingLock = false;
  private presentationRng = createPresentationRng(0x51d1ce42);

  /** Configurable timing multiplier (1 for normal gameplay, smaller for fast tests). */
  timeScale = 1;

  constructor(
    @Optional() scheduler?: AnimationScheduler,
    @Optional() quality?: AnimationQualityService,
    @Optional() speedPolicy?: AnimationSpeedService
  ) {
    this.scheduler = scheduler ?? new AnimationScheduler();
    this.quality = quality ?? null;
    this.speedPolicy = speedPolicy ?? null;
  }

  /**
   * Seeds the presentation-only visual spin variation RNG (strictly separate from DiceProbabilityService).
   */
  setPresentationSeed(seed: number): void {
    this.presentationRng = createPresentationRng(seed);
  }

  isAnimating(): boolean {
    return this.rollingLock;
  }

  getFaceForPlayer(playerId: number): number {
    return this.faceByPlayer()[playerId] ?? 1;
  }

  /** A result-independent twist that can run while the pending roll is being saved. */
  prepareRoll(playerId: number): void {
    const face = this.getFaceForPlayer(playerId);
    this.activeHandle = this.scheduler.scheduleTrack({
      tag: 'dice-preview',
      durationMs: DEFAULT_DICE_TIMING.pressMs * this.timeScale,
      onUpdate: progress => this.publishFace(playerId, face, 'PRESSING',
        lerp(PRESS_START_SCALE, 0.91, progress), PRESS_START_TWIST + 10 * progress)
    });
  }

  getRotationForPlayer(playerId: number): Dice3DRotation {
    const active = this.snapshot();
    if (active.playerId === playerId && active.stage !== 'IDLE') {
      return active.rotation;
    }
    const saved = this.rotationByPlayer()[playerId];
    if (saved) return saved;
    const face = this.getFaceForPlayer(playerId);
    return DICE_FACE_ROTATIONS[face] ?? DICE_FACE_ROTATIONS[1];
  }

  setInitialFaces(entries: Iterable<[number, number]>): void {
    const faces: Record<number, number> = {};
    const rotations: Record<number, Dice3DRotation> = {};
    for (const [playerId, value] of entries) {
      const clamped = Math.min(6, Math.max(1, Math.round(value)));
      faces[playerId] = clamped;
      rotations[playerId] = { ...DICE_FACE_ROTATIONS[clamped] };
    }
    this.faceByPlayer.set(faces);
    this.rotationByPlayer.set(rotations);
  }

  /**
   * Deterministic visual recovery helper (P01.4 / REC-003a): settles a single player's die face
   * to the authoritative result and releases any active animation lock without wiping other players.
   */
  settleFaceImmediately(playerId: number, finalResult: number): void {
    this.activeRunId++;
    this.rollingLock = false;
    this.activeHandle?.cancel();
    this.activeHandle = null;
    this.pendingResolve = null;
    const clamped = Math.min(6, Math.max(1, Math.round(finalResult)));
    const targetRot = DICE_FACE_ROTATIONS[clamped] ?? DICE_FACE_ROTATIONS[1];
    this.lastOutcome.set('COMPLETED');
    this.commitSettledFace(playerId, clamped, targetRot);
  }

  /**
   * Background-tab fast-forward policy (`P04.9` / `REC-020`): completes any in-flight roll timeline
   * immediately on the authoritative result so background tabs never stall for seconds.
   */
  fastForwardActiveRoll(): void {
    if (this.activeHandle?.isActive()) {
      this.activeHandle.finishImmediately();
    }
  }

  reset(): void {
    this.cancel();
    this.faceByPlayer.set({});
    this.rotationByPlayer.set({});
  }

  cancel(): void {
    this.activeRunId++;
    this.rollingLock = false;
    const handle = this.activeHandle;
    this.activeHandle = null;
    handle?.cancel();
    this.lastOutcome.set('CANCELLED');

    const current = this.snapshot();
    const settledRotation = DICE_FACE_ROTATIONS[current.targetValue] ?? DICE_FACE_ROTATIONS[1];
    this.snapshot.set({
      ...current,
      stage: 'IDLE',
      visibleValue: current.targetValue,
      rotation: { ...settledRotation },
      scale: 1,
      liftPx: 0,
      shadowScale: 1,
      shadowBlurPx: 4,
      shadowOpacity: 0.35
    });
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve(current.targetValue);
    }
  }

  /**
   * Animates a 3D dice roll for `playerId` landing on the predetermined `finalResult` (1..6).
   * Driven by `AnimationScheduler` (`requestAnimationFrame`), frame-rate independent (30-144Hz),
   * and guaranteed to settle on the exact authoritative target face without altering `finalResult`.
   */
  animateRoll(
    playerId: number,
    finalResult: number,
    audio?: GameAudioService,
    reducedMotion = false,
    explicitTiming?: DiceTimingProfile
  ): Promise<number> {
    if (this.rollingLock) {
      return Promise.reject(new Error('Dice animation is already in progress'));
    }
    if (!Number.isInteger(finalResult) || finalResult < 1 || finalResult > 6) {
      return Promise.reject(new RangeError('Dice result must be an integer between 1 and 6'));
    }

    const storedResult = finalResult;
    this.rollingLock = true;
    const runId = ++this.activeRunId;
    const startFace = this.getFaceForPlayer(playerId);
    const current = this.snapshot();
    const preview = current.playerId === playerId && current.stage === 'PRESSING' ? current : null;
    this.activeHandle?.cancel();
    this.activeHandle = null;
    const startRot = preview?.rotation ?? DICE_FACE_ROTATIONS[startFace];
    const startScale = preview?.scale ?? PRESS_START_SCALE;
    const targetBaseRot = DICE_FACE_ROTATIONS[storedResult];
    const effectiveReduced = reducedMotion || (this.quality?.isReducedMotion() ?? false);
    const capturedSpeedSnap = this.speedPolicy?.captureSnapshot(effectiveReduced);
    const timing: DiceTimingProfile = explicitTiming
      ? { ...explicitTiming }
      : capturedSpeedSnap
        ? {
            pressMs: capturedSpeedSnap.dice.pressMs,
            liftMs: capturedSpeedSnap.dice.liftMs,
            tumbleMs: capturedSpeedSnap.dice.tumbleMs,
            alignMs: capturedSpeedSnap.dice.alignMs,
            settleMs: capturedSpeedSnap.dice.settleMs
          }
        : { ...DEFAULT_DICE_TIMING };
    this.lastCapturedTiming.set(timing);
    const qualityProfile = this.quality?.profile();
    const enableBounce = qualityProfile?.enableBounce ?? true;

    this.safePlay(audio, 'dice-activate');

    if (effectiveReduced || this.timeScale <= 0) {
      this.commitSettledFace(playerId, storedResult, targetBaseRot);
      this.safePlay(audio, 'dice-settle');
      this.rollingLock = false;
      this.lastOutcome.set('COMPLETED');
      return Promise.resolve(storedResult);
    }

    // Presentation-only varied full-turn spin multiples so every roll looks organic while ending on exact face
    const extraTurnsX = this.presentationRng() > 0.5 ? 720 : 1080;
    const extraTurnsY = this.presentationRng() > 0.5 ? 1080 : 720;
    const spinDirectionZ = this.presentationRng() > 0.5 ? 360 : -360;
    const spinX = extraTurnsX + targetBaseRot.x;
    const spinY = extraTurnsY + targetBaseRot.y;
    const spinZ = spinDirectionZ + targetBaseRot.z;

    let tumbleStarted = false;
    let settleAudioPlayed = false;

    const emitFrame = (
      stage: DiceRollStage,
      rotProgress: number,
      scale: number,
      liftPx: number,
      tiltZ: number
    ) => {
      const currentRotation: Dice3DRotation = {
        x: lerp(startRot.x, spinX, rotProgress),
        y: lerp(startRot.y, spinY, rotProgress),
        z: lerp(startRot.z, spinZ, rotProgress) + tiltZ
      };
      const elevationRatio = Math.max(0, -liftPx / 24);
      this.snapshot.set({
        playerId,
        stage,
        targetValue: storedResult,
        visibleValue: startFace,
        rotation: currentRotation,
        scale,
        liftPx,
        shadowScale: 1 + 0.42 * elevationRatio,
        shadowBlurPx: 4 + 10 * elevationRatio,
        shadowOpacity: 0.38 - 0.16 * elevationRatio
      });
    };

    return new Promise<number>(resolve => {
      this.pendingResolve = resolve;

      this.activeHandle = this.scheduler.runTimeline(
        [
          {
            name: 'dice-anticipation',
            stage: 'ANTICIPATION',
            durationMs: timing.pressMs,
            onUpdate: t => {
              const e = easeInCubic(t);
              emitFrame('PRESSING', 0.02 * e, lerp(startScale, 0.91, e), 2.5 * e, 0);
            }
          },
          {
            name: 'dice-acceleration',
            stage: 'ACCELERATION',
            durationMs: timing.liftMs,
            onUpdate: t => {
              const e = easeOutCubic(t);
              emitFrame(
                'LIFTING',
                0.02 + 0.18 * e,
                0.91 + 0.49 * e,
                -22 * e,
                18 * Math.sin(t * Math.PI)
              );
            }
          },
          {
            name: 'dice-free-rotation',
            stage: 'ACTIVE_MOTION',
            durationMs: timing.tumbleMs,
            onUpdate: t => {
              const decel = 1 - Math.pow(1 - t, 2.2);
              if (!tumbleStarted && t < 1) {
                tumbleStarted = true;
                this.safePlay(audio, 'dice-tumble');
              }
              emitFrame(
                'TUMBLING',
                0.20 + 0.64 * decel,
                1.40 - 0.08 * t,
                -22 - 4 * Math.sin(t * Math.PI),
                22 * Math.sin(t * Math.PI * 2.5) * (1 - t * 0.5)
              );
            }
          },
          {
            name: 'dice-deceleration',
            stage: 'DECELERATION',
            durationMs: timing.alignMs,
            onUpdate: t => {
              const e = easeOutCubic(t);
              emitFrame(
                'ALIGNING',
                0.84 + 0.16 * e,
                1.32 - 0.36 * e,
                -22 * (1 - e),
                6 * (1 - e)
              );
            }
          },
          {
            name: 'dice-landing-settle',
            stage: 'SETTLE',
            durationMs: timing.settleMs,
            onEnter: () => {
              if (!settleAudioPlayed) {
                settleAudioPlayed = true;
                this.safePlay(audio, 'dice-settle');
              }
            },
            onUpdate: t => {
              const spring = enableBounce ? dampedSpring(t, 6.5, 11) : t;
              const scale = enableBounce ? 0.96 + 0.04 * spring : 1;
              const lift = enableBounce ? 2.2 * (1 - t) * Math.cos(t * Math.PI) : 0;
              emitFrame('SETTLING', 1, scale, lift, 0);
            }
          }
        ],
        {
          tag: `dice-roll-${playerId}`,
          timeScale: this.timeScale,
          onComplete: () => {
            if (this.activeRunId !== runId) return;
            this.activeHandle = null;
            this.rollingLock = false;
            this.lastOutcome.set('COMPLETED');
            if (!settleAudioPlayed) {
              settleAudioPlayed = true;
              this.safePlay(audio, 'dice-settle');
            }
            this.commitSettledFace(playerId, storedResult, targetBaseRot);
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve(storedResult);
          },
          onCancel: () => {
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            this.lastOutcome.set('CANCELLED');
            resolve(storedResult);
          },
          onError: () => {
            this.activeHandle = null;
            this.rollingLock = false;
            this.lastOutcome.set('FAILED');
            this.commitSettledFace(playerId, storedResult, targetBaseRot);
            if (this.pendingResolve === resolve) this.pendingResolve = null;
            resolve(storedResult);
          }
        }
      );
    });
  }

  private commitSettledFace(playerId: number, finalResult: number, targetBaseRot: Dice3DRotation): void {
    this.faceByPlayer.update(prev => ({ ...prev, [playerId]: finalResult }));
    this.rotationByPlayer.update(prev => ({ ...prev, [playerId]: { ...targetBaseRot } }));
    this.publishFace(playerId, finalResult, 'IDLE', 1);
  }

  private publishFace(playerId: number, face: number, stage: DiceRollStage, scale: number, twist = 0): void {
    this.snapshot.set({
      playerId,
      stage,
      targetValue: face,
      visibleValue: face,
      rotation: { ...DICE_FACE_ROTATIONS[face], z: twist },
      scale,
      liftPx: 0,
      shadowScale: 1,
      shadowBlurPx: 4,
      shadowOpacity: 0.35
    });
  }

  private safePlay(audio: GameAudioService | undefined, sound: 'dice-activate' | 'dice-tumble' | 'dice-settle'): void {
    if (!audio) return;
    try {
      audio.play(sound);
    } catch {
      // Visual/audio side effects must never interrupt dice settlement
    }
  }
}
