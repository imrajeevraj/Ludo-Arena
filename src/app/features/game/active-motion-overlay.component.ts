import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { cellOverlayTransform, toDisplayCoord } from '../../core/engine/board-geometry';
import { ActiveTokenMotion, TokenVisualState } from '../../core/models/animation.models';
import { PlayerColor } from '../../core/models/game.models';
import { TokenAnimationService } from '../../core/services/token-animation.service';
import { VisualEffectsService } from '../../core/services/visual-effects.service';
import { CaptureEffectsComponent } from './capture-effects.component';
import { MovementEffectsComponent } from './movement-effects.component';
import { TokenComponent } from './token.component';

export interface LegacyMovingToken {
  playerId: number;
  token: number;
  color: PlayerColor;
  row: number;
  col: number;
}

/**
 * Isolated `OnPush` high-frequency animation overlay (`P04.6` / `REC-026`).
 * Owns 60/144Hz hopping, capture-return, and particle/trail signals so `LudoBoardComponent`
 * executes ZERO change-detection passes or cell scans during active token motion.
 * All positional transforms use GPU-composited `translate3d(...)` with zero layout reflow.
 */
@Component({
  selector: 'app-active-motion-overlay',
  imports: [TokenComponent, MovementEffectsComponent, CaptureEffectsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-movement-effects
      [trails]="visualEffects.trails()"
      [landingPulses]="visualEffects.landingPulses()"
      [homeCompletions]="visualEffects.homeCompletions()"
      [underGlow]="visualEffects.underGlow()" />

    <app-capture-effects
      [bursts]="visualEffects.captureBursts()"
      [tokenScale]="tokenScale()"
      [capturedTokens]="tokenAnimation.capturedMotions()" />

    @if (activeHopMotion(); as motion) {
      <span
        class="hopping-token-stage"
        [style.transform]="motionTransform(motion)"
        aria-hidden="true">
        <app-token
          [color]="motion.color"
          [tokenNumber]="tokenScale() === 1 ? null : motion.tokenIndex + 1"
          [state]="motionVisualState(motion)"
          [inYard]="false"
          [liftCells]="motion.liftCells"
          [scaleX]="motion.scaleX * tokenScale()"
          [scaleY]="motion.scaleY * tokenScale()"
          [shadowScale]="motion.shadowScale"
          [shadowOpacity]="motion.shadowOpacity"
          [zIndex]="12" />
      </span>
    }
  `,
  styles: [`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 9;
      display: block;
    }

    .hopping-token-stage {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 12;
      width: 6.6667%;
      height: 6.6667%;
      pointer-events: none;
      will-change: transform;
    }
  `]
})
export class ActiveMotionOverlayComponent {
  readonly tokenAnimation = inject(TokenAnimationService);
  readonly visualEffects = inject(VisualEffectsService);

  bottomLeftColor = input.required<PlayerColor>();
  tokenScale = input(1);
  movingToken = input<LegacyMovingToken | null>(null);

  readonly activeHopMotion = computed<ActiveTokenMotion | null>(() => {
    const hop = this.tokenAnimation.activeMotion();
    if (hop) return hop;
    const legacy = this.movingToken();
    if (!legacy) return null;
    const [dr, dc] = toDisplayCoord(this.bottomLeftColor(), legacy.row, legacy.col);
    return {
      playerId: legacy.playerId,
      tokenIndex: legacy.token,
      color: legacy.color,
      fromRow: dr,
      fromCol: dc,
      toRow: dr,
      toCol: dc,
      displayRow: dr,
      displayCol: dc,
      liftCells: -0.25,
      scaleX: 1.07,
      scaleY: 1.07,
      shadowScale: 1.25,
      shadowOpacity: 0.3,
      phase: 'MIDAIR',
      stepIndex: 0,
      totalSteps: 1,
      isHomeRelease: false,
      isEnteringHomeLane: false
    };
  });

  motionTransform(motion: ActiveTokenMotion): string {
    return cellOverlayTransform(motion.displayRow, motion.displayCol);
  }

  motionVisualState(motion: ActiveTokenMotion): TokenVisualState {
    if (motion.phase === 'LANDING' || motion.phase === 'SETTLING') return 'LANDING';
    if (motion.isEnteringHomeLane) return 'ENTERING_HOME';
    return 'JUMPING';
  }
}
