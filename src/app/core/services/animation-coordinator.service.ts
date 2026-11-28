import { Injectable, inject, signal } from '@angular/core';
import { AnimationQualityService } from '../animation/animation-quality.service';
import { AnimationScheduler } from '../animation/animation-scheduler';
import { AnimationLifecyclePhase } from '../models/animation.models';
import { DiceAnimationService } from './dice-animation.service';
import { GameAudioService } from './game-audio.service';
import { TokenAnimationService } from './token-animation.service';
import { VisualEffectsService } from './visual-effects.service';

/**
 * Coordinates the strict gameplay animation lifecycle (`P01.4`, `P04.9`, `REC-020`):
 * IDLE -> ROLL_REQUESTED -> DICE_ROLLING -> DICE_SETTLED -> MOVES_AVAILABLE
 *      -> TOKEN_SELECTED -> TOKEN_MOVING -> MOVE_RESOLVED -> TURN_COMPLETED
 *
 * Bridges browser visibility lifecycle (`visibilitychange` / `pagehide` / `pageshow`),
 * adaptive frame-interval monitoring, audio suspension, and atomic cancellation.
 */
@Injectable({ providedIn: 'root' })
export class AnimationCoordinatorService {
  private readonly scheduler = inject(AnimationScheduler);
  private readonly quality = inject(AnimationQualityService);
  private readonly diceAnimation = inject(DiceAnimationService);
  private readonly tokenAnimation = inject(TokenAnimationService);
  private readonly visualEffects = inject(VisualEffectsService);
  private readonly audio = inject(GameAudioService);

  readonly phase = signal<AnimationLifecyclePhase>('IDLE');
  readonly selectedTokenIndex = signal<number | null>(null);
  private sessionEpoch = 0;

  constructor() {
    this.scheduler.setFrameIntervalObserver(deltaMs => {
      this.quality.recordFrameInterval(deltaMs);
    });
  }

  currentEpoch(): number {
    return this.sessionEpoch;
  }

  isEpochValid(epoch: number): boolean {
    return Number.isInteger(epoch) && epoch === this.sessionEpoch;
  }

  isBusy(): boolean {
    const current = this.phase();
    return (
      current === 'ROLL_REQUESTED' ||
      current === 'DICE_ROLLING' ||
      current === 'DICE_SETTLED' ||
      current === 'TOKEN_SELECTED' ||
      current === 'TOKEN_MOVING' ||
      current === 'MOVE_RESOLVED'
    );
  }

  canRequestRoll(): boolean {
    return this.phase() === 'IDLE' || this.phase() === 'TURN_COMPLETED';
  }

  canSelectToken(): boolean {
    return this.phase() === 'MOVES_AVAILABLE';
  }

  beginRollRequest(): number | null {
    if (!this.canRequestRoll()) return null;
    this.selectedTokenIndex.set(null);
    this.phase.set('ROLL_REQUESTED');
    return this.sessionEpoch;
  }

  markDiceRolling(epoch: number): boolean {
    if (epoch !== this.sessionEpoch) return false;
    this.phase.set('DICE_ROLLING');
    return true;
  }

  markDiceSettled(epoch: number): boolean {
    if (epoch !== this.sessionEpoch) return false;
    this.phase.set('DICE_SETTLED');
    return true;
  }

  markMovesAvailable(epoch: number): boolean {
    if (epoch !== this.sessionEpoch) return false;
    this.phase.set('MOVES_AVAILABLE');
    return true;
  }

  beginTokenSelection(tokenIndex: number): number | null {
    if (!this.canSelectToken()) return null;
    this.selectedTokenIndex.set(tokenIndex);
    this.phase.set('TOKEN_SELECTED');
    return this.sessionEpoch;
  }

  markTokenMoving(epoch: number): boolean {
    if (epoch !== this.sessionEpoch) return false;
    this.phase.set('TOKEN_MOVING');
    return true;
  }

  markMoveResolved(epoch: number): boolean {
    if (epoch !== this.sessionEpoch) return false;
    this.phase.set('MOVE_RESOLVED');
    return true;
  }

  completeTurn(epoch?: number): boolean {
    if (epoch !== undefined && epoch !== this.sessionEpoch) return false;
    this.selectedTokenIndex.set(null);
    this.phase.set('TURN_COMPLETED');
    this.phase.set('IDLE');
    return true;
  }

  restoreWaitingForTokenSelection(): void {
    this.selectedTokenIndex.set(null);
    this.phase.set('MOVES_AVAILABLE');
  }

  /**
   * Background-tab lifecycle policy (`P04.9` / `REC-020`):
   * - Clears decorative particle effects immediately.
   * - Fast-forwards active dice/token visual tracks so authoritative moves & pending rolls settle promptly
   *   instead of hanging for 7+ seconds under 1Hz background timer throttling.
   * - Suspends active Web Audio cleanly.
   */
  handleVisibilityHidden(): void {
    this.audio.suspendForBackground();
    this.diceAnimation.fastForwardActiveRoll();
    this.tokenAnimation.fastForwardActiveMotion();
    // Clear decorative VFX AFTER fast-forwarding tracks so zero residual pulses/trails spin in background
    this.visualEffects.clearAll();
  }

  /**
   * Foreground recovery hook (`P04.9`): refreshes OS reduced-motion preference and resumes audio safely.
   */
  handleVisibilityVisible(): void {
    this.quality.refreshOsReducedMotion();
    this.audio.resumeFromForeground();
  }

  cancelAll(): void {
    this.sessionEpoch++;
    this.selectedTokenIndex.set(null);
    this.diceAnimation.cancel();
    this.tokenAnimation.cancel();
    this.visualEffects.clearAll();
    this.audio.cancelActiveSounds();
    this.scheduler.cancelAll();
    this.phase.set('IDLE');
  }
}
