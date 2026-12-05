import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { CompletedMatch } from '../../core/career/career.models';
import { ACHIEVEMENTS } from '../../core/career/career.models';
import { Player } from '../../core/models/game.models';
import {
  PlayerRankDescriptor,
  colorSymbolFor,
  resolvePlayerRankDescriptor
} from '../../core/models/rank-emblem.models';
import { AggregateMatchStats, SeatMetrics } from '../../core/models/session.models';
import { AccessibleDialogDirective } from '../../shared/directives/accessible-dialog.directive';

export interface PodiumStandingEntry {
  readonly player: Player;
  readonly seatIndex: number;
  readonly descriptor: PlayerRankDescriptor;
  readonly rolls: number | null;
  readonly moves: number | null;
  readonly sixes: number | null;
  readonly xp: number;
  readonly unlockTitles: readonly string[];
}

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

        <p class="eyebrow">FINAL ARENA STANDINGS</p>
        <h2 id="winner-title">
          @if (allForfeited()) {
            Match ended by forfeit
          } @else if (wonByForfeit()) {
            {{ winnerName() }} wins by forfeit!
          } @else {
            {{ winnerName() }} wins!
          }
        </h2>
        @if (formattedDuration(); as dur) {
          <p class="duration-chip">⏱ Match Duration: <b>{{ dur }}</b> · {{ players().length }} Players</p>
        }

        <!-- Premium 3-Position Podium (cleanly adapted for 2-player Head-to-Head) -->
        <div
          class="podium-stage"
          [class.podium-2p]="orderedStandings().length === 2"
          role="group"
          aria-label="Winner podium">
          @if (secondPlace(); as second) {
            <div class="podium-column col-silver">
              <img [src]="second.descriptor.iconSrc" alt="" class="podium-medal" aria-hidden="true" />
              <img
                [src]="'assets/avatars/avatar-' + second.player.color + '.svg'"
                alt=""
                class="podium-avatar"
                aria-hidden="true" />
              <span class="podium-name">{{ second.player.name }}</span>
              <div class="pedestal ped-silver">
                <span class="ped-rank">2ND</span>
                <span class="ped-lbl">{{ second.descriptor.isForfeited ? 'FORFEITED' : second.descriptor.isDefeated ? 'FINAL' : 'SILVER' }}</span>
              </div>
            </div>
          }

          @if (firstPlace(); as first) {
            <div class="podium-column col-gold">
              <img src="assets/effects/victory-crown.svg" alt="" class="podium-crown" aria-hidden="true" />
              <img src="assets/effects/rank-gold-trophy.svg" alt="" class="podium-trophy" aria-hidden="true" />
              <img
                [src]="'assets/avatars/avatar-' + first.player.color + '.svg'"
                alt=""
                class="podium-avatar avatar-gold"
                aria-hidden="true" />
              <span class="podium-name name-gold">{{ first.player.name }}</span>
              <div class="pedestal ped-gold">
                <span class="ped-rank">1ST</span>
                <span class="ped-lbl">{{ first.descriptor.isForfeited ? 'FORFEITED' : first.descriptor.isForfeitWin ? 'FORFEIT WIN' : 'GOLD' }}</span>
              </div>
            </div>
          }

          @if (thirdPlace(); as third) {
            <div class="podium-column col-bronze">
              <img [src]="third.descriptor.iconSrc" alt="" class="podium-medal" aria-hidden="true" />
              <img
                [src]="'assets/avatars/avatar-' + third.player.color + '.svg'"
                alt=""
                class="podium-avatar"
                aria-hidden="true" />
              <span class="podium-name">{{ third.player.name }}</span>
              <div class="pedestal ped-bronze">
                <span class="ped-rank">3RD</span>
                <span class="ped-lbl">{{ third.descriptor.isForfeited ? 'FORFEITED' : third.descriptor.isDefeated ? 'FINAL' : 'BRONZE' }}</span>
              </div>
            </div>
          }
        </div>

        @if (stats(); as matchStats) {
          <div class="match-stats-grid" aria-label="Match statistics">
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalRolls }}</span>
              <span class="stat-lbl">Total Rolls</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalMoves }}</span>
              <span class="stat-lbl">Total Moves</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalCaptures }}</span>
              <span class="stat-lbl">Captures</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">{{ matchStats.totalSixes }}</span>
              <span class="stat-lbl">Sixes</span>
            </div>
          </div>
        }

        <ol class="ranking-list" aria-label="Final standings">
          @for (entry of orderedStandings(); track entry.player.id) {
            <li [class.row-defeated]="entry.descriptor.isDefeated">
              <div class="rank-main">
                <span class="rank-player">
                  <img [src]="entry.descriptor.iconSrc" alt="" class="row-rank-icon" aria-hidden="true" />
                  <span class="rank-medal">#{{ entry.descriptor.rank }}</span>
                  <img
                    [src]="'assets/avatars/avatar-' + entry.player.color + '.svg'"
                    alt=""
                    class="row-avatar"
                    aria-hidden="true" />
                  <span class="rank-dot" [class]="'dot-' + entry.player.color"></span>
                  <span class="rank-sym" aria-hidden="true">{{ symbolFor(entry.player.color) }}</span>
                  <span class="rank-name">{{ entry.player.name }}</span>
                </span>
                <span class="rank-status-tag" [class.tag-defeated]="entry.descriptor.isDefeated">
                  {{ entry.descriptor.isForfeited ? 'FORFEITED' : entry.descriptor.isDefeated ? 'DEFEATED' : entry.descriptor.yardLabel }}
                </span>
              </div>

              <div class="rank-sub-row">
                <span class="rank-metrics">
                  {{ entry.player.finished }}/4 Home · ⚔ {{ entry.player.captured }}
                  @if (entry.moves !== null) {
                    · {{ entry.moves }} Moves
                  }
                  @if (entry.rolls !== null) {
                    · {{ entry.rolls }} Rolls
                  }
                </span>
                @if (entry.xp > 0) {
                  <span class="xp-pill">+{{ entry.xp }} XP</span>
                }
              </div>

              @if (entry.unlockTitles.length > 0) {
                <div class="unlock-row">
                  🏅 Unlocked: {{ entry.unlockTitles.join(', ') }}
                </div>
              }

              @if (showDetails() && entry.sixes !== null) {
                <div class="detail-row">
                  Color: {{ entry.player.color }} · Controller: {{ entry.player.type }} · Sixes rolled: {{ entry.sixes }}
                </div>
              }
            </li>
          }
        </ol>

        @if (careerStatus()) {
          <p role="status" class="career-status">{{ careerStatus() }}</p>
        }

        <div class="winner-actions">
          @if (careerRetry()) {
            <button type="button" class="secondary-button span-full" (click)="retryCareer.emit()">
              Retry Recording
            </button>
          }
          <button
            type="button"
            class="primary-button"
            data-dialog-autofocus
            [disabled]="careerPending()"
            (click)="playAgain.emit()">PLAY AGAIN</button>
          <button
            type="button"
            class="secondary-button"
            [disabled]="careerPending()"
            (click)="newSetup.emit()">NEW GAME</button>
          <button
            type="button"
            class="details-button"
            [attr.aria-expanded]="showDetails()"
            (click)="toggleDetails()">
            {{ showDetails() ? 'HIDE DETAILS' : 'MATCH DETAILS' }}
          </button>
          <button
            type="button"
            class="tertiary-button"
            (click)="returnHome.emit()">RETURN HOME</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .winner-modal {
      position: fixed;
      inset: 0;
      z-index: 45;
      display: grid;
      place-items: center;
      padding: 10px;
      background: rgba(8, 16, 34, 0.86);
    }
    .winner-card {
      position: relative;
      width: min(100%, 490px);
      max-height: calc(100dvh - 20px);
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-gutter: stable;
      overscroll-behavior: contain;
      padding: 18px 16px;
      border: 2px solid #F3C56C;
      border-radius: 22px;
      background: linear-gradient(180deg, #1A2943 0%, #0C1528 100%);
      color: #EDF2FA;
      text-align: center;
      box-shadow: 0 24px 70px rgba(2, 6, 23, 0.84);
      animation: card-enter 240ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .winner-close {
      position: absolute;
      top: 10px;
      right: 10px;
      width: 40px;
      height: 40px;
      border: 1px solid rgba(243, 197, 108, 0.45);
      border-radius: 50%;
      background: rgba(12, 21, 40, 0.75);
      color: #EDF2FA;
      font-size: 20px;
      cursor: pointer;
    }
    .eyebrow {
      margin: 0 0 4px;
      color: #F3C56C;
      font-size: 10.5px;
      font-weight: 900;
      letter-spacing: 0.18em;
    }
    h2 {
      margin: 0 0 4px;
      font-size: clamp(20px, 4vw, 26px);
      color: #FFFFFF;
    }
    .duration-chip {
      margin: 0 0 10px;
      font-size: 11.5px;
      color: #CBD5E1;
    }
    .podium-stage {
      display: grid;
      grid-template-columns: 1fr 1.15fr 1fr;
      align-items: end;
      gap: 8px;
      margin: 6px 0 12px;
      padding: 8px 6px 0;
      border-radius: 16px;
      background: rgba(12, 21, 40, 0.55);
      border: 1px solid rgba(243, 197, 108, 0.24);
    }
    .podium-stage.podium-2p {
      grid-template-columns: 1fr 1.15fr;
      max-width: 320px;
      margin-inline: auto;
    }
    .podium-column {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      min-width: 0;
    }
    .podium-crown { width: 28px; height: 18px; margin-bottom: -4px; }
    .podium-trophy { width: 38px; height: 38px; }
    .podium-medal { width: 30px; height: 30px; }
    .podium-avatar { width: 32px; height: 32px; }
    .avatar-gold { width: 38px; height: 38px; }
    .podium-name {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 11px;
      font-weight: 800;
      color: #E2E8F0;
    }
    .name-gold { font-size: 12px; color: #FEF08A; font-weight: 900; }
    .pedestal {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      border-radius: 10px 10px 0 0;
      padding: 6px 4px;
      color: #0F172A;
      font-weight: 900;
    }
    .ped-gold {
      min-height: 54px;
      background: linear-gradient(180deg, #FDE047 0%, #D97706 100%);
    }
    .ped-silver {
      min-height: 40px;
      background: linear-gradient(180deg, #F1F5F9 0%, #94A3B8 100%);
    }
    .ped-bronze {
      min-height: 32px;
      background: linear-gradient(180deg, #FDBA74 0%, #C2410C 100%);
      color: #FFF7ED;
    }
    .ped-rank { font-size: 12px; line-height: 1.05; }
    .ped-lbl { font-size: 8.5px; letter-spacing: 0.08em; opacity: 0.9; }

    .match-stats-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 12px;
    }
    .stat-box {
      padding: 6px 4px;
      border-radius: 10px;
      background: rgba(12, 21, 40, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.24);
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .stat-val { font-size: 14.5px; font-weight: 900; color: #FDE68A; }
    .stat-lbl { font-size: 9.5px; font-weight: 700; color: #CBD5E1; }

    .ranking-list {
      margin: 0 0 12px;
      padding: 0;
      list-style: none;
      text-align: left;
      background: rgba(12, 21, 40, 0.68);
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.25);
      overflow: hidden;
    }
    .ranking-list li {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 8px 10px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      font-size: 12.5px;
    }
    .ranking-list li:last-child { border-bottom: 0; }
    .ranking-list li.row-defeated { opacity: 0.88; background: rgba(15, 23, 42, 0.55); }
    .rank-main, .rank-sub-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .rank-player {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 800;
      min-width: 0;
    }
    .row-rank-icon { width: 18px; height: 18px; flex: none; }
    .row-avatar { width: 20px; height: 20px; flex: none; }
    .rank-medal { color: #F3C56C; font-weight: 900; min-width: 20px; }
    .rank-sym { font-size: 10px; color: #FDE68A; }
    .rank-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rank-status-tag {
      flex: none;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(243, 197, 108, 0.18);
      color: #FDE68A;
      font-size: 9.5px;
      font-weight: 900;
      letter-spacing: 0.04em;
    }
    .rank-status-tag.tag-defeated {
      background: rgba(148, 163, 184, 0.2);
      color: #CBD5E1;
    }
    .rank-metrics { font-size: 11px; color: #CBD5E1; font-weight: 700; }
    .xp-pill {
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(34, 197, 94, 0.22);
      border: 1px solid rgba(74, 222, 128, 0.5);
      color: #86EFAC;
      font-size: 10px;
      font-weight: 900;
    }
    .unlock-row { font-size: 10.5px; color: #FEF08A; font-weight: 800; }
    .detail-row { font-size: 10.5px; color: #94A3B8; }
    .career-status { margin: 0 0 10px; font-size: 11.5px; color: #FDE68A; font-weight: 700; }

    .rank-dot {
      width: 10px;
      height: 10px;
      flex: none;
      border-radius: 50%;
      border: 1.5px solid #FFFFFF;
    }
    .dot-red    { background: #E15555; }
    .dot-green  { background: #38AE76; }
    .dot-yellow { background: #E2B949; }
    .dot-blue   { background: #408BE5; }
    .dot-purple { background: #9333EA; }
    .dot-orange { background: #EA580C; }
    .dot-pink   { background: #DB2777; }
    .dot-teal   { background: #0D9488; }

    .winner-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .span-full { grid-column: 1 / -1; }
    .primary-button,
    .secondary-button,
    .details-button,
    .tertiary-button {
      min-height: 44px;
      padding: 8px 10px;
      border-radius: 12px;
      font-weight: 800;
      font-size: 12.5px;
      letter-spacing: 0.03em;
      cursor: pointer;
    }
    .primary-button {
      border: 0;
      background: linear-gradient(135deg, #FDE047, #F59E0B);
      color: #0C1528;
    }
    .secondary-button,
    .details-button {
      border: 1px solid rgba(203, 213, 225, 0.45);
      background: #223451;
      color: #EDF2FA;
    }
    .tertiary-button {
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: rgba(15, 23, 42, 0.65);
      color: #CBD5E1;
    }
    @keyframes card-enter {
      from { transform: scale(0.94); opacity: 0; }
      to   { transform: scale(1); opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .winner-card { animation: none; }
    }
  `]
})
export class WinnerCelebrationComponent {
  ranking = input.required<number[]>();
  players = input.required<Player[]>();
  stats = input<AggregateMatchStats | null>(null);
  accounting = input<readonly SeatMetrics[] | null>(null);
  careerRecord = input<CompletedMatch | null>(null);
  durationMs = input<number | null>(null);

  playAgain = output<void>();
  newSetup = output<void>();
  returnHome = output<void>();
  dismissOverlay = output<void>();

  readonly careerStatus = input('');
  readonly careerPending = input(false);
  readonly careerRetry = input(false);
  readonly retryCareer = output<void>();

  readonly showDetails = signal(false);

  readonly orderedStandings = computed<readonly PodiumStandingEntry[]>(() => {
    const playersList = this.players();
    const rankedIds = this.ranking();
    const acc = this.accounting();
    const record = this.careerRecord();
    const seen = new Set<number>();
    const orderedPlayers: { player: Player; seatIndex: number }[] = [];

    for (const id of rankedIds) {
      const seatIndex = playersList.findIndex(pl => pl.id === id);
      if (seatIndex >= 0 && !seen.has(id)) {
        seen.add(id);
        orderedPlayers.push({ player: playersList[seatIndex], seatIndex });
      }
    }
    playersList.forEach((p, seatIndex) => {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        orderedPlayers.push({ player: p, seatIndex });
      }
    });

    const effectiveRanking = orderedPlayers.map(item => item.player.id);
    return orderedPlayers.map(({ player, seatIndex }) => {
      const descriptor =
        resolvePlayerRankDescriptor(player, effectiveRanking, true, playersList.length) ?? {
          rank: effectiveRanking.indexOf(player.id) + 1,
          ordinal: `#${effectiveRanking.indexOf(player.id) + 1}`,
          status: 'FINISHER',
          isDefeated: false,
          iconSrc: 'assets/effects/rank-finisher.svg',
          crownSrc: null,
          yardLabel: 'FINISHED',
          yardSubLabel: `${player.finished} / 4 HOME`,
          panelBadge: 'FINISHED',
          announcementHeading: 'FINISHED',
          announcementSub: player.name,
          ariaDescription: player.name
        };
      const seatAcc = acc?.[seatIndex];
      const careerSeat = record?.seats.find(
        s => s.color === player.color && s.rank === descriptor.rank
      );
      const unlockTitles =
        careerSeat?.unlocks.map(id => ACHIEVEMENTS[id] ?? id) ?? [];
      return {
        player,
        seatIndex,
        descriptor,
        rolls: seatAcc ? seatAcc.rolls : null,
        moves: seatAcc ? seatAcc.manual + seatAcc.automatic + seatAcc.computer : null,
        sixes: seatAcc ? seatAcc.sixes : null,
        xp: careerSeat?.xp ?? 0,
        unlockTitles
      };
    });
  });

  readonly firstPlace = computed(() => this.orderedStandings()[0] ?? null);
  readonly wonByForfeit = computed(() => Boolean(this.firstPlace()?.descriptor.isForfeitWin));
  readonly allForfeited = computed(
    () => this.players().length > 0 && this.players().every(p => p.status === 'forfeited')
  );
  readonly secondPlace = computed(() => this.orderedStandings()[1] ?? null);
  readonly thirdPlace = computed(() =>
    this.orderedStandings().length >= 3 ? this.orderedStandings()[2] ?? null : null
  );

  readonly formattedDuration = computed<string | null>(() => {
    const ms = this.durationMs();
    if (ms === null || !Number.isFinite(ms) || ms <= 0) return null;
    const totalSec = Math.max(1, Math.round(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  });

  toggleDetails(): void {
    this.showDetails.update(v => !v);
  }

  symbolFor(color: string): string {
    return colorSymbolFor(color);
  }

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
