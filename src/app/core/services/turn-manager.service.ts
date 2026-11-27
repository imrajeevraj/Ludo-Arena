import { Injectable, signal } from '@angular/core';
import { PlayerColor } from '../models/game.models';

export interface BotScheduleContext {
  sessionEpoch: number;
  turnId: number;
  expectedPlayerId: number;
  expectedPhase: 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN';
  sessionId?: string | null;
  expectedRevision?: number;
}

/**
 * Manages active turn indication, human vs. computer thinking delays,
 * session/turn context validation (P01.3 / REC-022), and clean turn handoff.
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
  private scheduleToken = 0;

  syncActivePlayer(playerId: number, color: PlayerColor): void {
    this.activePlayerId.set(playerId);
    this.activePlayerColor.set(color);
  }

  hasPendingBotSchedule(): boolean {
    return this.pendingBotTimer !== null;
  }

  scheduleBotAction(
    action: () => void,
    kind: 'roll' | 'select',
    context?: BotScheduleContext,
    validateContext?: (ctx: BotScheduleContext) => boolean
  ): void {
    this.cancelBotSchedule();
    const token = ++this.scheduleToken;
    const delay = Math.max(0, kind === 'roll' ? this.botRollDelayMs : this.botSelectDelayMs);
    this.pendingBotTimer = setTimeout(() => {
      this.pendingBotTimer = null;
      if (token !== this.scheduleToken) return;
      if (context && validateContext && !validateContext(context)) {
        return;
      }
      action();
    }, delay);
  }

  cancelBotSchedule(): void {
    this.scheduleToken++;
    if (this.pendingBotTimer !== null) {
      clearTimeout(this.pendingBotTimer);
      this.pendingBotTimer = null;
    }
  }
}
