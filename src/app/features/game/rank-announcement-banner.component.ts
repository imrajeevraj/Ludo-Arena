import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { PlayerColor } from '../../core/models/game.models';
import type { PlayerRankDescriptor } from '../../core/models/rank-emblem.models';

export interface ActiveRankCelebration {
  readonly id: number;
  readonly playerId: number;
  readonly playerName: string;
  readonly color: PlayerColor;
  readonly descriptor: PlayerRankDescriptor;
}

@Component({
  selector: 'app-rank-announcement-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (celebration(); as active) {
      <aside
        class="rank-banner-stage"
        [class]="'tier-' + active.descriptor.status.toLowerCase() + ' accent-' + active.color"
        role="status"
        aria-live="polite"
        [attr.aria-label]="active.descriptor.ariaDescription">
        @if (active.descriptor.status === 'GOLD') {
          <div class="confetti-burst" aria-hidden="true">
            @for (idx of confettiPieces; track idx) {
              <span class="confetti-piece" [class]="'piece-' + idx"></span>
            }
          </div>
        }

        <div class="banner-card">
          <div class="emblem-cluster" aria-hidden="true">
            @if (active.descriptor.crownSrc; as crown) {
              <img [src]="crown" alt="" class="banner-crown" />
            }
            <img [src]="active.descriptor.iconSrc" alt="" class="banner-emblem" />
          </div>

          <div class="banner-copy">
            <span class="banner-heading">{{ active.descriptor.announcementHeading }}</span>
            <strong class="banner-sub">{{ active.descriptor.announcementSub }}</strong>
          </div>

          <button
            type="button"
            class="banner-dismiss"
            aria-label="Dismiss rank announcement"
            (click)="dismiss.emit()">×</button>
        </div>
      </aside>
    }
  `,
  styles: [`
    :host {
      display: contents;
    }
    .rank-banner-stage {
      position: fixed;
      top: calc(52px + var(--safe-top, 0px));
      left: 50%;
      transform: translateX(-50%);
      z-index: 38;
      width: min(calc(100vw - 24px), 400px);
      pointer-events: none;
    }
    .banner-card {
      pointer-events: auto;
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 36px 10px 14px;
      border-radius: 18px;
      border: 2px solid #F3C56C;
      background: linear-gradient(135deg, rgba(26, 41, 67, 0.96) 0%, rgba(12, 21, 40, 0.97) 100%);
      color: #F8FAFC;
      box-shadow: 0 14px 36px rgba(2, 6, 23, 0.72), 0 0 22px rgba(250, 204, 21, 0.32);
      animation: banner-pop 280ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tier-silver .banner-card {
      border-color: #E2E8F0;
      box-shadow: 0 14px 34px rgba(2, 6, 23, 0.72), 0 0 20px rgba(226, 232, 240, 0.35);
    }
    .tier-bronze .banner-card {
      border-color: #FB923C;
      box-shadow: 0 14px 34px rgba(2, 6, 23, 0.72), 0 0 20px rgba(251, 146, 60, 0.35);
    }
    .tier-finisher .banner-card {
      border-color: #60A5FA;
      box-shadow: 0 12px 28px rgba(2, 6, 23, 0.68);
    }
    .tier-defeated .banner-card {
      border-color: #94A3B8;
      box-shadow: 0 12px 28px rgba(2, 6, 23, 0.68);
    }
    .emblem-cluster {
      position: relative;
      flex: none;
      width: 48px;
      height: 48px;
      display: grid;
      place-items: center;
    }
    .banner-crown {
      position: absolute;
      top: -12px;
      width: 28px;
      height: 19px;
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.5));
    }
    .banner-emblem {
      width: 44px;
      height: 44px;
      display: block;
    }
    .banner-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      text-align: left;
    }
    .banner-heading {
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.14em;
      color: #FDE047;
    }
    .tier-silver .banner-heading { color: #F1F5F9; }
    .tier-bronze .banner-heading { color: #FDBA74; }
    .tier-finisher .banner-heading { color: #93C5FD; }
    .tier-defeated .banner-heading { color: #CBD5E1; }

    .banner-sub {
      font-size: 14.5px;
      font-weight: 900;
      color: #FFFFFF;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .banner-dismiss {
      position: absolute;
      top: 8px;
      right: 8px;
      width: 28px;
      height: 28px;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.7);
      color: #CBD5E1;
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
    }
    .confetti-burst {
      position: absolute;
      inset: -8px;
      pointer-events: none;
      overflow: visible;
    }
    .confetti-piece {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 7px;
      height: 7px;
      border-radius: 2px;
      opacity: 0;
      animation: confetti-fly 1150ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .piece-0 { background: #FACC15; --dx: -110px; --dy: -38px; }
    .piece-1 { background: #EF4444; --dx: 112px;  --dy: -34px; }
    .piece-2 { background: #22C55E; --dx: -84px;  --dy: 40px; }
    .piece-3 { background: #38BDF8; --dx: 92px;   --dy: 42px; }
    .piece-4 { background: #A855F7; --dx: -42px;  --dy: -48px; }
    .piece-5 { background: #FB923C; --dx: 48px;   --dy: -46px; }
    .piece-6 { background: #FDE047; --dx: -128px; --dy: 6px; }
    .piece-7 { background: #F472B6; --dx: 128px;  --dy: 8px; }

    @keyframes banner-pop {
      from { transform: translateY(-10px) scale(0.94); opacity: 0; }
      to   { transform: translateY(0) scale(1); opacity: 1; }
    }
    @keyframes confetti-fly {
      0%   { transform: translate3d(0, 0, 0) scale(0.4) rotate(0deg); opacity: 1; }
      75%  { opacity: 0.9; }
      100% { transform: translate3d(var(--dx), var(--dy), 0) scale(1) rotate(220deg); opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .banner-card,
      .confetti-piece {
        animation: none;
      }
      .confetti-burst {
        display: none;
      }
    }
  `]
})
export class RankAnnouncementBannerComponent {
  celebration = input<ActiveRankCelebration | null>(null);
  dismiss = output<void>();
  readonly confettiPieces = [0, 1, 2, 3, 4, 5, 6, 7] as const;
}
