import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BoardPoint, radialCell } from '../../core/engine/board-definitions';
import { COLOR_HEX } from '../../core/engine/board-geometry';
import type { GameEngine } from '../../core/engine/game-engine';
import type { BoardType, Difficulty, Player } from '../../core/models/game.models';
import type { PlayerDescriptor } from '../../core/models/session.models';
import { colorSymbolFor, resolvePlayerRankDescriptor } from '../../core/models/rank-emblem.models';
import { TokenAnimationService } from '../../core/services/token-animation.service';
import { DiceAnimationService } from '../../core/services/dice-animation.service';
import { ActiveMotionOverlayComponent } from './active-motion-overlay.component';
import { Dice3DComponent } from './dice-3d.component';
import { PlayerPanelComponent } from './player-panel.component';
import { TokenComponent } from './token.component';

function formatPolygon(points: readonly BoardPoint[]): string {
  return points.map(point => point.x + ',' + point.y).join(' ');
}

function formatCellTransform(point: BoardPoint, angleDeg: number, pitch: number): string {
  return `translate(${point.x} ${point.y}) rotate(${angleDeg}) scale(${pitch})`;
}

/**
 * Isolated OnPush central 3D die host for 6-player and 8-player radial boards.
 * Subscribes to `DiceAnimationService.snapshot()` independently so 60Hz dice frames
 * never trigger template evaluation across the 108–144 SVG cells of `RadialBoardComponent`.
 */
@Component({
  selector: 'app-radial-central-dice',
  imports: [Dice3DComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let presentation = dice();
    <div class="central-dice" [class.dice-rolling]="presentation.rolling">
      <app-dice-3d
        [value]="presentation.value"
        [label]="'Roll dice for ' + playerName()"
        [disabled]="!canRoll()"
        [rolling]="presentation.rolling"
        [rotation]="presentation.rotation"
        [scale]="presentation.scale"
        [liftPx]="presentation.liftPx"
        [shadowScale]="presentation.shadowScale"
        [shadowBlurPx]="presentation.shadowBlurPx"
        [shadowOpacity]="presentation.shadowOpacity"
        (roll)="rollRequest.emit(playerId())" />
    </div>
  `,
  styles: [`
    :host {
      display: contents;
    }
    .central-dice {
      position: absolute;
      z-index: 10;
      inset: 50% auto auto 50%;
      translate: -50% -50%;
      width: max(44px, 11cqw);
      aspect-ratio: 1;
      --pod-cube-size: clamp(18px, 6.5cqw, 38px);
    }
  `]
})
export class RadialCentralDiceComponent {
  private readonly diceAnimation = inject(DiceAnimationService);

  playerId = input.required<number>();
  playerName = input.required<string>();
  canRoll = input(false);
  rolling = input(false);
  restingValue = input(1);
  rollRequest = output<number>();

  readonly dice = computed(() => {
    const id = this.playerId();
    const snap = this.diceAnimation.snapshot();
    const animated = snap.playerId === id && snap.stage !== 'IDLE';
    return {
      rolling: this.rolling() || animated,
      value: animated ? snap.visibleValue : this.restingValue(),
      rotation: animated ? snap.rotation : this.diceAnimation.getRotationForPlayer(id),
      scale: animated ? snap.scale : 1,
      liftPx: animated ? snap.liftPx : 0,
      shadowScale: animated ? snap.shadowScale : 1,
      shadowBlurPx: animated ? snap.shadowBlurPx : 4,
      shadowOpacity: animated ? snap.shadowOpacity : 0.35
    };
  });
}

@Component({
  selector: 'app-radial-board',
  imports: [
    ActiveMotionOverlayComponent,
    RadialCentralDiceComponent,
    PlayerPanelComponent,
    TokenComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './radial-board.component.html',
  styleUrl: './radial-board.component.css'
})
export class RadialBoardComponent {
  engine = input.required<GameEngine>();
  boardId = input.required<BoardType>();
  revision = input(0);
  validTokens = input<number[]>([]);
  rolling = input(false);
  animatingMove = input(false);
  difficulty = input<Difficulty>('medium');
  seatDescriptors = input<readonly PlayerDescriptor[]>([]);
  diceResults = input<Partial<Record<number, number>>>({});
  rollRequest = output<number>();
  tokenSelect = output<number>();

  private readonly animation = inject(TokenAnimationService);
  readonly expanded = signal(false);
  readonly colorHex = COLOR_HEX;
  readonly symbol = colorSymbolFor;

  /** Diagnostic counter verifying static SVG artwork memoization across turns and frames. */
  artworkComputations = 0;

  readonly board = computed(() => {
    this.boardId();
    return this.engine().boardDefinition;
  });
  readonly title = computed(() =>
    this.boardId() === 'hexagonal-arena' ? 'Hexagonal Arena' : 'Octagonal Grand Arena'
  );
  readonly outline = computed(() => {
    const points = this.board().sharedTrack.map(cell => cell.point);
    return formatPolygon([...points, points[0]]);
  });

  readonly renderedArtwork = computed(() => {
    const geometry = this.board();
    const artwork = geometry.artwork;
    if (!artwork) return null;
    this.artworkComputations++;
    const pitch = geometry.cellPitch;
    return {
      outlinePoints: formatPolygon(artwork.outline),
      hubPoints: formatPolygon(artwork.hub),
      slotRadius: artwork.slotRadius,
      finishRadius: pitch * 0.22,
      seats: geometry.seats
        .filter(seat => Boolean(seat.artwork))
        .map(seat => {
          const design = seat.artwork!;
          const badge = design.badge;
          return {
            id: seat.id,
            color: seat.color,
            label: seat.color.toUpperCase(),
            fill: design.color,
            yardPoints: formatPolygon(design.yard),
            insetPoints: formatPolygon(design.inset),
            homePoints: formatPolygon(design.home),
            yardSlots: seat.yardSlots,
            badgeTransform: formatCellTransform(badge.center, badge.rotation, pitch),
            badgeX: -badge.width / 2,
            badgeY: -badge.height / 2,
            badgeWidth: badge.width,
            badgeHeight: badge.height,
            labelTransform: badge.rotation > 90 && badge.rotation < 270 ? 'rotate(180)' : null,
            finishId: seat.finishCell.id,
            finishX: seat.finishCell.point.x,
            finishY: seat.finishCell.point.y,
            homeLane: seat.homeLane.map(cell => ({
              id: cell.id,
              transform: formatCellTransform(cell.point, seat.angleDeg, pitch)
            }))
          };
        })
    };
  });

  readonly current = computed(() => {
    this.revision();
    const player = this.engine().currentPlayer;
    return { player, canRoll: this.canRoll(player) };
  });
  readonly marks = computed(() => {
    const geometry = this.board();
    const pitch = geometry.cellPitch;
    return geometry.sharedTrack.map((cell, index) => {
      const seat = geometry.seats[Math.floor(index / geometry.sectorLength)];
      return {
        cell,
        seat,
        transform: formatCellTransform(cell.point, seat.angleDeg, pitch)
      };
    });
  });
  readonly inactiveSeatColors = computed<ReadonlySet<string>>(() => {
    this.revision();
    const activeColors = new Set(
      this.engine()
        .players.filter(player => player.status !== 'forfeited')
        .map(player => player.color)
    );
    return new Set(
      this.board()
        .seats.filter(seat => !activeColors.has(seat.color))
        .map(seat => seat.color)
    );
  });

  readonly seats = computed(() => {
    this.revision();
    const game = this.engine();
    return this.board()
      .seats.flatMap(seat => {
        const player = game.players.find(value => value.color === seat.color);
        if (!player) return [];
        return [{
          seat,
          player,
          difficulty: this.seatDescriptors().find(descriptor => descriptor.id === player.id)?.difficulty,
          rank: resolvePlayerRankDescriptor(
            player,
            game.ranking,
            game.phase === 'GAME_OVER',
            game.players.length
          )
        }];
      })
      .sort((a, b) => a.seat.yardCenter.y - b.seat.yardCenter.y);
  });
  readonly sides = computed(() =>
    [true, false].map(left =>
      this.seats().filter(({ seat: { yardCenter } }) => {
        const isLeft = Math.abs(yardCenter.x - 500) < 0.001 ? yardCenter.y > 500 : yardCenter.x < 500;
        return isLeft === left;
      })
    )
  );
  readonly activeEntry = (entry: { player: Player }) => entry.player.id === this.engine().currentPlayer.id;
  readonly choices = computed(() => {
    this.revision();
    const game = this.engine();
    return game.phase === 'SELECTING_TOKEN' &&
      game.currentPlayer.type === 'human' &&
      game.currentPlayer.status !== 'forfeited'
      ? this.validTokens()
      : [];
  });
  readonly selectableCells = computed(() => {
    const { player } = this.current();
    const targets = new Map<string, number | null>();
    if (!player || player.status === 'forfeited') return targets;
    for (const token of this.choices()) {
      const coord = this.engine().getCoordinate(player.color, player.tokens[token]);
      const cell = coord && radialCell(this.board(), ...coord);
      if (cell) targets.set(cell.id, targets.has(cell.id) ? null : token);
    }
    return targets;
  });
  readonly tokens = computed(() => {
    const board = this.board();
    const active = this.animation.activeTokenKey();
    const captured = this.animation.capturedTokenKeys();
    const groups = new Map<
      BoardPoint,
      { key: string; player: Player; number: number; inYard: boolean; finished: boolean }[]
    >();
    for (const { seat, player, rank } of this.seats()) {
      if (player.status === 'forfeited') continue;
      for (const [index, position] of player.tokens.entries()) {
        const key = player.id + '-' + index;
        if (active === key || captured.has(key) || (position < 0 && rank)) continue;
        const coord = position < 0 ? null : this.engine().getCoordinate(player.color, position);
        const point = coord ? radialCell(board, ...coord)?.point : seat.yardSlots[index];
        if (!point) continue;
        const group = groups.get(point) ?? [];
        group.push({
          key,
          player,
          number: index + 1,
          inYard: position < 0,
          finished: position === this.engine().route.finish
        });
        groups.set(point, group);
      }
    }
    return [...groups].flatMap(([point, group]) =>
      group.map((token, index) => ({
        ...token,
        point,
        stackIndex: index,
        stackCount: group.length
      }))
    );
  });

  canRoll(player: Player): boolean {
    return (
      this.engine().currentPlayer.id === player.id &&
      player.type === 'human' &&
      player.status !== 'forfeited' &&
      this.engine().phase === 'WAITING_FOR_ROLL' &&
      !this.rolling() &&
      !this.animatingMove()
    );
  }

  polygon(points: readonly BoardPoint[]): string {
    return formatPolygon(points);
  }

  cellTransform(point: BoardPoint, angleDeg: number): string {
    return formatCellTransform(point, angleDeg, this.board().cellPitch);
  }

  selectCell(id: string): void {
    const token = this.selectableCells().get(id);
    if (token != null) this.tokenSelect.emit(token);
  }
}
