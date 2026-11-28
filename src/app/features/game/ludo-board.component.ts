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
import {
  COLOR_HEX,
  getColorAtClockwiseOffset,
  isDisplayCenterCell,
  isDisplayQuadrantCell,
  isDisplayStarCell,
  toDisplayCoord
} from '../../core/engine/board-geometry';
import { GameEngine } from '../../core/engine/game-engine';
import {
  BoardBounds,
  CellCenter,
  TokenVisualState
} from '../../core/models/animation.models';
import { Player, PlayerColor } from '../../core/models/game.models';
import { AnimationCoordinatorService } from '../../core/services/animation-coordinator.service';
import { TokenAnimationService } from '../../core/services/token-animation.service';
import { ActiveMotionOverlayComponent, LegacyMovingToken } from './active-motion-overlay.component';
import { BoardCellComponent } from './board-cell.component';
import { PlayerPanelComponent } from './player-panel.component';
import { TokenComponent } from './token.component';

interface RenderToken {
  readonly key: string;
  readonly color: PlayerColor;
  readonly playerId: number;
  readonly token: number;
  readonly position: number;
}

interface StaticBoardCellDescriptor {
  readonly key: number;
  readonly coordKey: string;
  readonly row: number;
  readonly col: number;
  readonly cellClasses: string;
  readonly isStar: boolean;
  readonly entryArrowColor: string | null;
  readonly defaultAriaLabel: string;
}

interface MemoizedCellRenderState {
  readonly tokens: readonly RenderToken[];
  readonly selectableTokens: readonly RenderToken[];
  readonly canSelect: boolean;
  readonly ariaLabel: string;
}

const EMPTY_CELL_STATE: MemoizedCellRenderState = {
  tokens: [],
  selectableTokens: [],
  canSelect: false,
  ariaLabel: ''
};

@Component({
  selector: 'app-ludo-board',
  imports: [
    PlayerPanelComponent,
    BoardCellComponent,
    TokenComponent,
    ActiveMotionOverlayComponent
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
        @let cellMap = cellRenderMap();
        @for (cell of staticCells(); track cell.key) {
          @let cellState = cellMap.get(cell.coordKey);
          <app-board-cell
            [cellClasses]="cell.cellClasses"
            [isStar]="cell.isStar"
            [entryArrowColor]="cell.entryArrowColor"
            [canSelect]="cellState ? cellState.canSelect : false"
            [ariaLabel]="cellState ? cellState.ariaLabel : cell.defaultAriaLabel"
            (cellClick)="selectCell(cell.row, cell.col)">
            @if (cellState) {
              @for (token of cellState.tokens; track token.key; let index = $index) {
                <app-token
                  [color]="token.color"
                  [state]="tokenStateFor(token, cellState.tokens.length)"
                  [inYard]="false"
                  [stackIndex]="index"
                  [stackCount]="cellState.tokens.length"
                  [zIndex]="isCurrentToken(token.playerId, token.token) ? 7 : 5 + index" />
              }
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
              @for (slotIndex of yardIndices; track slotIndex) {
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

        <!-- Isolated OnPush high-frequency overlay: 0 board CD during 60/144Hz token/capture motion (REC-026) -->
        <app-active-motion-overlay
          [bottomLeftColor]="bottomLeftColor()"
          [movingToken]="movingToken()" />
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
  readonly coordinator = inject(AnimationCoordinatorService);

  @ViewChild('boardEl') boardElementRef?: ElementRef<HTMLElement>;

  engine = input.required<GameEngine>();
  validTokens = input<number[]>([]);
  revision = input(0);
  rolling = input(false);
  diceResults = input<Record<number, number>>({});
  movingToken = input<LegacyMovingToken | null>(null);
  rollRequest = output<number>();
  tokenSelect = output<number>();

  readonly boardBounds = signal<BoardBounds>({ width: 540, height: 540 });
  readonly yardIndices = [0, 1, 2, 3] as const;

  /** Diagnostic counter tracking how many times `cellRenderMap` recomputed (verifies `REC-026` closure). */
  cellMapComputations = 0;

  private resizeObserver: ResizeObserver | null = null;
  private pendingResizeRaf: number | null = null;

  readonly bottomLeftColor = computed<PlayerColor>(() => {
    this.revision();
    return this.engine().players[0]?.color ?? 'red';
  });

  readonly topLeftColor = computed<PlayerColor>(() => getColorAtClockwiseOffset(this.bottomLeftColor(), 1));
  readonly topRightColor = computed<PlayerColor>(() => getColorAtClockwiseOffset(this.bottomLeftColor(), 2));
  readonly bottomRightColor = computed<PlayerColor>(() => getColorAtClockwiseOffset(this.bottomLeftColor(), 3));

  readonly quadrantSlots = computed(() => [
    { slot: 'top-left' as const, color: this.topLeftColor() },
    { slot: 'top-right' as const, color: this.topRightColor() },
    { slot: 'bottom-left' as const, color: this.bottomLeftColor() },
    { slot: 'bottom-right' as const, color: this.bottomRightColor() }
  ]);

  /**
   * Memoized 225-cell static board geometry (`P04.6` / `REC-026`).
   * Recomputed ONLY when board orientation (`bottomLeftColor`) changes — 0 work per turn or per frame.
   */
  readonly staticCells = computed<readonly StaticBoardCellDescriptor[]>(() => {
    const tl = this.topLeftColor();
    const tr = this.topRightColor();
    const br = this.bottomRightColor();
    const bl = this.bottomLeftColor();

    return Array.from({ length: 225 }, (_, key) => {
      const row = Math.floor(key / 15);
      const col = key % 15;
      const isStar = isDisplayStarCell(row, col);

      let cellClasses: string;
      if (isDisplayQuadrantCell(row, col)) {
        cellClasses = 'cell-hidden';
      } else if (isDisplayCenterCell(row, col)) {
        cellClasses = 'cell-center';
      } else {
        const classes = ['route'];
        if (row === 6 && col === 1) classes.push(`start-${tl}`);
        if (row === 1 && col === 8) classes.push(`start-${tr}`);
        if (row === 8 && col === 13) classes.push(`start-${br}`);
        if (row === 13 && col === 6) classes.push(`start-${bl}`);
        if (row === 7 && col >= 1 && col <= 5) classes.push(`lane-${tl}`);
        if (col === 7 && row >= 1 && row <= 5) classes.push(`lane-${tr}`);
        if (row === 7 && col >= 9 && col <= 13) classes.push(`lane-${br}`);
        if (col === 7 && row >= 9 && row <= 13) classes.push(`lane-${bl}`);
        cellClasses = classes.join(' ');
      }

      let entryArrowColor: string | null = null;
      if (row === 7 && col === 0) entryArrowColor = `${tl} arrow-dir-right`;
      else if (row === 0 && col === 7) entryArrowColor = `${tr} arrow-dir-down`;
      else if (row === 7 && col === 14) entryArrowColor = `${br} arrow-dir-left`;
      else if (row === 14 && col === 7) entryArrowColor = `${bl} arrow-dir-up`;

      return {
        key,
        coordKey: `${row},${col}`,
        row,
        col,
        cellClasses,
        isStar,
        entryArrowColor,
        defaultAriaLabel: isStar ? 'Safe star square' : `Board square ${row + 1}, ${col + 1}`
      };
    });
  });

  /**
   * Single O(<=16) memoized lookup dictionary mapping occupied `row,col` -> tokens, selectability, and label (`REC-026`).
   * Depends strictly on logical `revision()`, `validTokens()`, and low-frequency transient start/end token keys —
   * NEVER on 60/144Hz `tokenAnimation.activeMotion()` interpolation frames!
   */
  readonly cellRenderMap = computed<ReadonlyMap<string, MemoizedCellRenderState>>(() => {
    this.revision();
    this.cellMapComputations++;

    const eng = this.engine();
    const anchor = this.bottomLeftColor();
    const valid = this.validTokens();
    const activeKey = this.tokenAnimation.activeTokenKey();
    const capturedKeys = this.tokenAnimation.capturedTokenKeys();
    const legacy = this.movingToken();
    const legacyKey = legacy ? `${legacy.playerId}-${legacy.token}` : null;
    const currentPlayer = eng.currentPlayer;
    const isHumanSelecting =
      !!currentPlayer && currentPlayer.type === 'human' && eng.phase === 'SELECTING_TOKEN';

    const grouped = new Map<string, RenderToken[]>();

    for (const player of eng.players) {
      for (let tokenIndex = 0; tokenIndex < player.tokens.length; tokenIndex++) {
        const position = player.tokens[tokenIndex];
        if (position < 0) continue;
        const key = `${player.id}-${tokenIndex}`;
        if (key === activeKey || key === legacyKey || capturedKeys.has(key)) continue;

        const engineCoord = eng.getCoordinate(player.color, position);
        if (!engineCoord) continue;
        const [dr, dc] = toDisplayCoord(anchor, engineCoord[0], engineCoord[1]);
        if (isDisplayQuadrantCell(dr, dc)) continue;

        const coordKey = `${dr},${dc}`;
        let list = grouped.get(coordKey);
        if (!list) {
          list = [];
          grouped.set(coordKey, list);
        }
        list.push({
          key,
          color: player.color,
          playerId: player.id,
          token: tokenIndex,
          position
        });
      }
    }

    const result = new Map<string, MemoizedCellRenderState>();
    for (const [coordKey, tokens] of grouped.entries()) {
      // Deterministic stack order: sort by playerId then token index so stacks never jump across frames (`P04.7`)
      if (tokens.length > 1) {
        tokens.sort((a, b) => a.playerId - b.playerId || a.token - b.token);
      }
      const selectable = isHumanSelecting
        ? tokens.filter(t => t.playerId === currentPlayer.id && valid.includes(t.token))
        : [];
      const ariaLabel = tokens
        .map(t => {
          const legal = isHumanSelecting && t.playerId === currentPlayer.id && valid.includes(t.token);
          return `${t.color} token ${t.token + 1}${legal ? ', legal move' : ''}`;
        })
        .join(', ');
      result.set(coordKey, {
        tokens,
        selectableTokens: selectable,
        canSelect: selectable.length > 0,
        ariaLabel
      });
    }

    return result;
  });

  ngAfterViewInit(): void {
    this.measureBoard();
    if (typeof ResizeObserver !== 'undefined' && this.boardElementRef?.nativeElement) {
      this.resizeObserver = new ResizeObserver(entries => {
        const last = entries[entries.length - 1];
        if (!last) return;
        const { width, height } = last.contentRect;
        if (width <= 0 || height <= 0) return;

        // Coalesce repeated resize notifications onto at most one frame update (`P04.6`)
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          if (this.pendingResizeRaf !== null) {
            window.cancelAnimationFrame(this.pendingResizeRaf);
          }
          this.pendingResizeRaf = window.requestAnimationFrame(() => {
            this.pendingResizeRaf = null;
            this.boardBounds.set({ width, height });
          });
        } else {
          this.boardBounds.set({ width, height });
        }
      });
      this.resizeObserver.observe(this.boardElementRef.nativeElement);
    }
  }

  ngOnDestroy(): void {
    if (this.pendingResizeRaf !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.pendingResizeRaf);
      this.pendingResizeRaf = null;
    }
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
    return toDisplayCoord(this.bottomLeftColor(), engineRow, engineCol);
  }

  colorHex(color: PlayerColor): string {
    return COLOR_HEX[color];
  }

  getPlayer(color: PlayerColor): Player | undefined {
    return this.engine().players.find(player => player.color === color);
  }

  yardTokenAt(color: PlayerColor, slotIndex: number): RenderToken | null {
    const player = this.getPlayer(color);
    if (!player || player.tokens[slotIndex] >= 0) return null;
    const key = `${player.id}-${slotIndex}`;
    if (this.isTransientHiddenKey(key)) return null;
    return {
      key,
      color: player.color,
      playerId: player.id,
      token: slotIndex,
      position: -1
    };
  }

  tokensAt(displayRow: number, displayCol: number): readonly RenderToken[] {
    return this.cellRenderMap().get(`${displayRow},${displayCol}`)?.tokens ?? EMPTY_CELL_STATE.tokens;
  }

  selectableTokens(row: number, col: number): readonly RenderToken[] {
    return (
      this.cellRenderMap().get(`${row},${col}`)?.selectableTokens ??
      EMPTY_CELL_STATE.selectableTokens
    );
  }

  cellLabel(row: number, col: number): string {
    const state = this.cellRenderMap().get(`${row},${col}`);
    if (state) return state.ariaLabel;
    return isDisplayStarCell(row, col) ? 'Safe star square' : `Board square ${row + 1}, ${col + 1}`;
  }

  tokenStateFor(token: RenderToken, stackCount: number): TokenVisualState {
    if (
      this.coordinator.selectedTokenIndex() === token.token &&
      token.playerId === this.engine().currentPlayer.id
    ) {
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

  selectCell(row: number, col: number): void {
    const selectable = this.selectableTokens(row, col);
    if (selectable.length >= 1) this.tokenSelect.emit(selectable[0].token);
  }

  selectYardToken(token: RenderToken | null): void {
    if (token && this.isCurrentToken(token.playerId, token.token)) {
      this.tokenSelect.emit(token.token);
    }
  }

  canRoll(player: Player): boolean {
    return (
      this.engine().currentPlayer?.id === player.id &&
      this.engine().phase === 'WAITING_FOR_ROLL' &&
      player.type === 'human' &&
      !this.rolling()
    );
  }

  diceValueForPlayer(playerId: number): number {
    return this.diceResults()[playerId] ?? 1;
  }

  isRolling(): boolean {
    return this.rolling();
  }

  private isTransientHiddenKey(key: string): boolean {
    if (this.tokenAnimation.activeTokenKey() === key) return true;
    const legacy = this.movingToken();
    if (legacy && `${legacy.playerId}-${legacy.token}` === key) return true;
    return this.tokenAnimation.capturedTokenKeys().has(key);
  }
}
