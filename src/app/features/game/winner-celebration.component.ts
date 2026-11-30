import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Player } from '../../core/models/game.models';
import { AggregateMatchStats } from '../../core/models/session.models';
import { AccessibleDialogDirective } from '../../shared/directives/accessible-dialog.directive';

@Component({
  selector: 'app-winner-celebration',
  imports: [AccessibleDialogDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="winner-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-title"
      appAccessibleDialog
      (requestClose)="dismissOverlay.emit()">
      <div class="winner-card">
        <button
          type="button"
          class="winner-close"
          aria-label="Inspect final board"
          (click)="dismissOverlay.emit()">×</button>

        <div class="celebration-rays" aria-hidden="true">
          <img src="assets/effects/victory-trophy.svg" alt="" class="trophy-badge" />
        </div>

        <p class="eyebrow">VICTORY IN THE ARENA</p>
        <div class="winner-banner">
          <img
            class="winner-avatar"
            [src]="'assets/avatars/avatar-' + winnerColor() + '.svg'"
            alt=""
            aria-hidden="true" />
          <h2 id="winner-title">{{ winnerName() }} wins!</h2>
        </div>

        @if (stats(); as matchStats) {
          <div class="match-stats-grid" aria-label="Match statistics">
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalRolls }}</span>
              <span class="stat-lbl">Total Rolls</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalCaptures }}</span>
              <span class="stat-lbl">Captures</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalSixes }}</span>
              <span class="stat-lbl">Sixes Rolled</span>
            </div>
          </div>
        }

        <ol class="ranking-list" aria-label="Final standings">
          @for (entry of orderedStandings(); track entry.player.id; let idx = $index) {
            <li [style.animation-delay.ms]="idx * 60">
              <span class="rank-player">
                <span class="rank-medal">#{{ idx + 1 }}</span>
                <span class="rank-dot" [class]="'dot-' + entry.player.color"></span>
                <span class="rank-name">{{ entry.player.name }}</span>
              </span>
              <span class="rank-metrics">
                {{ entry.player.finished }}/4 Home · ⚔ {{ entry.player.captured }}
              </span>
            </li>
          }
        </ol>

        @if (careerStatus()) {
          <p role="status" class="career-status">{{ careerStatus() }}</p>
        }
        <div class="winner-actions">
          @if (careerRetry()) {
            <button type="button" class="secondary-button" (click)="retryCareer.emit()">Retry recording</button>
          }
          <button
            type="button"
            class="primary-button"
            data-dialog-autofocus
            [disabled]="careerPending()"
            (click)="playAgain.emit()">Play Again</button>
          <button
            type="button"
            class="secondary-button"
            [disabled]="careerPending()"
            (click)="newSetup.emit()">New Setup</button>
          <button
            type="button"
            class="tertiary-button"
            (click)="returnHome.emit()">Return Home</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }
    .winner-modal {
      position: fixed;
      inset: 0;
      z-index: 45;
      display: grid;
      place-items: center;
      padding: 12px;
      background: rgba(8, 16, 34, 0.84);
    }
    .winner-card {
      position: relative;
      width: min(100%, 430px);
      max-height: calc(100dvh - 24px);
      overflow-y: auto;
      padding: 22px 20px;
      border: 2px solid #F3C56C;
      border-radius: 24px;
      background: linear-gradient(180deg, #1A2943 0%, #0C1528 100%);
      color: #EDF2FA;
      text-align: center;
      box-shadow: 0 24px 70px rgba(2, 6, 23, 0.8);
      animation: card-enter 240ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .winner-close {
      position: absolute;
      top: 12px;
      right: 12px;
      width: 40px;
      height: 40px;
      border: 1px solid rgba(243, 197, 108, 0.45);
      border-radius: 50%;
      background: rgba(12, 21, 40, 0.7);
      color: #EDF2FA;
      font-size: 20px;
      cursor: pointer;
    }
    .trophy-badge {
      width: 78px;
      height: 78px;
      margin: 0 auto 6px;
      display: block;
      animation: trophy-float 1.8s ease-in-out infinite alternate;
    }
    .eyebrow {
      margin: 0 0 6px;
      color: #F3C56C;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.18em;
    }
    .winner-banner {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-bottom: 14px;
    }
    .winner-avatar {
      width: 36px;
      height: 36px;
      flex: none;
    }
    h2 {
      margin: 0;
      font-size: clamp(22px, 4vw, 28px);
      color: #FFFFFF;
    }
    .match-stats-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .stat-box {
      padding: 8px 6px;
      border-radius: 12px;
      background: rgba(12, 21, 40, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.24);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .stat-val {
      font-size: 16px;
      font-weight: 900;
      color: #FDE68A;
    }
    .stat-lbl {
      font-size: 10px;
      font-weight: 700;
      color: #CBD5E1;
    }
    .ranking-list {
      margin: 0 0 16px;
      padding: 0;
      list-style: none;
      text-align: left;
      background: rgba(12, 21, 40, 0.65);
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.25);
      overflow: hidden;
    }
    .ranking-list li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      font-size: 13px;
    }
    .ranking-list li:last-child {
      border-bottom: 0;
    }
    .rank-player {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-weight: 800;
      min-width: 0;
    }
    .rank-medal {
      color: #F3C56C;
      font-weight: 900;
      min-width: 22px;
    }
    .rank-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rank-metrics {
      flex: none;
      font-size: 11.5px;
      color: #CBD5E1;
      font-weight: 700;
    }
    .rank-dot {
      width: 11px;
      height: 11px;
      flex: none;
      border-radius: 50%;
      border: 1.5px solid #FFFFFF;
    }
    .dot-red    { background: #E15555; }
    .dot-green  { background: #38AE76; }
    .dot-yellow { background: #E2B949; }
    .dot-blue   { background: #408BE5; }

    .winner-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .primary-button,
    .secondary-button,
    .tertiary-button {
      min-height: 44px;
      padding: 8px 12px;
      border-radius: 12px;
      font-weight: 800;
      font-size: 13.5px;
      cursor: pointer;
    }
    .primary-button {
      border: 0;
      background: linear-gradient(135deg, #FDE047, #F59E0B);
      color: #0C1528;
    }
    .secondary-button {
      border: 1px solid rgba(203, 213, 225, 0.45);
      background: #223451;
      color: #EDF2FA;
    }
    .tertiary-button {
      grid-column: 1 / -1;
      border: 1px solid rgba(148, 163, 184, 0.32);
      background: transparent;
      color: #CBD5E1;
    }
    @keyframes card-enter {
      from { transform: scale(0.92); opacity: 0; }
      to   { transform: scale(1); opacity: 1; }
    }
    @keyframes trophy-float {
      from { transform: translateY(0); }
      to   { transform: translateY(-4px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .winner-card,
      .trophy-badge {
        animation: none;
      }
    }
  `]
})
export class WinnerCelebrationComponent {
  ranking = input.required<number[]>();
  players = input.required<Player[]>();
  stats = input<AggregateMatchStats | null>(null);
  playAgain = output<void>();
  newSetup = output<void>();
  returnHome = output<void>();
  dismissOverlay = output<void>();

  readonly careerStatus = input('');
  readonly careerPending = input(false);
  readonly careerRetry = input(false);
  readonly retryCareer = output<void>();
  readonly orderedStandings = computed(() => {
    const playersList = this.players();
    const rankedIds = this.ranking();
    const seen = new Set<number>();
    const ordered: { player: Player }[] = [];
    for (const id of rankedIds) {
      const p = playersList.find(pl => pl.id === id);
      if (p && !seen.has(p.id)) {
        seen.add(p.id);
        ordered.push({ player: p });
      }
    }
    for (const p of playersList) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        ordered.push({ player: p });
      }
    }
    return ordered;
  });

  winnerName(): string {
    return this.playerName(this.ranking()[0]);
  }

  winnerColor(): string {
    return this.playerColor(this.ranking()[0]);
  }

  playerName(id: number): string {
    return this.players().find(p => p.id === id)?.name ?? 'Player';
  }

  playerColor(id: number): string {
    return this.players().find(p => p.id === id)?.color ?? 'red';
  }
}
