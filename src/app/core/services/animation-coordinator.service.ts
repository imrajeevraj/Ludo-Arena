import { Injectable, inject, signal } from '@angular/core';
import { AnimationLifecyclePhase } from '../models/animation.models';
import { DiceAnimationService } from './dice-animation.service';
import { TokenAnimationService } from './token-animation.service';
import { VisualEffectsService } from './visual-effects.service';

/**
 * Coordinates the strict gameplay animation lifecycle (Section 17 & 18):
 * IDLE -> ROLL_REQUESTED -> DICE_ROLLING -> DICE_SETTLED -> MOVES_AVAILABLE
 *      -> TOKEN_SELECTED -> TOKEN_MOVING -> MOVE_RESOLVED -> TURN_COMPLETED
 *
 * Prevents duplicate dice rolls, simultaneous conflicting token moves,
 * or corrupted state during rapid taps, window backgrounding, or resets.
 */
@Injectable({ providedIn: 'root' })
export class AnimationCoordinatorService {
  private readonly diceAnimation = inject(DiceAnimationService);
  private readonly tokenAnimation = inject(TokenAnimationService);
  private readonly visualEffects = inject(VisualEffectsService);

  readonly phase = signal<AnimationLifecyclePhase>('IDLE');
  readonly selectedTokenIndex = signal<number | null>(null);
  private sessionEpoch = 0;

  currentEpoch(): number {
    return this.sessionEpoch;
  }

  /**
   * Side-effect-free epoch check confirming an async continuation still belongs to the active session (P01.4).
   */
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

  cancelAll(): void {
    this.sessionEpoch++;
    this.selectedTokenIndex.set(null);
    this.diceAnimation.cancel();
    this.tokenAnimation.cancel();
    this.visualEffects.clearAll();
    this.phase.set('IDLE');
  }
}
