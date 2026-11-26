import { Injectable, signal } from '@angular/core';
import { Dice3DRotation, DiceAnimationSnapshot, DiceRollStage } from '../models/animation.models';
import { GameAudioService } from './game-audio.service';

/**
 * Target 3D Euler rotations (in degrees) that bring each die face (1..6) directly to the front viewer.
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

export const DEFAULT_DICE_TIMING: DiceTimingProfile = {
  pressMs: 50,
  liftMs: 90,
  tumbleMs: 290,
  alignMs: 120,
  settleMs: 75
};

@Injectable({ providedIn: 'root' })
export class DiceAnimationService {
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

  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingResolve: ((value: number) => void) | null = null;
  private activeRunId = 0;
  private rollingLock = false;

  /** Configurable timing multiplier (e.g. 1 for normal gameplay, smaller for fast tests) */
  timeScale = 1;

  isAnimating(): boolean {
    return this.rollingLock;
  }

  getFaceForPlayer(playerId: number): number {
    return this.faceByPlayer()[playerId] ?? 1;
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
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    this.pendingResolve = null;
    const clamped = Math.min(6, Math.max(1, Math.round(finalResult)));
    const targetRot = DICE_FACE_ROTATIONS[clamped] ?? DICE_FACE_ROTATIONS[1];
    this.commitSettledFace(playerId, clamped, targetRot);
  }

  reset(): void {
    this.cancel();
    this.faceByPlayer.set({});
    this.rotationByPlayer.set({});
  }

  cancel(): void {
    this.activeRunId++;
    this.rollingLock = false;
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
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
   * Never alters `finalResult`. Resolves once the die has settled back into its tray.
   */
  animateRoll(
    playerId: number,
    finalResult: number,
    audio?: GameAudioService,
    reducedMotion = false,
    timing: DiceTimingProfile = DEFAULT_DICE_TIMING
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
    const startRot = DICE_FACE_ROTATIONS[startFace] ?? DICE_FACE_ROTATIONS[1];
    const targetBaseRot = DICE_FACE_ROTATIONS[storedResult];

    try {
      audio?.play('dice-activate');
    } catch {
      // Visual/audio side effects must never break dice settlement
    }

    if (reducedMotion || this.timeScale <= 0) {
      this.commitSettledFace(playerId, storedResult, targetBaseRot);
      this.rollingLock = false;
      return Promise.resolve(storedResult);
    }

    const totalMs = Math.max(
      16,
      (timing.pressMs + timing.liftMs + timing.tumbleMs + timing.alignMs + timing.settleMs) * this.timeScale
    );
    const tPressEnd = (timing.pressMs * this.timeScale) / totalMs;
    const tLiftEnd = ((timing.pressMs + timing.liftMs) * this.timeScale) / totalMs;
    const tTumbleEnd = ((timing.pressMs + timing.liftMs + timing.tumbleMs) * this.timeScale) / totalMs;
    const tAlignEnd = ((timing.pressMs + timing.liftMs + timing.tumbleMs + timing.alignMs) * this.timeScale) / totalMs;

    // Multi-axis 3D spin ends cleanly on a multiple of 360deg + targetBaseRot
    const spinX = 720 + targetBaseRot.x;
    const spinY = 1080 + targetBaseRot.y;
    const spinZ = 360 + targetBaseRot.z;

    // Plausible intermediate cycling faces shown during tumble
    const cycleFaces = [1, 2, 3, 4, 5, 6].filter(f => f !== storedResult);
    let lastTumbleTick = 0;

    return new Promise<number>(resolve => {
      this.pendingResolve = resolve;
      const startTime = this.now();
      const frameIntervalMs = Math.max(4, Math.min(16, totalMs / 24));

      const stepFrame = () => {
        if (this.activeRunId !== runId) {
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve(storedResult);
          return;
        }
        const elapsed = this.now() - startTime;
        const p = Math.min(1, elapsed / totalMs);

        let stage: DiceRollStage = 'PRESSING';
        let scale = 1;
        let liftPx = 0;
        let rotProgress = 0;
        let tiltZ = 0;
        let visibleValue = startFace;

        if (p < tPressEnd) {
          stage = 'PRESSING';
          const localT = p / Math.max(0.001, tPressEnd);
          scale = 1 - 0.08 * localT;
          liftPx = 2 * localT;
          rotProgress = 0.02 * localT;
        } else if (p < tLiftEnd) {
          stage = 'LIFTING';
          const localT = (p - tPressEnd) / Math.max(0.001, tLiftEnd - tPressEnd);
          const easeOut = 1 - Math.pow(1 - localT, 2);
          scale = 0.92 + 0.50 * easeOut; // lifts up to 1.42x
          liftPx = -20 * easeOut;
          rotProgress = 0.02 + 0.18 * easeOut;
          tiltZ = 18 * Math.sin(localT * Math.PI);
          visibleValue = cycleFaces[0];
        } else if (p < tTumbleEnd) {
          stage = 'TUMBLING';
          const localT = (p - tLiftEnd) / Math.max(0.001, tTumbleEnd - tLiftEnd);
          // Decelerating non-linear tumble curve
          const decel = 1 - Math.pow(1 - localT, 2.2);
          scale = 1.42 - 0.08 * localT;
          liftPx = -20 - 4 * Math.sin(localT * Math.PI);
          rotProgress = 0.20 + 0.65 * decel;
          tiltZ = 22 * Math.sin(localT * Math.PI * 2.5) * (1 - localT * 0.5);
          const idx = Math.floor(localT * cycleFaces.length * 1.6) % cycleFaces.length;
          visibleValue = cycleFaces[idx];

          const tickBucket = Math.floor(localT * 3);
          if (tickBucket > lastTumbleTick) {
            lastTumbleTick = tickBucket;
            try {
              audio?.play('dice-tumble');
            } catch {
              // Ignore audio side-effect failures during tumble
            }
          }
        } else if (p < tAlignEnd) {
          stage = 'ALIGNING';
          const localT = (p - tTumbleEnd) / Math.max(0.001, tAlignEnd - tTumbleEnd);
          const easeOut = 1 - Math.pow(1 - localT, 3);
          scale = 1.34 - 0.38 * easeOut; // descends toward 0.96
          liftPx = -20 * (1 - easeOut);
          rotProgress = 0.85 + 0.15 * easeOut;
          tiltZ = 6 * (1 - easeOut);
          visibleValue = storedResult;
        } else {
          stage = 'SETTLING';
          const localT = (p - tAlignEnd) / Math.max(0.001, 1 - tAlignEnd);
          // Micro landing bounce: 0.95 -> 1.04 -> 1.00
          const bounce = Math.sin(localT * Math.PI) * 0.05;
          scale = 0.96 + 0.04 * localT + bounce;
          liftPx = 2 * (1 - localT) * Math.cos(localT * Math.PI);
          rotProgress = 1;
          tiltZ = 0;
          visibleValue = storedResult;
        }

        const currentRotation: Dice3DRotation = {
          x: startRot.x * (1 - rotProgress) + spinX * rotProgress,
          y: startRot.y * (1 - rotProgress) + spinY * rotProgress,
          z: startRot.z * (1 - rotProgress) + spinZ * rotProgress + tiltZ
        };

        const elevationRatio = Math.max(0, -liftPx / 24);
        this.snapshot.set({
          playerId,
          stage,
          targetValue: storedResult,
          visibleValue,
          rotation: currentRotation,
          scale,
          liftPx,
          shadowScale: 1 + 0.38 * elevationRatio,
          shadowBlurPx: 4 + 10 * elevationRatio,
          shadowOpacity: 0.38 - 0.16 * elevationRatio
        });

        if (p < 1) {
          this.activeTimer = setTimeout(stepFrame, frameIntervalMs);
        } else {
          this.activeTimer = null;
          this.rollingLock = false;
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          try {
            audio?.play('dice-settle');
          } catch {
            // Ignore audio side-effect failures during settle
          }
          this.commitSettledFace(playerId, storedResult, targetBaseRot);
          resolve(storedResult);
        }
      };

      stepFrame();
    });
  }

  private commitSettledFace(playerId: number, finalResult: number, targetBaseRot: Dice3DRotation): void {
    this.faceByPlayer.update(prev => ({ ...prev, [playerId]: finalResult }));
    this.rotationByPlayer.update(prev => ({ ...prev, [playerId]: { ...targetBaseRot } }));
    this.snapshot.set({
      playerId,
      stage: 'IDLE',
      targetValue: finalResult,
      visibleValue: finalResult,
      rotation: { ...targetBaseRot },
      scale: 1,
      liftPx: 0,
      shadowScale: 1,
      shadowBlurPx: 4,
      shadowOpacity: 0.35
    });
  }

  private now(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
}
