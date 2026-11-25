import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PlayerColor } from '../../core/models/game.models';

@Component({
  selector: 'app-turn-indicator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active()) {
      <span
        class="turn-arrow"
        [class.arrow-right]="side() === 'right'"
        [class.prompt-roll]="promptRoll()"
        aria-label="Current turn indicator">
        <svg viewBox="0 0 40 36" focusable="false" aria-hidden="true">
          <defs>
            <linearGradient [attr.id]="'turnArrowGrad-' + color() + '-' + side()" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ff9900"/>
              <stop offset="48%" stop-color="#ffd500"/>
              <stop offset="100%" stop-color="#fff04d"/>
            </linearGradient>
          </defs>
          <path
            d="M3 18 L24 3 L24 10.5 L37 10.5 L37 25.5 L24 25.5 L24 33 Z"
            [attr.fill]="'url(#turnArrowGrad-' + color() + '-' + side() + ')'"
            stroke="#5c2d00"
            stroke-width="2"
            stroke-linejoin="round"/>
        </svg>
      </span>
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
    }
    .turn-arrow {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: clamp(28px, 7.6vw, 40px);
      height: clamp(26px, 7vw, 36px);
      filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.58));
      animation: arrow-nudge-left 0.72s ease-in-out infinite alternate;
      will-change: transform;
    }
    .turn-arrow svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .turn-arrow.arrow-right {
      animation: arrow-nudge-right 0.72s ease-in-out infinite alternate;
    }
    .turn-arrow.arrow-right svg {
      transform: scaleX(-1);
    }
    .turn-arrow.prompt-roll {
      animation-duration: 0.44s;
    }
    @keyframes arrow-nudge-left {
      from { transform: translateX(4px) scale(0.97); }
      to { transform: translateX(-4px) scale(1.04); }
    }
    @keyframes arrow-nudge-right {
      from { transform: translateX(-4px) scale(0.97); }
      to { transform: translateX(4px) scale(1.04); }
    }
    @media (prefers-reduced-motion: reduce) {
      .turn-arrow,
      .turn-arrow.arrow-right {
        animation: none;
      }
    }
  `]
})
export class TurnIndicatorComponent {
  active = input(false);
  side = input<'left' | 'right'>('left');
  color = input<PlayerColor>('red');
  promptRoll = input(false);
}
