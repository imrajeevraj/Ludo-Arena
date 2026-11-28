import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Dice3DRotation } from '../../core/models/animation.models';
import { Difficulty, EnginePhase, Player } from '../../core/models/game.models';
import { DiceAnimationService } from '../../core/services/dice-animation.service';
import { Dice3DComponent } from './dice-3d.component';
import { TurnIndicatorComponent } from './turn-indicator.component';

@Component({
  selector: 'app-player-panel',
  imports: [Dice3DComponent, TurnIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pod-wrap"
      [class.side-right]="side() === 'right'"
      [class.is-active]="active()"
      [class.is-finished]="finished() >= 4">
      <div class="pod-card" [class]="'pod-accent-' + player().color">
        <div class="pod-identity">
          <div class="avatar-frame" aria-hidden="true">
            <img
              class="pod-avatar"
              [src]="'assets/avatars/avatar-' + player().color + '.svg'"
              alt="" />
            @if (player().type === 'computer') {
              <span class="bot-chip" title="Computer AI">AI</span>
            }
          </div>

          <div class="pod-meta">
            <div class="pod-name-row">
              <span class="pod-name" [title]="player().name">{{ player().name }}</span>
              <span class="role-badge">{{ roleLabel() }}</span>
            </div>

            <div class="pod-stats-row">
              <span
                class="stat-pill finished-pill"
                [attr.aria-label]="'Tokens finished: ' + finished() + ' / 4'">
                <span class="sr-only">Tokens finished: </span>{{ finished() }} / 4 Home
              </span>
              <span
                class="stat-pill capture-pill"
                [attr.aria-label]="'Captures: ' + captured()">
                ⚔ {{ captured() }}
              </span>
            </div>

            @if (turnStatusText(); as statusText) {
              <span class="turn-status-pill" [class.status-bot]="player().type === 'computer'">
                {{ statusText }}
              </span>
            }
          </div>
        </div>

        <div
          class="dice-box"
          [class.dice-ready]="canRoll()"
          [class.dice-disabled]="!canRoll() && !isPlayerDiceAnimating()"
          [class.dice-rolling]="isPlayerDiceAnimating()">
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
    '[attr.aria-label]':
      'player().name + " (" + player().color + " " + roleLabel() + "), Tokens finished: " + finished() + " / 4, Captures: " + captured() + (active() ? ", active turn" : "")'
  }
})
export class PlayerPanelComponent {
  private readonly diceAnim = inject(DiceAnimationService);

  player = input.required<Player>();
  finishedCount = input<number | null>(null);
  capturedCount = input<number | null>(null);
  side = input<'left' | 'right'>('left');
  active = input(false);
  diceValue = input(1);
  canRoll = input(false);
  rolling = input(false);
  difficulty = input<Difficulty>('medium');
  enginePhase = input<EnginePhase>('WAITING_FOR_ROLL');
  animatingMove = input(false);
  roll = output<number>();

  readonly finished = computed(() => this.finishedCount() ?? this.player().finished);
  readonly captured = computed(() => this.capturedCount() ?? this.player().captured);

  readonly roleLabel = computed(() => {
    if (this.player().type === 'human') return 'HUMAN';
    const diff = this.difficulty();
    return diff === 'easy' ? 'AI·EASY' : diff === 'hard' ? 'AI·HARD' : 'AI·MED';
  });

  readonly turnStatusText = computed<string | null>(() => {
    if (this.finished() >= 4) return 'FINISHED ✓';
    if (!this.active()) return null;
    const isBot = this.player().type === 'computer';
    const phase = this.enginePhase();
    if (this.isPlayerDiceAnimating() || phase === 'ROLLING') return 'ROLLING...';
    if (this.animatingMove() || phase === 'MOVING') return 'MOVING...';
    if (phase === 'SELECTING_TOKEN') return isBot ? 'THINKING...' : 'PICK TOKEN';
    return isBot ? 'THINKING...' : 'YOUR TURN';
  });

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
}
