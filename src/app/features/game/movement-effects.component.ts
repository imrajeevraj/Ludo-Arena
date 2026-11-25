import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  LandingPulseEffect,
  TrailEffect,
  UnderGlowEffect
} from '../../core/models/animation.models';

@Component({
  selector: 'app-movement-effects',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="effects-layer" aria-hidden="true">
      @for (trail of trails(); track trail.id) {
        <span
          class="trail-cell"
          [class]="'effect-' + trail.color"
          [style.left.%]="(trail.col + 0.5) / 15 * 100"
          [style.top.%]="(trail.row + 0.5) / 15 * 100"></span>
      }

      @if (underGlow(); as glow) {
        <span
          class="under-glow"
          [class]="'effect-' + glow.color"
          [style.left.%]="(glow.col + 0.5) / 15 * 100"
          [style.top.%]="(glow.row + 0.5) / 15 * 100"
          [style.opacity]="glow.intensity"></span>
      }

      @for (pulse of landingPulses(); track pulse.id) {
        <span
          class="landing-pulse"
          [class]="'effect-' + pulse.color + ' kind-' + pulse.kind"
          [style.left.%]="(pulse.col + 0.5) / 15 * 100"
          [style.top.%]="(pulse.row + 0.5) / 15 * 100">
          @if (pulse.kind === 'safe-star' || pulse.kind === 'finish' || pulse.kind === 'release') {
            <svg class="sparkle-svg" viewBox="0 0 32 32" focusable="false">
              <path
                d="M16 2 L18.5 13.5 L30 16 L18.5 18.5 L16 30 L13.5 18.5 L2 16 L13.5 13.5 Z"
                fill="currentColor"
                opacity="0.85"/>
            </svg>
          }
        </span>
      }
    </div>
  `,
  styles: [`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 4;
      display: block;
    }
    .effects-layer {
      position: relative;
      width: 100%;
      height: 100%;
    }
    .effect-red    { --fx-color: #ff3b3b; }
    .effect-green  { --fx-color: #22c55e; }
    .effect-yellow { --fx-color: #facc15; }
    .effect-blue   { --fx-color: #38bdf8; }

    .trail-cell {
      position: absolute;
      width: 5.5%;
      height: 5.5%;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: radial-gradient(circle, var(--fx-color) 0%, transparent 72%);
      opacity: 0.55;
      animation: trail-fade 230ms ease-out forwards;
    }

    .under-glow {
      position: absolute;
      width: 7.2%;
      height: 7.2%;
      border-radius: 50%;
      transform: translate(-50%, -45%);
      background: radial-gradient(
        circle,
        #ffffff 0%,
        var(--fx-color) 42%,
        transparent 75%
      );
      filter: blur(1px);
      will-change: left, top, opacity;
    }

    .landing-pulse {
      position: absolute;
      width: 6.4%;
      height: 6.4%;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      border: 2px solid var(--fx-color);
      box-shadow: 0 0 8px var(--fx-color), inset 0 0 6px rgba(255, 255, 255, 0.8);
      animation: pulse-expand 200ms ease-out forwards;
      display: grid;
      place-items: center;
      color: #ffffff;
    }

    .landing-pulse.kind-safe-star,
    .landing-pulse.kind-finish {
      width: 8.5%;
      height: 8.5%;
      border-color: #fde047;
      color: #fde047;
      animation-duration: 340ms;
    }

    .sparkle-svg {
      width: 90%;
      height: 90%;
      animation: sparkle-spin 320ms ease-out forwards;
    }

    @keyframes trail-fade {
      from { transform: translate(-50%, -50%) scale(0.92); opacity: 0.58; }
      to   { transform: translate(-50%, -50%) scale(0.45); opacity: 0; }
    }

    @keyframes pulse-expand {
      from { transform: translate(-50%, -50%) scale(0.45); opacity: 0.95; }
      to   { transform: translate(-50%, -50%) scale(1.38); opacity: 0; }
    }

    @keyframes sparkle-spin {
      from { transform: rotate(0deg) scale(0.5); opacity: 1; }
      to   { transform: rotate(45deg) scale(1.25); opacity: 0; }
    }
  `]
})
export class MovementEffectsComponent {
  trails = input<TrailEffect[]>([]);
  landingPulses = input<LandingPulseEffect[]>([]);
  underGlow = input<UnderGlowEffect | null>(null);
}
