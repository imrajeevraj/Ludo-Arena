import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BoardPoint, getBoardDefinition, radialCell } from '../../core/engine/board-definitions';
import { COLOR_HEX } from '../../core/engine/board-geometry';
import type { GameEngine } from '../../core/engine/game-engine';
import type { BoardType, Difficulty, Player } from '../../core/models/game.models';
import type { PlayerDescriptor } from '../../core/models/session.models';
import { colorSymbolFor, resolvePlayerRankDescriptor } from '../../core/models/rank-emblem.models';
import { TokenAnimationService } from '../../core/services/token-animation.service';
import { ActiveMotionOverlayComponent } from './active-motion-overlay.component';
import { PlayerPanelComponent } from './player-panel.component';
import { TokenComponent } from './token.component';

@Component({
  selector: 'app-radial-board',
  imports: [ActiveMotionOverlayComponent, PlayerPanelComponent, TokenComponent],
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
  readonly board = computed(() => getBoardDefinition(this.boardId()));
  readonly title = computed(() => this.boardId() === 'hexagonal-arena' ? 'Hexagonal Arena' : 'Octagonal Grand Arena');
  readonly outline = computed(() => {
    const points = this.board().sharedTrack.map(cell => cell.point);
    return [...points, points[0]].map(point => point.x + ',' + point.y).join(' ');
  });
  readonly seats = computed(() => {
    this.revision();
    const game = this.engine();
    return this.board().seats.map(seat => {
      const player = game.players.find(value => value.color === seat.color)!;
      return {
        seat, player, difficulty: this.seatDescriptors().find(descriptor => descriptor.id === player.id)?.difficulty,
        rank: resolvePlayerRankDescriptor(player, game.ranking, game.phase === 'GAME_OVER', game.players.length)
      };
    }).sort((a, b) => a.seat.yardCenter.y - b.seat.yardCenter.y);
  });
  readonly sides = computed(() => [true, false].map(left =>
    this.seats().filter(entry => (entry.seat.yardCenter.x < 500) === left)));
  readonly activeEntry = (entry: { player: Player }) => entry.player.id === this.engine().currentPlayer.id;
  readonly choices = computed(() => {
    this.revision();
    const game = this.engine();
    return game.phase === 'SELECTING_TOKEN' && game.currentPlayer.type === 'human' ? this.validTokens() : [];
  });
  readonly tokens = computed(() => {
    const board = this.board();
    const active = this.animation.activeTokenKey();
    const captured = this.animation.capturedTokenKeys();
    const groups = new Map<BoardPoint, { key: string; player: Player; number: number; inYard: boolean; finished: boolean }[]>();
    for (const { seat, player, rank } of this.seats()) {
      for (const [index, position] of player.tokens.entries()) {
        const key = player.id + '-' + index;
        if (active === key || captured.has(key) || (position < 0 && rank)) continue;
        const coord = position < 0 ? null : this.engine().getCoordinate(player.color, position);
        const point = coord ? radialCell(board, ...coord)?.point : seat.yardSlots[index];
        if (!point) continue;
        const group = groups.get(point) ?? [];
        group.push({ key, player, number: index + 1, inYard: position < 0, finished: position === this.engine().route.finish });
        groups.set(point, group);
      }
    }
    return [...groups].flatMap(([point, group]) => group.map((token, index) => ({
      ...token, point, stackIndex: index, stackCount: group.length
    })));
  });

  canRoll(player: Player): boolean {
    return this.engine().currentPlayer.id === player.id && player.type === 'human' &&
      this.engine().phase === 'WAITING_FOR_ROLL' && !this.rolling() && !this.animatingMove();
  }
}
