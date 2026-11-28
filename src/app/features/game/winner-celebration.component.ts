import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Player } from '../../core/models/game.models';

@Component({
  selector: 'app-winner-celebration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="winner-modal" role="dialog" aria-modal="true" aria-labelledby="winner-title">
      <div class="winner-card">
        <div class="celebration-rays" aria-hidden="true">
          <svg viewBox="0 0 120 120" class="trophy-badge">
            <circle cx="60" cy="60" r="52" fill="rgba(250, 204, 21, 0.16)" stroke="#facc15" stroke-width="2" stroke-dasharray="6 4"/>
            <text x="60" y="76" text-anchor="middle" font-size="54">🏆</text>
          </svg>
        </div>
        <p class="eyebrow">MATCH COMPLETE</p>
        <h2 id="winner-title">{{ winnerName() }} wins!</h2>
        <ol class="ranking-list">
          @for (playerId of ranking(); track playerId; let idx = $index) {
            <li [style.animation-delay.ms]="idx * 70">
              <span class="rank-player">
                <span class="rank-dot" [class]="'dot-' + playerColor(playerId)"></span>
                {{ playerName(playerId) }}
              </span>
              <b>#{{ idx + 1 }}</b>
            </li>
          }
        </ol>
        <div class="winner-actions">
          <button type="button" class="primary-button" (click)="playAgain.emit()">Play Again</button>
          <button type="button" class="secondary-button" (click)="newSetup.emit()">New Setup</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .winner-modal {
      position: fixed;
      inset: 0;
      z-index: 30;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgba(8, 20, 44, 0.76);
      backdrop-filter: blur(4px);
    }
    .winner-card {
      position: relative;
      width: min(100%, 400px);
      padding: 26px 24px;
      border: 2px solid #f1df49;
      border-radius: 24px;
      background: linear-gradient(180deg, #133c76 0%, #0b264f 100%);
      color: #f8fbff;
      text-align: center;
      box-shadow: 0 24px 70px rgba(2, 6, 23, 0.75);
      animation: card-enter 280ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .trophy-badge {
      width: 92px;
      height: 92px;
      margin: 0 auto 8px;
      display: block;
      animation: trophy-float 1.8s ease-in-out infinite alternate;
    }
    .eyebrow {
      margin: 0 0 6px;
      color: #fde047;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.2em;
    }
    h2 {
      margin: 0 0 18px;
      font-size: 28px;
      color: #ffffff;
    }
    .ranking-list {
      margin: 0 0 20px;
      padding: 0;
      list-style: none;
      text-align: left;
      background: rgba(7, 23, 52, 0.55);
      border-radius: 14px;
      border: 1px solid rgba(147, 197, 253, 0.25);
      overflow: hidden;
    }
    .ranking-list li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-bottom: 1px solid rgba(147, 197, 253, 0.16);
      font-size: 14px;
      animation: rank-reveal 240ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
    }
    .ranking-list li:last-child {
      border-bottom: 0;
    }
    .rank-player {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
    }
    .rank-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 1.5px solid #ffffff;
    }
    .dot-red    { background: #ef0808; }
    .dot-green  { background: #0f8c08; }
    .dot-yellow { background: #ffdf00; }
    .dot-blue   { background: #1598eb; }

    .winner-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .primary-button,
    .secondary-button {
      min-height: 46px;
      padding: 8px 14px;
      border-radius: 13px;
      font-weight: 800;
      font-size: 14px;
      cursor: pointer;
    }
    .primary-button {
      border: 0;
      background: linear-gradient(135deg, #facc15, #f59e0b);
      color: #172033;
      box-shadow: 0 6px 16px rgba(245, 158, 11, 0.35);
    }
    .secondary-button {
      border: 1px solid rgba(191, 219, 254, 0.45);
      background: rgba(15, 48, 97, 0.85);
      color: #f8fbff;
    }
    @keyframes card-enter {
      from { transform: scale(0.86); opacity: 0; }
      to   { transform: scale(1); opacity: 1; }
    }
    @keyframes trophy-float {
      from { transform: translateY(0) scale(1); }
      to   { transform: translateY(-4px) scale(1.04); }
    }
    @keyframes rank-reveal {
      from { transform: translateY(6px); opacity: 0; }
      to   { transform: translateY(0); opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .winner-card,
      .trophy-badge,
      .ranking-list li {
        animation: none;
      }
    }
  `]
})
export class WinnerCelebrationComponent {
  ranking = input.required<number[]>();
  players = input.required<Player[]>();
  playAgain = output<void>();
  newSetup = output<void>();

  winnerName(): string {
    return this.playerName(this.ranking()[0]);
  }

  playerName(id: number): string {
    return this.players().find(p => p.id === id)?.name ?? 'Player';
  }

  playerColor(id: number): string {
    return this.players().find(p => p.id === id)?.color ?? 'red';
  }
}
