import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { COMMON_PATH, GameEngine, SAFE_SQUARES } from '../../core/engine/game-engine';
import {
  ActiveTokenMotion,
  BoardBounds,
  CellCenter,
  TokenVisualState
} from '../../core/models/animation.models';
import { Player, PlayerColor } from '../../core/models/game.models';
import { AnimationCoordinatorService } from '../../core/services/animation-coordinator.service';
import { TokenAnimationService } from '../../core/services/token-animation.service';
import { VisualEffectsService } from '../../core/services/visual-effects.service';
import { BoardCellComponent } from './board-cell.component';
import { CaptureEffectsComponent } from './capture-effects.component';
import { MovementEffectsComponent } from './movement-effects.component';
import { PlayerPanelComponent } from './player-panel.component';
import { TokenComponent } from './token.component';

const CLOCKWISE_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

interface MovingToken {
  playerId: number;
  token: number;
  color: PlayerColor;
  row: number;
  col: number;
}

interface RenderToken {
  key: string;
  color: PlayerColor;
  playerId: number;
  token: number;
  position: number;
}

@Component({
  selector: 'app-ludo-board',
  imports: [
    PlayerPanelComponent,
    BoardCellComponent,
    TokenComponent,
    MovementEffectsComponent,
    CaptureEffectsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="board-shell">
      <div class="pods-row pods-top">
        @if (getPlayer(topLeftColor()); as topLeftPlayer) {
          <app-player-panel
            [class]="'panel-' + topLeftColor() + ' slot-top-left'"
            side="left"
            [class.active]="engine().currentPlayer.id === topLeftPlayer.id"
            [player]="topLeftPlayer"
            [active]="engine().currentPlayer.id === topLeftPlayer.id"
            [diceValue]="diceValueForPlayer(topLeftPlayer.id)"
            [canRoll]="canRoll(topLeftPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === topLeftPlayer.id"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer" aria-hidden="true"></span>
        }

        @if (getPlayer(topRightColor()); as topRightPlayer) {
          <app-player-panel
            [class]="'panel-' + topRightColor() + ' slot-top-right'"
            side="right"
            [class.active]="engine().currentPlayer.id === topRightPlayer.id"
            [player]="topRightPlayer"
            [active]="engine().currentPlayer.id === topRightPlayer.id"
            [diceValue]="diceValueForPlayer(topRightPlayer.id)"
            [canRoll]="canRoll(topRightPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === topRightPlayer.id"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer" aria-hidden="true"></span>
        }
      </div>

      <div
        #boardEl
        class="board"
        role="grid"
        aria-label="Traditional 15 by 15 Ludo board">
        @for (cell of cells; track cell.key) {
          @let cellTokens = tokensAt(cell.row, cell.col);
          <app-board-cell
            [cellClasses]="cellClass(cell.row, cell.col)"
            [isStar]="isStarCell(cell.row, cell.col)"
            [entryArrowColor]="entryArrowClass(cell.row, cell.col)"
            [canSelect]="selectableTokens(cell.row, cell.col).length > 0"
            [ariaLabel]="cellLabel(cell.row, cell.col)"
            (cellClick)="selectCell(cell.row, cell.col)">
            @for (token of cellTokens; track token.key; let index = $index) {
              <app-token
                [color]="token.color"
                [state]="tokenStateFor(token, cellTokens.length)"
                [inYard]="false"
                [stackIndex]="index"
                [stackCount]="cellTokens.length"
                [zIndex]="isCurrentToken(token.playerId, token.token) ? 7 : 5 + index" />
            }
          </app-board-cell>
        }

        @for (quad of quadrantSlots(); track quad.slot) {
          <div class="quadrant" [class]="'quadrant-' + quad.color + ' pos-' + quad.slot">
            @if (quad.slot === 'top-left' || quad.slot === 'top-right') {
              <div class="quadrant-label label-top">
                @if (getPlayer(quad.color); as player) {
                  <span>{{ player.name }}</span>
                }
              </div>
            }

            <div class="yard-box">
              @for (slotIndex of [0, 1, 2, 3]; track slotIndex) {
                @let yardToken = yardTokenAt(quad.color, slotIndex);
                <button
                  type="button"
                  class="yard-slot-btn"
                  [class.can-select]="yardToken !== null && isCurrentToken(yardToken.playerId, yardToken.token)"
                  [disabled]="yardToken === null || !isCurrentToken(yardToken.playerId, yardToken.token)"
                  [attr.aria-label]="yardSlotLabel(quad.color, slotIndex, yardToken)"
                  (click)="selectYardToken(yardToken)">
                  <span class="yard-circle" [class]="'yard-circle-' + quad.color"></span>
                  @if (yardToken) {
                    <app-token
                      [color]="yardToken.color"
                      [state]="tokenStateFor(yardToken, 1)"
                      [inYard]="true"
                      [zIndex]="isCurrentToken(yardToken.playerId, yardToken.token) ? 7 : 5" />
                  }
                </button>
              }
            </div>

            @if (quad.slot === 'bottom-left' || quad.slot === 'bottom-right') {
              <div class="quadrant-label label-bottom">
                @if (getPlayer(quad.color); as player) {
                  <span>{{ player.name }}</span>
                }
              </div>
            }
          </div>
        }

        <div class="center-home" aria-label="Home">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <polygon points="0,0 50,50 0,100" [attr.fill]="colorHex(topLeftColor())" stroke="#111111" stroke-width="1.4"/>
            <polygon points="0,0 100,0 50,50" [attr.fill]="colorHex(topRightColor())" stroke="#111111" stroke-width="1.4"/>
            <polygon points="100,0 100,100 50,50" [attr.fill]="colorHex(bottomRightColor())" stroke="#111111" stroke-width="1.4"/>
            <polygon points="0,100 100,100 50,50" [attr.fill]="colorHex(bottomLeftColor())" stroke="#111111" stroke-width="1.4"/>
            <rect x="0.7" y="0.7" width="98.6" height="98.6" fill="none" stroke="#111111" stroke-width="1.4"/>
          </svg>
        </div>

        <app-movement-effects
          [trails]="visualEffects.trails()"
          [landingPulses]="visualEffects.landingPulses()"
          [underGlow]="visualEffects.underGlow()" />

        <app-capture-effects
          [bursts]="visualEffects.captureBursts()"
          [capturedTokens]="tokenAnimation.capturedMotions()" />

        @if (activeHopMotion(); as motion) {
          <span
            class="hopping-token-stage"
            [style.left.%]="(motion.displayCol + 0.5) / 15 * 100"
            [style.top.%]="(motion.displayRow + 0.5) / 15 * 100"
            aria-hidden="true">
            <app-token
              [color]="motion.color"
              [state]="motionVisualState(motion)"
              [inYard]="false"
              [liftCells]="motion.liftCells"
              [scaleX]="motion.scaleX"
              [scaleY]="motion.scaleY"
              [shadowScale]="motion.shadowScale"
              [shadowOpacity]="motion.shadowOpacity"
              [zIndex]="12" />
          </span>
        }
      </div>

      <div class="pods-row pods-bottom">
        @if (getPlayer(bottomLeftColor()); as bottomLeftPlayer) {
          <app-player-panel
            [class]="'panel-' + bottomLeftColor() + ' slot-bottom-left'"
            side="left"
            [class.active]="engine().currentPlayer.id === bottomLeftPlayer.id"
            [player]="bottomLeftPlayer"
            [active]="engine().currentPlayer.id === bottomLeftPlayer.id"
            [diceValue]="diceValueForPlayer(bottomLeftPlayer.id)"
            [canRoll]="canRoll(bottomLeftPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === bottomLeftPlayer.id"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer" aria-hidden="true"></span>
        }

        @if (getPlayer(bottomRightColor()); as bottomRightPlayer) {
          <app-player-panel
            [class]="'panel-' + bottomRightColor() + ' slot-bottom-right'"
            side="right"
            [class.active]="engine().currentPlayer.id === bottomRightPlayer.id"
            [player]="bottomRightPlayer"
            [active]="engine().currentPlayer.id === bottomRightPlayer.id"
            [diceValue]="diceValueForPlayer(bottomRightPlayer.id)"
            [canRoll]="canRoll(bottomRightPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === bottomRightPlayer.id"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer" aria-hidden="true"></span>
        }
      </div>

      @if (engine().phase === 'SELECTING_TOKEN' && engine().currentPlayer.type === 'human' && validTokens().length > 1) {
        <div class="move-choices" aria-label="Choose a token to move">
          @for (token of validTokens(); track token) {
            <button type="button" class="move-choice" (click)="tokenSelect.emit(token)">
              <span [class]="'choice-dot dot-' + engine().currentPlayer.color"></span>
              Token {{ token + 1 }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './ludo-board.component.css'
})
export class LudoBoardComponent implements AfterViewInit, OnDestroy {
  readonly tokenAnimation = inject(TokenAnimationService);
  readonly visualEffects = inject(VisualEffectsService);
  readonly coordinator = inject(AnimationCoordinatorService);

  @ViewChild('boardEl') boardElementRef?: ElementRef<HTMLElement>;

  engine = input.required<GameEngine>();
  validTokens = input<number[]>([]);
  revision = input(0);
  rolling = input(false);
  diceResults = input<Record<number, number>>({});
  movingToken = input<MovingToken | null>(null);
  rollRequest = output<number>();
  tokenSelect = output<number>();

  readonly boardBounds = signal<BoardBounds>({ width: 540, height: 540 });
  private resizeObserver: ResizeObserver | null = null;

  readonly cells = Array.from({ length: 225 }, (_, index) => ({
    row: Math.floor(index / 15),
    col: index % 15,
    key: index
  }));

  /**
   * Anchors Player 1's color at the bottom-left quadrant (just like Ludo King):
   * - If Player 1 is Red: BL=Red, TL=Green, TR=Yellow, BR=Blue
   * - If Player 1 is Yellow: BL=Yellow, TL=Blue, TR=Red, BR=Green
   */
  readonly bottomLeftColor = computed<PlayerColor>(() => {
    this.revision();
    return this.engine().players[0]?.color ?? 'red';
  });

  readonly topLeftColor = computed<PlayerColor>(() => this.colorAtClockwiseOffset(1));
  readonly topRightColor = computed<PlayerColor>(() => this.colorAtClockwiseOffset(2));
  readonly bottomRightColor = computed<PlayerColor>(() => this.colorAtClockwiseOffset(3));

  readonly quadrantSlots = computed(() => [
    { slot: 'top-left' as const, color: this.topLeftColor() },
    { slot: 'top-right' as const, color: this.topRightColor() },
    { slot: 'bottom-left' as const, color: this.bottomLeftColor() },
    { slot: 'bottom-right' as const, color: this.bottomRightColor() }
  ]);

  readonly activeHopMotion = computed<ActiveTokenMotion | null>(() => {
    const hop = this.tokenAnimation.activeMotion();
    if (hop) return hop;
    const legacy = this.movingToken();
    if (!legacy) return null;
    const [dr, dc] = this.toDisplay(legacy.row, legacy.col);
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
      scaleX: 1.16,
      scaleY: 1.16,
      shadowScale: 1.25,
      shadowOpacity: 0.3,
      phase: 'MIDAIR',
      stepIndex: 0,
      totalSteps: 1,
      isHomeRelease: false,
      isEnteringHomeLane: false
    };
  });

  ngAfterViewInit(): void {
    this.measureBoard();
    if (typeof ResizeObserver !== 'undefined' && this.boardElementRef?.nativeElement) {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            this.boardBounds.set({ width, height });
          }
        }
      });
      this.resizeObserver.observe(this.boardElementRef.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  measureBoard(): void {
    const el = this.boardElementRef?.nativeElement;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.boardBounds.set({ width: rect.width, height: rect.height });
    }
  }

  getCellCenter(row: number, column: number): CellCenter {
    return this.tokenAnimation.getCellCenter(row, column, this.boardBounds());
  }

  toDisplay(engineRow: number, engineCol: number): [number, number] {
    const anchor = this.bottomLeftColor();
    switch (anchor) {
      case 'red':
        return [14 - engineCol, engineRow]; // 90deg CCW
      case 'green':
        return [14 - engineRow, 14 - engineCol]; // 180deg
      case 'yellow':
        return [engineCol, 14 - engineRow]; // 90deg CW
      case 'blue':
        return [engineRow, engineCol]; // 0deg
    }
  }

  colorHex(color: PlayerColor): string {
    const map: Record<PlayerColor, string> = {
      green: '#0f8c08',
      yellow: '#ffdf00',
      blue: '#1598eb',
      red: '#ef0808'
    };
    return map[color];
  }

  getPlayer(color: PlayerColor): Player | undefined {
    return this.engine().players.find(player => player.color === color);
  }

  isQuadrantCell(row: number, col: number): boolean {
    return (row < 6 || row > 8) && (col < 6 || col > 8);
  }

  isCenterCell(row: number, col: number): boolean {
    return row >= 6 && row <= 8 && col >= 6 && col <= 8;
  }

  cellClass(row: number, col: number): string {
    if (this.isQuadrantCell(row, col)) return 'cell-hidden';
    if (this.isCenterCell(row, col)) return 'cell-center';

    const classes: string[] = ['route'];
    const tl = this.topLeftColor();
    const tr = this.topRightColor();
    const br = this.bottomRightColor();
    const bl = this.bottomLeftColor();

    // Start squares in display space
    if (row === 6 && col === 1) classes.push(`start-${tl}`);
    if (row === 1 && col === 8) classes.push(`start-${tr}`);
    if (row === 8 && col === 13) classes.push(`start-${br}`);
    if (row === 13 && col === 6) classes.push(`start-${bl}`);

    // Home lanes in display space
    if (row === 7 && col >= 1 && col <= 5) classes.push(`lane-${tl}`);
    if (col === 7 && row >= 1 && row <= 5) classes.push(`lane-${tr}`);
    if (row === 7 && col >= 9 && col <= 13) classes.push(`lane-${br}`);
    if (col === 7 && row >= 9 && row <= 13) classes.push(`lane-${bl}`);

    return classes.join(' ');
  }

  isStarCell(row: number, col: number): boolean {
    return (
      (row === 8 && col === 2) ||
      (row === 2 && col === 6) ||
      (row === 6 && col === 12) ||
      (row === 12 && col === 8)
    );
  }

  entryArrowClass(row: number, col: number): string | null {
    if (row === 7 && col === 0) return `${this.topLeftColor()} arrow-dir-right`;
    if (row === 0 && col === 7) return `${this.topRightColor()} arrow-dir-down`;
    if (row === 7 && col === 14) return `${this.bottomRightColor()} arrow-dir-left`;
    if (row === 14 && col === 7) return `${this.bottomLeftColor()} arrow-dir-up`;
    return null;
  }

  yardTokenAt(color: PlayerColor, slotIndex: number): RenderToken | null {
    const player = this.getPlayer(color);
    if (!player) return null;
    if (player.tokens[slotIndex] >= 0) return null;
    if (this.isTokenInTransientAnimation(player.id, slotIndex)) return null;
    return {
      key: `${player.id}-${slotIndex}`,
      color: player.color,
      playerId: player.id,
      token: slotIndex,
      position: -1
    };
  }

  tokensAt(displayRow: number, displayCol: number): RenderToken[] {
    if (this.isQuadrantCell(displayRow, displayCol)) return [];
    const result: RenderToken[] = [];
    for (const player of this.engine().players) {
      player.tokens.forEach((position, token) => {
        if (position < 0) return;
        if (this.isTokenInTransientAnimation(player.id, token)) return;
        const engineCoord = this.engine().getCoordinate(player.color, position);
        if (!engineCoord) return;
        const [dr, dc] = this.toDisplay(engineCoord[0], engineCoord[1]);
        if (dr === displayRow && dc === displayCol) {
          result.push({
            key: `${player.id}-${token}`,
            color: player.color,
            playerId: player.id,
            token,
            position
          });
        }
      });
    }
    return result;
  }

  tokenStateFor(token: RenderToken, stackCount: number): TokenVisualState {
    if (this.coordinator.selectedTokenIndex() === token.token && token.playerId === this.engine().currentPlayer.id) {
      return 'SELECTED';
    }
    if (this.isCurrentToken(token.playerId, token.token)) {
      return 'SELECTABLE';
    }
    if (token.position < 0) return 'HOME';
    if (token.position === 57) return 'FINISHED';
    if (token.position >= 52) return 'ENTERING_HOME';
    if (stackCount > 1) return 'STACKED';
    return 'IDLE';
  }

  motionVisualState(motion: ActiveTokenMotion): TokenVisualState {
    if (motion.phase === 'LANDING' || motion.phase === 'SETTLING') return 'LANDING';
    if (motion.isEnteringHomeLane) return 'ENTERING_HOME';
    return 'JUMPING';
  }

  selectableTokens(row: number, col: number) {
    const currentPlayer = this.engine().currentPlayer;
    if (!currentPlayer || currentPlayer.type !== 'human' || this.engine().phase !== 'SELECTING_TOKEN') {
      return [];
    }
    return this.tokensAt(row, col).filter(
      token => token.playerId === currentPlayer.id && this.validTokens().includes(token.token)
    );
  }

  isCurrentToken(playerId: number, token: number): boolean {
    const currentPlayer = this.engine().currentPlayer;
    return (
      !!currentPlayer &&
      currentPlayer.type === 'human' &&
      this.engine().phase === 'SELECTING_TOKEN' &&
      playerId === currentPlayer.id &&
      this.validTokens().includes(token)
    );
  }

  yardSlotLabel(color: PlayerColor, slotIndex: number, token: RenderToken | null): string {
    if (!token) return `${color} yard slot ${slotIndex + 1}, empty`;
    const legal = this.isCurrentToken(token.playerId, token.token) ? ', legal move' : '';
    return `${color} token ${slotIndex + 1} in yard${legal}`;
  }

  cellLabel(row: number, col: number): string {
    const tokens = this.tokensAt(row, col);
    if (tokens.length) {
      return tokens
        .map(token => `${token.color} token ${token.token + 1}${this.isCurrentToken(token.playerId, token.token) ? ', legal move' : ''}`)
        .join(', ');
    }
    if (this.isStarCell(row, col)) return 'Safe star square';
    return `Board square ${row + 1}, ${col + 1}`;
  }

  selectCell(row: number, col: number) {
    const selectable = this.selectableTokens(row, col);
    if (selectable.length >= 1) this.tokenSelect.emit(selectable[0].token);
  }

  selectYardToken(token: RenderToken | null) {
    if (token && this.isCurrentToken(token.playerId, token.token)) {
      this.tokenSelect.emit(token.token);
    }
  }

  canRoll(player: Player): boolean {
    return this.engine().currentPlayer?.id === player.id
      && this.engine().phase === 'WAITING_FOR_ROLL'
      && player.type === 'human'
      && !this.rolling();
  }

  diceValueForPlayer(playerId: number): number {
    return this.diceResults()[playerId] ?? 1;
  }

  isRolling(): boolean {
    return this.rolling();
  }

  private isTokenInTransientAnimation(playerId: number, tokenIndex: number): boolean {
    const hop = this.activeHopMotion();
    if (hop && hop.playerId === playerId && hop.tokenIndex === tokenIndex) return true;
    return this.tokenAnimation
      .capturedMotions()
      .some(c => c.playerId === playerId && c.tokenIndex === tokenIndex);
  }

  private colorAtClockwiseOffset(offset: number): PlayerColor {
    const baseIndex = CLOCKWISE_COLORS.indexOf(this.bottomLeftColor());
    const idx = (Math.max(0, baseIndex) + offset) % 4;
    return CLOCKWISE_COLORS[idx];
  }
}
