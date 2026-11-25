import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PlayerColor } from '../../core/models/game.models';

@Component({
  selector: 'app-token-highlight',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active()) {
      <span class="selection-halo" [class]="'halo-' + color()" aria-hidden="true">
        <span class="halo-ring"></span>
        <span class="halo-core"></span>
      </span>
    }
  `,
  styles: [`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      display: block;
    }
    .selection-halo {
      position: absolute;
      left: 50%;
      top: 76%;
      width: 92%;
      aspect-ratio: 1;
      transform: translate(-50%, -50%);
      display: grid;
      place-items: center;
    }
    .halo-ring {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      border: 2.2px solid #ffffff;
      box-shadow:
        0 0 6px rgba(255, 255, 255, 0.95),
        0 0 12px var(--halo-color, #fde047);
      animation: halo-pulse 0.95s ease-in-out infinite;
    }
    .halo-core {
      width: 72%;
      height: 72%;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(255, 255, 255, 0.55) 0%, transparent 72%);
    }
    .halo-red { --halo-color: #ff4d4d; }
    .halo-green { --halo-color: #22c55e; }
    .halo-yellow { --halo-color: #fde047; }
    .halo-blue { --halo-color: #38bdf8; }

    @keyframes halo-pulse {
      0%, 100% {
        transform: scale(0.92);
        opacity: 0.78;
      }
      50% {
        transform: scale(1.22);
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .halo-ring {
        animation: none;
      }
    }
  `]
})
export class TokenHighlightComponent {
  active = input(false);
  color = input<PlayerColor>('red');
}
