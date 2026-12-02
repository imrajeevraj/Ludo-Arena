import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { cellOverlayTransform } from '../../core/engine/board-geometry';
import {
  HomeCompletionEffect,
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
          class="fx-cell-anchor"
          [style.transform]="cellTransform(trail.row, trail.col)">
          <span class="trail-cell" [class]="'effect-' + trail.color"></span>
        </span>
      }

      @if (underGlow(); as glow) {
        <span
          class="fx-cell-anchor glow-anchor"
          [style.transform]="cellTransform(glow.row, glow.col)"
          [style.opacity]="glow.intensity">
          <span class="under-glow" [class]="'effect-' + glow.color"></span>
        </span>
      }

      @for (pulse of landingPulses(); track pulse.id) {
        <span
          class="fx-cell-anchor"
          [style.transform]="cellTransform(pulse.row, pulse.col)">
          <span class="landing-pulse" [class]="'effect-' + pulse.color + ' kind-' + pulse.kind">
            @if (pulse.kind === 'safe-star' || pulse.kind === 'finish' || pulse.kind === 'release') {
              <svg class="sparkle-svg" viewBox="0 0 32 32" focusable="false">
                <path
                  d="M16 2 L18.5 13.5 L30 16 L18.5 18.5 L16 30 L13.5 18.5 L2 16 L13.5 13.5 Z"
                  fill="currentColor"
                  opacity="0.85"/>
              </svg>
            }
          </span>
        </span>
      }

      @for (homeFx of homeCompletions(); track homeFx.id) {
        <span
          class="fx-cell-anchor home-celebration-anchor"
          [style.transform]="cellTransform(homeFx.row, homeFx.col)"
          [style.--home-fx-ms.ms]="homeFx.durationMs">
          <span class="home-golden-ring" [class]="'effect-' + homeFx.color"></span>
          <span class="home-color-glow" [class]="'effect-' + homeFx.color"></span>
          <img src="assets/effects/home-complete-star.svg" alt="" class="home-star star-n" />
          <img src="assets/effects/home-complete-star.svg" alt="" class="home-star star-e" />
          <img src="assets/effects/home-complete-star.svg" alt="" class="home-star star-w" />
          <span class="home-pill">HOME!</span>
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
    .fx-cell-anchor {
      position: absolute;
      top: 0;
      left: 0;
      width: 6.6667%;
      height: 6.6667%;
      display: grid;
      place-items: center;
    }
    .glow-anchor {
      will-change: transform, opacity;
    }
    .effect-red    { --fx-color: #ff3b3b; }
    .effect-green  { --fx-color: #22c55e; }
    .effect-yellow { --fx-color: #facc15; }
    .effect-blue   { --fx-color: #38bdf8; }
    .effect-purple { --fx-color: #a855f7; }
    .effect-orange { --fx-color: #fb923c; }
    .effect-pink   { --fx-color: #f472b6; }
    .effect-teal   { --fx-color: #2dd4bf; }

    .trail-cell {
      width: 82%;
      height: 82%;
      border-radius: 50%;
      background: radial-gradient(circle, var(--fx-color) 0%, transparent 72%);
      opacity: 0.55;
      animation: trail-fade 230ms ease-out forwards;
    }

    .under-glow {
      width: 108%;
      height: 108%;
      border-radius: 50%;
      background: radial-gradient(
        circle,
        #ffffff 0%,
        var(--fx-color) 42%,
        transparent 75%
      );
      filter: blur(1px);
    }

    .landing-pulse {
      width: 96%;
      height: 96%;
      border-radius: 50%;
      border: 2px solid var(--fx-color);
      box-shadow: 0 0 8px var(--fx-color), inset 0 0 6px rgba(255, 255, 255, 0.8);
      animation: pulse-expand 200ms ease-out forwards;
      display: grid;
      place-items: center;
      color: #ffffff;
    }

    .landing-pulse.kind-safe-star,
    .landing-pulse.kind-finish {
      width: 128%;
      height: 128%;
      border-color: #fde047;
      color: #fde047;
      animation-duration: 340ms;
    }

    .sparkle-svg {
      width: 90%;
      height: 90%;
      animation: sparkle-spin 320ms ease-out forwards;
    }

    .home-celebration-anchor {
      z-index: 6;
      overflow: visible;
    }
    .home-golden-ring {
      position: absolute;
      width: 220%;
      height: 220%;
      border-radius: 50%;
      border: 2.5px solid #fde047;
      box-shadow: 0 0 14px #facc15, inset 0 0 10px var(--fx-color, #fde047);
      animation: home-ring-expand var(--home-fx-ms, 750ms) cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .home-color-glow {
      position: absolute;
      width: 185%;
      height: 185%;
      border-radius: 50%;
      background: radial-gradient(circle, #fef9c3 0%, var(--fx-color, #facc15) 45%, transparent 74%);
      animation: home-glow-fade var(--home-fx-ms, 750ms) ease-out forwards;
    }
    .home-star {
      position: absolute;
      width: 58%;
      height: 58%;
      animation: home-star-burst var(--home-fx-ms, 750ms) cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .star-n { --sx: 0%;    --sy: -135%; }
    .star-e { --sx: 125%;  --sy: -45%; }
    .star-w { --sx: -125%; --sy: -45%; }
    .home-pill {
      position: absolute;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid #fde047;
      background: rgba(12, 21, 40, 0.92);
      color: #fef08a;
      font-size: 8.5px;
      font-weight: 900;
      letter-spacing: 0.08em;
      white-space: nowrap;
      animation: home-pill-rise var(--home-fx-ms, 750ms) cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    @keyframes home-ring-expand {
      0%   { transform: scale(0.35); opacity: 1; }
      100% { transform: scale(1.65); opacity: 0; }
    }
    @keyframes home-glow-fade {
      0%   { transform: scale(0.5); opacity: 0.92; }
      100% { transform: scale(1.4); opacity: 0; }
    }
    @keyframes home-star-burst {
      0%   { transform: translate3d(0, 0, 0) scale(0.3) rotate(0deg); opacity: 1; }
      70%  { opacity: 0.95; }
      100% { transform: translate3d(var(--sx), var(--sy), 0) scale(1.05) rotate(60deg); opacity: 0; }
    }
    @keyframes home-pill-rise {
      0%   { transform: translate3d(0, 0, 0) scale(0.75); opacity: 0; }
      22%  { opacity: 1; }
      80%  { opacity: 1; }
      100% { transform: translate3d(0, -145%, 0) scale(1); opacity: 0; }
    }

    @keyframes trail-fade {
      from { transform: scale(0.92); opacity: 0.58; }
      to   { transform: scale(0.45); opacity: 0; }
    }

    @keyframes pulse-expand {
      from { transform: scale(0.45); opacity: 0.95; }
      to   { transform: scale(1.38); opacity: 0; }
    }

    @keyframes sparkle-spin {
      from { transform: rotate(0deg) scale(0.5); opacity: 1; }
      to   { transform: rotate(45deg) scale(1.25); opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .trail-cell,
      .landing-pulse,
      .sparkle-svg,
      .home-golden-ring,
      .home-color-glow,
      .home-star,
      .home-pill {
        animation: none;
      }
      .home-star {
        display: none;
      }
    }
  `]
})
export class MovementEffectsComponent {
  trails = input<TrailEffect[]>([]);
  landingPulses = input<LandingPulseEffect[]>([]);
  homeCompletions = input<HomeCompletionEffect[]>([]);
  underGlow = input<UnderGlowEffect | null>(null);

  cellTransform(row: number, col: number): string {
    return cellOverlayTransform(row, col);
  }
}
