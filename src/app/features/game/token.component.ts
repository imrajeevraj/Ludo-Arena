import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TokenVisualState } from '../../core/models/animation.models';
import { PlayerColor } from '../../core/models/game.models';
import { TokenHighlightComponent } from './token-highlight.component';

const PIN_PALETTE: Record<PlayerColor, { light: string; mid: string; dark: string; ring: string }> = {
  green: { light: '#4ade80', mid: '#0f8c08', dark: '#064e03', ring: '#0b6a06' },
  yellow: { light: '#fef08a', mid: '#facc15', dark: '#a16207', ring: '#b47d04' },
  red: { light: '#ff6b6b', mid: '#e60a0a', dark: '#7f0000', ring: '#990606' },
  blue: { light: '#7dd3fc', mid: '#1598eb', dark: '#075985', ring: '#0d6cab' }
};

@Component({
  selector: 'app-token',
  imports: [TokenHighlightComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="token-marker"
      [class]="'token-' + color() + ' state-' + state().toLowerCase()"
      [class.in-yard]="inYard()"
      [class.is-stacked]="stackCount() > 1"
      [style.--stack-x]="stackOffsetX()"
      [style.--stack-y]="stackOffsetY()"
      [style.--stack-scale]="stackScale()"
      [style.--lift-pct]="liftPercent()"
      [style.--scale-x]="scaleX()"
      [style.--scale-y]="scaleY()"
      [style.z-index]="zIndex()"
      aria-hidden="true">

      <app-token-highlight [active]="state() === 'SELECTABLE' || state() === 'SELECTED'" [color]="color()" />

      <svg class="token-svg" viewBox="0 0 36 48" focusable="false">
        <!-- Ground shadow that stays on the board cell and expands when token jumps -->
        <ellipse
          cx="18"
          [attr.cy]="39.5 - liftCells() * 26"
          [attr.rx]="9.8 * shadowScale()"
          [attr.ry]="4.6 * shadowScale()"
          fill="#090d16"
          [attr.opacity]="shadowOpacity()"/>

        <!-- Pedestal base ring -->
        <circle
          cx="18"
          cy="37"
          r="9.2"
          [attr.fill]="palette().ring"
          stroke="#18181b"
          stroke-width="1.3"/>
        <circle cx="18" cy="37" r="6" fill="rgba(0,0,0,0.24)"/>

        <!-- Outer glossy white/silver teardrop marker body -->
        <path
          d="M18 39 C18 39 5 25.5 5 14.5 A13 13 0 1 1 31 14.5 C31 25.5 18 39 18 39 Z"
          fill="#f1f5f9"
          [attr.stroke]="state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING' ? '#ffffff' : '#1e293b'"
          [attr.stroke-width]="state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING' ? '2.1' : '1.7'"/>

        <!-- Dark outer contrast contour when highlighted/jumping -->
        @if (state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING') {
          <path
            d="M18 39.8 C18 39.8 4.2 25.8 4.2 14.5 A13.8 13.8 0 1 1 31.8 14.5 C31.8 25.8 18 39.8 18 39.8 Z"
            fill="none"
            stroke="#0f172a"
            stroke-width="1"/>
        }

        <!-- Metallic inner bevel sheen -->
        <path
          d="M18 36.2 C18 36.2 7.2 24.4 7.2 14.6 A10.8 10.8 0 0 1 18 3.8 C12.5 5.2 9.4 9.5 9.4 14.8 C9.4 22.8 18 36.2 18 36.2 Z"
          fill="#ffffff"
          opacity="0.78"/>

        <!-- Colored circular jewel center -->
        <circle
          cx="18"
          cy="14.5"
          r="8.1"
          [attr.fill]="palette().mid"
          stroke="#1e293b"
          stroke-width="1.15"/>
        <circle cx="16.2" cy="12.2" r="4.6" [attr.fill]="palette().light" opacity="0.62"/>
        <ellipse cx="14.6" cy="10.8" rx="2.4" ry="1.6" fill="#ffffff" opacity="0.6" transform="rotate(-25 14.6 10.8)"/>
      </svg>
    </span>
  `,
  styles: [`
    :host {
      display: contents;
    }

    .token-marker {
      position: absolute;
      left: 50%;
      top: 62%;
      width: 96%;
      height: 128%;
      display: block;
      pointer-events: none;
      transform:
        translate(
          calc(-50% + var(--stack-x, 0px)),
          calc(-77% + var(--stack-y, 0px) + var(--lift-pct, 0%))
        )
        scale(
          calc(var(--scale-x, 1) * var(--stack-scale, 1)),
          calc(var(--scale-y, 1) * var(--stack-scale, 1))
        );
      transform-origin: 50% 80%;
      filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.42));
      will-change: transform;
    }

    .token-marker.in-yard {
      top: 50%;
      width: 76%;
      height: 102%;
    }

    .token-svg {
      width: 100%;
      height: 100%;
      overflow: visible;
      display: block;
    }

    /* Intentional visual appearances for every required TokenVisualState (Section 5) */
    .token-marker.state-home {
      opacity: 1;
    }

    .token-marker.state-idle {
      opacity: 1;
    }

    .token-marker.state-selectable {
      filter:
        drop-shadow(0 0 4px #ffffff)
        drop-shadow(0 0 9px rgba(253, 224, 71, 0.92))
        drop-shadow(0 3px 3px rgba(0, 0, 0, 0.5));
      animation: selectable-pulse 0.95s ease-in-out infinite;
    }

    .token-marker.state-selected,
    .token-marker.state-jumping {
      filter:
        drop-shadow(0 0 5px #ffffff)
        drop-shadow(0 6px 8px rgba(0, 0, 0, 0.48));
    }

    .token-marker.state-landing {
      filter:
        drop-shadow(0 0 4px rgba(255, 255, 255, 0.85))
        drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45));
    }

    .token-marker.state-stacked {
      filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.52));
    }

    .token-marker.state-captured {
      filter:
        drop-shadow(0 0 6px #ef4444)
        drop-shadow(0 3px 4px rgba(0, 0, 0, 0.5));
    }

    .token-marker.state-entering_home {
      filter:
        drop-shadow(0 0 6px #fde047)
        drop-shadow(0 4px 5px rgba(0, 0, 0, 0.45));
    }

    .token-marker.state-finished {
      filter:
        drop-shadow(0 0 4px rgba(255, 255, 255, 0.85))
        drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45));
    }

    @keyframes selectable-pulse {
      0%, 100% {
        transform:
          translate(
            calc(-50% + var(--stack-x, 0px)),
            calc(-77% + var(--stack-y, 0px))
          )
          scale(calc(1.0 * var(--stack-scale, 1)));
      }
      50% {
        transform:
          translate(
            calc(-50% + var(--stack-x, 0px)),
            calc(-84% + var(--stack-y, 0px))
          )
          scale(calc(1.10 * var(--stack-scale, 1)));
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .token-marker.state-selectable {
        animation: none;
      }
    }
  `]
})
export class TokenComponent {
  color = input.required<PlayerColor>();
  state = input<TokenVisualState>('IDLE');
  inYard = input(false);
  stackIndex = input(0);
  stackCount = input(1);
  liftCells = input(0);
  scaleX = input(1);
  scaleY = input(1);
  shadowScale = input(1);
  shadowOpacity = input(0.38);
  zIndex = input(5);

  readonly palette = computed(() => PIN_PALETTE[this.color()]);

  readonly liftPercent = computed(() => `${(this.liftCells() * 78).toFixed(2)}%`);

  readonly stackOffsetX = computed(() => {
    const count = this.stackCount();
    if (count <= 1) return '0px';
    const index = this.stackIndex();
    const offsets: Record<number, number[]> = {
      2: [-5, 5],
      3: [-6, 0, 6],
      4: [-6, 6, -6, 6]
    };
    const arr = offsets[Math.min(4, count)] ?? [0];
    return `${arr[index % arr.length] ?? 0}px`;
  });

  readonly stackOffsetY = computed(() => {
    const count = this.stackCount();
    if (count <= 2) return '0px';
    const index = this.stackIndex();
    const offsets: Record<number, number[]> = {
      3: [2, -3, 2],
      4: [-3, -3, 4, 4]
    };
    const arr = offsets[Math.min(4, count)] ?? [0];
    return `${arr[index % arr.length] ?? 0}px`;
  });

  readonly stackScale = computed(() => {
    const count = this.stackCount();
    if (count <= 1) return 1;
    if (count === 2) return 0.88;
    return 0.80;
  });
}
