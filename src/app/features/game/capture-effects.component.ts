import { ChangeDetectionStrategy, Component, input } from '@angular/core';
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
          class="capture-burst"
          [class]="'burst-' + burst.attackerColor"
          [style.left.%]="(burst.col + 0.5) / 15 * 100"
          [style.top.%]="(burst.row + 0.5) / 15 * 100">
          <svg viewBox="0 0 48 48" focusable="false">
            <polygon
              points="24,2 29,16 44,12 34,24 44,36 29,32 24,46 19,32 4,36 14,24 4,12 19,16"
              fill="currentColor"
              stroke="#ffffff"
              stroke-width="2"/>
          </svg>
        </span>
      }

      @for (captured of capturedTokens(); track captured.key) {
        <span
          class="captured-traveler"
          [style.left.%]="(captured.displayCol + 0.5) / 15 * 100"
          [style.top.%]="(captured.displayRow + 0.5) / 15 * 100"
          [style.transform]="'rotate(' + captured.rotationDeg + 'deg)'">
          <app-token
            [color]="captured.color"
            state="CAPTURED"
            [liftCells]="captured.liftCells"
            [scaleX]="captured.scale"
            [scaleY]="captured.scale"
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
    .capture-burst {
      position: absolute;
      width: 11%;
      height: 11%;
      transform: translate(-50%, -50%);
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

    .captured-traveler {
      position: absolute;
      width: 6.6667%;
      height: 6.6667%;
      will-change: left, top, transform;
    }

    @keyframes burst-pop {
      0%   { transform: translate(-50%, -50%) scale(0.3) rotate(-15deg); opacity: 1; }
      55%  { transform: translate(-50%, -50%) scale(1.25) rotate(12deg); opacity: 0.95; }
      100% { transform: translate(-50%, -50%) scale(1.5) rotate(25deg); opacity: 0; }
    }
  `]
})
export class CaptureEffectsComponent {
  bursts = input<CaptureBurstEffect[]>([]);
  capturedTokens = input<CapturedTokenMotion[]>([]);
}
