import { Injectable, signal } from '@angular/core';
import { PlayerColor } from '../models/game.models';

/**
 * Manages active turn indication, human vs. computer thinking delays,
 * and clean turn handoff only after all movement and capture animations settle (Sections 11 & 12).
 */
@Injectable({ providedIn: 'root' })
export class TurnManagerService {
  readonly activePlayerId = signal<number>(1);
  readonly activePlayerColor = signal<PlayerColor>('red');
  readonly turnTransitioning = signal<boolean>(false);

  /** Intentional pause (ms) before a computer bot rolls or chooses a token */
  botRollDelayMs = 480;
  botSelectDelayMs = 420;
  turnSwitchSettleMs = 90;

  private pendingBotTimer: ReturnType<typeof setTimeout> | null = null;

  syncActivePlayer(playerId: number, color: PlayerColor): void {
    this.activePlayerId.set(playerId);
    this.activePlayerColor.set(color);
  }

  scheduleBotAction(action: () => void, kind: 'roll' | 'select'): void {
    this.cancelBotSchedule();
    const delay = Math.max(0, kind === 'roll' ? this.botRollDelayMs : this.botSelectDelayMs);
    this.pendingBotTimer = setTimeout(() => {
      this.pendingBotTimer = null;
      action();
    }, delay);
  }

  cancelBotSchedule(): void {
    if (this.pendingBotTimer !== null) {
      clearTimeout(this.pendingBotTimer);
      this.pendingBotTimer = null;
    }
  }
}
