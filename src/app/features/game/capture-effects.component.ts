import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { cellOverlayTransform } from '../../core/engine/board-geometry';
import { CaptureBurstEffect, CapturedTokenMotion } from '../../core/models/animation.models';
import { TokenComponent } from './token.component';

@Component({
  selector: 'app-capture-effects',
  imports: [TokenComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="capture-layer" aria-hidden="true">
      @for (burst of bursts(); track burst.id) {
        <span
          class="capture-burst-anchor"
          [style.transform]="cellTransform(burst.row, burst.col)">
          <span class="capture-burst" [class]="'burst-' + burst.attackerColor">
            <svg viewBox="0 0 48 48" focusable="false">
              <polygon
                points="24,2 29,16 44,12 34,24 44,36 29,32 24,46 19,32 4,36 14,24 4,12 19,16"
                fill="currentColor"
                stroke="#ffffff"
                stroke-width="2"/>
            </svg>
          </span>
        </span>
      }

      @for (captured of capturedTokens(); track captured.key) {
        <span
          class="captured-traveler"
          [style.transform]="capturedTransform(captured)">
          <app-token
            [color]="captured.color"
            [tokenNumber]="tokenScale() === 1 ? null : captured.tokenIndex + 1"
            state="CAPTURED"
            [liftCells]="captured.liftCells"
            [scaleX]="captured.scale * tokenScale()"
            [scaleY]="captured.scale * tokenScale()"
            [zIndex]="10" />
        </span>
      }
    </div>
  `,
  styles: [`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 8;
      display: block;
    }
    .capture-layer {
      position: relative;
      width: 100%;
      height: 100%;
    }
    .capture-burst-anchor {
      position: absolute;
      top: 0;
      left: 0;
      width: 6.6667%;
      height: 6.6667%;
      display: grid;
      place-items: center;
    }
    .capture-burst {
      width: 165%;
      height: 165%;
      display: block;
      animation: burst-pop 400ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .capture-burst svg {
      width: 100%;
      height: 100%;
      display: block;
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.45));
    }
    .burst-red    { color: #ef4444; }
    .burst-green  { color: #22c55e; }
    .burst-yellow { color: #facc15; }
    .burst-blue   { color: #38bdf8; }
    .burst-purple { color: #a855f7; }
    .burst-orange { color: #fb923c; }
    .burst-pink   { color: #f472b6; }
    .burst-teal   { color: #2dd4bf; }

    .captured-traveler {
      position: absolute;
      top: 0;
      left: 0;
      width: 6.6667%;
      height: 6.6667%;
      will-change: transform;
    }

    @keyframes burst-pop {
      0%   { transform: scale(0.3) rotate(-15deg); opacity: 1; }
      55%  { transform: scale(1.25) rotate(12deg); opacity: 0.95; }
      100% { transform: scale(1.5) rotate(25deg); opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .capture-burst {
        animation: none;
        opacity: 0.7;
      }
    }
  `]
})
export class CaptureEffectsComponent {
  bursts = input<CaptureBurstEffect[]>([]);
  capturedTokens = input<CapturedTokenMotion[]>([]);
  tokenScale = input(1);

  cellTransform(row: number, col: number): string {
    return cellOverlayTransform(row, col);
  }

  capturedTransform(captured: CapturedTokenMotion): string {
    return `${cellOverlayTransform(captured.displayRow, captured.displayCol)} rotate(${captured.rotationDeg.toFixed(1)}deg)`;
  }
}
