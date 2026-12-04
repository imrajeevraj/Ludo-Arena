import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Dice3DRotation } from '../../core/models/animation.models';
import { DICE_FACE_ROTATIONS } from '../../core/services/dice-animation.service';

export const PIP_PATTERNS: Readonly<Record<number, readonly number[]>> = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9]
};

@Component({
  selector: 'app-dice-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="dice-3d-stage"
      [class.is-rolling]="rolling()"
      [class.can-roll]="!disabled()"
      [disabled]="disabled()"
      [attr.aria-label]="label() + ', showing ' + value()"
      (click)="roll.emit()">
      <span
        class="dice-ground-shadow"
        aria-hidden="true"
        [style.transform]="groundShadowTransform()"
        [style.opacity]="shadowOpacity()"></span>

      <span
        class="dice-lift-wrapper"
        aria-hidden="true"
        [style.transform]="'translate3d(0, ' + liftPx() + 'px, 0) scale(' + scale() + ')'">
        <span
          class="dice-cube"
          [style.transform]="cubeTransform()">
          @for (face of faces; track face.num) {
            <span class="cube-face" [class]="'face-' + face.pos">
              @for (pip of pipsForFace(face.num); track pip) {
                <i class="visible" [style.gridRow]="pipRows[pip]" [style.gridColumn]="pipColumns[pip]"></i>
              }
            </span>
          }
        </span>
      </span>
    </button>
  `,
  styles: [`
    :host {
      display: inline-flex;
      width: 100%;
      height: 100%;
      --cube-size: var(--pod-cube-size, 44px);
      --half-cube: calc(var(--cube-size) / 2);
    }

    .dice-3d-stage {
      position: relative;
      width: 100%;
      height: 100%;
      display: grid;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 8px;
      background: transparent;
      perspective: 360px;
      cursor: pointer;
      overflow: visible;
      -webkit-tap-highlight-color: transparent;
    }

    .dice-3d-stage:disabled {
      cursor: default;
      opacity: 1;
    }

    .dice-3d-stage:focus-visible {
      outline: 3px solid #FDE047;
      outline-offset: 2px;
    }

    .dice-3d-stage.can-roll:hover .dice-lift-wrapper {
      filter: brightness(1.05);
    }

    .dice-ground-shadow {
      position: absolute;
      bottom: 4%;
      left: 50%;
      width: 82%;
      height: 24%;
      border-radius: 50%;
      background: radial-gradient(
        ellipse at center,
        rgba(9, 13, 28, 0.70) 0%,
        rgba(9, 13, 28, 0.30) 46%,
        rgba(9, 13, 28, 0) 76%
      );
      pointer-events: none;
    }

    .dice-lift-wrapper {
      width: var(--cube-size);
      height: var(--cube-size);
      display: grid;
      place-items: center;
      transform-style: preserve-3d;
    }

    .dice-cube {
      position: relative;
      width: var(--cube-size);
      height: var(--cube-size);
      transform-style: preserve-3d;
    }

    .dice-3d-stage.is-rolling .dice-ground-shadow {
      will-change: transform, opacity;
    }

    .dice-3d-stage.is-rolling .dice-lift-wrapper,
    .dice-3d-stage.is-rolling .dice-cube {
      will-change: transform;
    }

    .cube-face {
      position: absolute;
      inset: 0;
      display: grid;
      grid-template: repeat(3, 1fr) / repeat(3, 1fr);
      place-items: center;
      gap: 2px;
      padding: 13.5%;
      border: 1.4px solid #475569;
      border-radius: 8px;
      background: linear-gradient(155deg, #ffffff 0%, #f1f5f9 45%, #cbd5e1 85%, #94a3b8 100%);
      box-shadow:
        inset 0 2px 2px rgba(255, 255, 255, 0.96),
        inset 0 -2px 3px rgba(30, 41, 59, 0.25);
      backface-visibility: hidden;
    }

    .face-front  { transform: rotateY(0deg) translateZ(var(--half-cube)); }
    .face-back   { transform: rotateY(180deg) translateZ(var(--half-cube)); }
    .face-right  { transform: rotateY(90deg) translateZ(var(--half-cube)); }
    .face-left   { transform: rotateY(-90deg) translateZ(var(--half-cube)); }
    .face-top    { transform: rotateX(90deg) translateZ(var(--half-cube)); }
    .face-bottom { transform: rotateX(-90deg) translateZ(var(--half-cube)); }

    .cube-face i {
      width: 78%;
      height: 78%;
      border-radius: 50%;
      display: block;
    }

    .cube-face i.visible {
      background: radial-gradient(circle at 36% 34%, #334155 0%, #0f172a 68%, #020617 100%);
      box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.22);
    }
  `]
})
export class Dice3DComponent {
  value = input(1);
  label = input('Dice');
  disabled = input(true);
  rolling = input(false);
  rotation = input<Dice3DRotation | null>(null);
  scale = input(1);
  liftPx = input(0);
  shadowScale = input(1);
  shadowBlurPx = input(4);
  shadowOpacity = input(0.35);
  roll = output<void>();

  readonly pipRows = [0, 1, 1, 1, 2, 2, 2, 3, 3, 3];
  readonly pipColumns = [0, 1, 2, 3, 1, 2, 3, 1, 2, 3];
  readonly faces = [
    { num: 1, pos: 'front' },
    { num: 2, pos: 'back' },
    { num: 3, pos: 'right' },
    { num: 4, pos: 'left' },
    { num: 5, pos: 'top' },
    { num: 6, pos: 'bottom' }
  ] as const;

  readonly cubeTransform = computed(() => {
    const customRot = this.rotation();
    const rot = customRot ?? DICE_FACE_ROTATIONS[this.value()] ?? DICE_FACE_ROTATIONS[1];
    return `rotateX(${rot.x.toFixed(1)}deg) rotateY(${rot.y.toFixed(1)}deg) rotateZ(${rot.z.toFixed(1)}deg)`;
  });

  readonly groundShadowTransform = computed(() => {
    const spread = 1 + Math.max(0, this.shadowBlurPx() - 4) * 0.03;
    const combinedScale = (this.shadowScale() * spread).toFixed(3);
    return `translate3d(-50%, 0, 0) scale(${combinedScale})`;
  });

  pipsForFace(faceNumber: number): readonly number[] {
    return PIP_PATTERNS[faceNumber] ?? PIP_PATTERNS[1];
  }
}
