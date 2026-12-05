import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PIN_PALETTE, computeStackTokenLayout } from '../../core/engine/board-geometry';
import { TokenVisualState } from '../../core/models/animation.models';
import { PlayerColor } from '../../core/models/game.models';
import { TokenHighlightComponent } from './token-highlight.component';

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
      [style.--stack-x]="stackLayout().offsetX"
      [style.--stack-y]="stackLayout().offsetY"
      [style.--stack-scale]="stackLayout().scale"
      [style.--lift-pct]="liftPercent()"
      [style.--scale-x]="scaleX()"
      [style.--scale-y]="scaleY()"
      [style.z-index]="zIndex()"
      aria-hidden="true">

      <app-token-highlight [active]="state() === 'SELECTABLE' || state() === 'SELECTED'" [color]="color()" />

      <span
        class="token-ground-shadow"
        aria-hidden="true"
        [style.transform]="groundShadowTransform()"
        [style.opacity]="shadowOpacity()"></span>

      <svg class="token-svg" viewBox="0 0 36 48" focusable="false">
        <circle
          cx="18"
          cy="37"
          r="9.2"
          [attr.fill]="palette().ring"
          stroke="#18181b"
          stroke-width="1.3"/>
        <circle cx="18" cy="37" r="6" fill="rgba(0,0,0,0.24)"/>

        <path
          d="M18 39 C18 39 5 25.5 5 14.5 A13 13 0 1 1 31 14.5 C31 25.5 18 39 18 39 Z"
          fill="#f8fafc"
          [attr.stroke]="state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING' ? '#ffffff' : '#1e293b'"
          [attr.stroke-width]="state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING' ? '2.2' : '1.7'"/>

        @if (state() === 'SELECTABLE' || state() === 'SELECTED' || state() === 'JUMPING') {
          <path
            d="M18 39.8 C18 39.8 4.2 25.8 4.2 14.5 A13.8 13.8 0 1 1 31.8 14.5 C31.8 25.8 18 39.8 18 39.8 Z"
            fill="none"
            stroke="#0f172a"
            stroke-width="1.1"/>
        }

        <path
          d="M18 36.2 C18 36.2 7.2 24.4 7.2 14.6 A10.8 10.8 0 0 1 18 3.8 C12.5 5.2 9.4 9.5 9.4 14.8 C9.4 22.8 18 36.2 18 36.2 Z"
          fill="#ffffff"
          opacity="0.78"/>

        <circle
          cx="18"
          cy="14.5"
          r="8.4"
          [attr.fill]="palette().mid"
          stroke="#0f172a"
          stroke-width="1.2"/>
        <circle cx="16.2" cy="12" r="4.4" [attr.fill]="palette().light" opacity="0.5"/>
        <ellipse cx="14.5" cy="10.6" rx="2.2" ry="1.4" fill="#ffffff" opacity="0.55" transform="rotate(-25 14.5 10.6)"/>

        @if (tokenNumber(); as num) {
          <text
            x="18"
            y="18.1"
            text-anchor="middle"
            font-size="10.5"
            font-weight="900"
            [attr.fill]="color() === 'yellow' ? '#172033' : '#ffffff'"
            [attr.stroke]="color() === 'yellow' ? 'none' : '#0f172a'"
            stroke-width="0.6"
            paint-order="stroke fill">{{ num }}</text>
        }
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
        translate3d(
          calc(-50% + var(--stack-x, 0px)),
          calc(-77% + var(--stack-y, 0px) + var(--lift-pct, 0%)),
          0
        )
        scale(
          calc(var(--scale-x, 1) * var(--stack-scale, 1)),
          calc(var(--scale-y, 1) * var(--stack-scale, 1))
        );
      transform-origin: 50% 80%;
      filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.42));
      transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .token-marker.state-jumping,
    .token-marker.state-landing,
    .token-marker.state-entering_home,
    .token-marker.state-captured {
      transition: none;
      will-change: transform;
    }

    .token-marker.in-yard {
      top: 50%;
      width: 76%;
      height: 102%;
    }

    .token-svg {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: visible;
      display: block;
    }

    .token-ground-shadow {
      position: absolute;
      left: 50%;
      top: 82.29%;
      width: 54.44%;
      height: 19.17%;
      border-radius: 50%;
      background: #090d16;
      pointer-events: none;
      will-change: transform, opacity;
    }

    .token-marker.state-selectable {
      filter:
        drop-shadow(0 0 4px #ffffff)
        drop-shadow(0 0 9px rgba(253, 224, 71, 0.92))
        drop-shadow(0 3px 3px rgba(0, 0, 0, 0.5));
      will-change: transform;
      animation: selectable-pulse 0.95s ease-in-out infinite;
    }

    .token-marker.state-selected,
    .token-marker.state-jumping {
      filter:
        drop-shadow(0 0 5px #ffffff)
        drop-shadow(0 6px 8px rgba(0, 0, 0, 0.48));
    }

    .token-marker.state-landing,
    .token-marker.state-finished {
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

    @keyframes selectable-pulse {
      0%, 100% {
        transform:
          translate3d(
            calc(-50% + var(--stack-x, 0px)),
            calc(-77% + var(--stack-y, 0px)),
            0
          )
          scale(calc(1.0 * var(--stack-scale, 1)));
      }
      50% {
        transform:
          translate3d(
            calc(-50% + var(--stack-x, 0px)),
            calc(-84% + var(--stack-y, 0px)),
            0
          )
          scale(calc(1.10 * var(--stack-scale, 1)));
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .token-marker {
        transition: none;
      }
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
  tokenNumber = input<number | null>(null);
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
  readonly groundShadowTransform = computed(
    () =>
      `translate3d(-50%, calc(-50% + ${(-this.liftCells() * 282.61).toFixed(2)}%), 0) scale(${this.shadowScale().toFixed(3)})`
  );
  readonly stackLayout = computed(() => computeStackTokenLayout(this.stackIndex(), this.stackCount()));
}
