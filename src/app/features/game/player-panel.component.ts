import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Dice3DRotation } from '../../core/models/animation.models';
import { Player } from '../../core/models/game.models';
import { DiceAnimationService } from '../../core/services/dice-animation.service';
import { Dice3DComponent } from './dice-3d.component';
import { TurnIndicatorComponent } from './turn-indicator.component';

@Component({
  selector: 'app-player-panel',
  imports: [Dice3DComponent, TurnIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pod-wrap" [class.side-right]="side() === 'right'" [class.is-active]="active()">
      <div class="pod-unit">
        <div class="token-wing" aria-hidden="true">
          <svg class="pod-pin" viewBox="0 0 36 44" focusable="false">
            <defs>
              <linearGradient [attr.id]="'podPinBody-' + player().color" x1="15%" y1="5%" x2="85%" y2="95%">
                <stop offset="0%" stop-color="#ffffff"/>
                <stop offset="52%" stop-color="#e5e9f0"/>
                <stop offset="100%" stop-color="#9aa5b6"/>
              </linearGradient>
              <radialGradient [attr.id]="'podPinOrb-' + player().color" cx="38%" cy="32%" r="65%">
                <stop offset="0%" [attr.stop-color]="orbColors().light"/>
                <stop offset="55%" [attr.stop-color]="orbColors().mid"/>
                <stop offset="100%" [attr.stop-color]="orbColors().dark"/>
              </radialGradient>
            </defs>
            <path
              d="M18 41 C18 41 4 26.5 4 15.5 A14 14 0 1 1 32 15.5 C32 26.5 18 41 18 41 Z"
              [attr.fill]="'url(#podPinBody-' + player().color + ')'"
              stroke="#1e293b"
              stroke-width="1.6"/>
            <circle
              cx="18"
              cy="15.5"
              r="8.8"
              [attr.fill]="'url(#podPinOrb-' + player().color + ')'"
              stroke="#1f2937"
              stroke-width="1.1"/>
            <ellipse cx="14.5" cy="12" rx="3.2" ry="2.2" fill="rgba(255,255,255,0.45)" transform="rotate(-24 14.5 12)"/>
          </svg>
        </div>

        <div class="dice-box" [class.dice-ready]="canRoll()" [class.dice-rolling]="isPlayerDiceAnimating()">
          <app-dice-3d
            [value]="effectiveDiceValue()"
            [label]="'Roll dice for ' + player().name"
            [disabled]="!canRoll()"
            [rolling]="isPlayerDiceAnimating()"
            [rotation]="effectiveRotation()"
            [scale]="effectiveScale()"
            [liftPx]="effectiveLiftPx()"
            [shadowScale]="effectiveShadowScale()"
            [shadowBlurPx]="effectiveShadowBlurPx()"
            [shadowOpacity]="effectiveShadowOpacity()"
            (roll)="roll.emit(player().id)" />
        </div>
      </div>

      <app-turn-indicator
        [active]="active()"
        [side]="side()"
        [color]="player().color"
        [promptRoll]="canRoll()" />
    </div>
  `,
  styleUrl: './player-panel.component.css',
  host: {
    role: 'region',
    '[attr.aria-label]': 'player().name + " player panel"'
  }
})
export class PlayerPanelComponent {
  private readonly diceAnim = inject(DiceAnimationService);

  player = input.required<Player>();
  side = input<'left' | 'right'>('left');
  active = input(false);
  diceValue = input(1);
  canRoll = input(false);
  rolling = input(false);
  roll = output<number>();

  readonly isPlayerDiceAnimating = computed(() => {
    const snap = this.diceAnim.snapshot();
    return this.rolling() || (snap.playerId === this.player().id && snap.stage !== 'IDLE');
  });

  readonly effectiveDiceValue = computed(() => {
    const snap = this.diceAnim.snapshot();
    if (snap.playerId === this.player().id && snap.stage !== 'IDLE') {
      return snap.visibleValue;
    }
    return this.diceValue();
  });

  readonly effectiveRotation = computed<Dice3DRotation>(() => {
    const snap = this.diceAnim.snapshot();
    if (snap.playerId === this.player().id && snap.stage !== 'IDLE') {
      return snap.rotation;
    }
    return this.diceAnim.getRotationForPlayer(this.player().id);
  });

  readonly effectiveScale = computed(() => {
    const snap = this.diceAnim.snapshot();
    return snap.playerId === this.player().id && snap.stage !== 'IDLE' ? snap.scale : 1;
  });

  readonly effectiveLiftPx = computed(() => {
    const snap = this.diceAnim.snapshot();
    return snap.playerId === this.player().id && snap.stage !== 'IDLE' ? snap.liftPx : 0;
  });

  readonly effectiveShadowScale = computed(() => {
    const snap = this.diceAnim.snapshot();
    return snap.playerId === this.player().id && snap.stage !== 'IDLE' ? snap.shadowScale : 1;
  });

  readonly effectiveShadowBlurPx = computed(() => {
    const snap = this.diceAnim.snapshot();
    return snap.playerId === this.player().id && snap.stage !== 'IDLE' ? snap.shadowBlurPx : 4;
  });

  readonly effectiveShadowOpacity = computed(() => {
    const snap = this.diceAnim.snapshot();
    return snap.playerId === this.player().id && snap.stage !== 'IDLE' ? snap.shadowOpacity : 0.35;
  });

  readonly orbColors = computed(() => {
    const palette = {
      green: { light: '#4ade80', mid: '#0f8c08', dark: '#064e03' },
      yellow: { light: '#fef08a', mid: '#facc15', dark: '#a16207' },
      red: { light: '#ff6b6b', mid: '#e60a0a', dark: '#7f0000' },
      blue: { light: '#7dd3fc', mid: '#1598eb', dark: '#075985' }
    };
    return palette[this.player().color];
  });
}
