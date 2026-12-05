import type { RulesetVersion } from '../../core/engine/board-routes';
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
  getHomeEntryDisplayCells,
  isDisplayCenterCell,
  isDisplayQuadrantCell,
  isDisplaySafeCell,
  isDisplayStarCell,
  isDisplayStartSafeCell,
  toDisplayCoord
} from '../../core/engine/board-geometry';
import { GameEngine, SAFE_SQUARES } from '../../core/engine/game-engine';
import {
  BoardBounds,
  CellCenter,
  TokenVisualState
} from '../../core/models/animation.models';
import { Difficulty, Player, PlayerColor } from '../../core/models/game.models';
import {
  PlayerRankDescriptor,
  resolvePlayerRankDescriptor
} from '../../core/models/rank-emblem.models';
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
  readonly isSafeStart: boolean;
  readonly entryArrowColor: string | null;
  readonly defaultAriaLabel: string;
}

interface MemoizedCellRenderState {
  readonly tokens: readonly RenderToken[];
  readonly selectableTokens: readonly RenderToken[];
  readonly canSelect: boolean;
  readonly ariaLabel: string;
}

export interface LegalMoveOption {
  readonly tokenIndex: number;
  readonly shortLabel: string;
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
            [finishedCount]="topLeftPlayer.finished"
            [capturedCount]="topLeftPlayer.captured"
            [rankDescriptor]="yardRankForPlayer(topLeftPlayer)"
            [active]="engine().currentPlayer.id === topLeftPlayer.id"
            [diceValue]="diceValueForPlayer(topLeftPlayer.id)"
            [canRoll]="canRoll(topLeftPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === topLeftPlayer.id"
            [difficulty]="difficulty()"
            [enginePhase]="engine().phase"
            [animatingMove]="animatingMove()"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer slot-top-left" aria-hidden="true"></span>
        }

        @if (getPlayer(topRightColor()); as topRightPlayer) {
          <app-player-panel
            [class]="'panel-' + topRightColor() + ' slot-top-right'"
            side="right"
            [class.active]="engine().currentPlayer.id === topRightPlayer.id"
            [player]="topRightPlayer"
            [finishedCount]="topRightPlayer.finished"
            [capturedCount]="topRightPlayer.captured"
            [rankDescriptor]="yardRankForPlayer(topRightPlayer)"
            [active]="engine().currentPlayer.id === topRightPlayer.id"
            [diceValue]="diceValueForPlayer(topRightPlayer.id)"
            [canRoll]="canRoll(topRightPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === topRightPlayer.id"
            [difficulty]="difficulty()"
            [enginePhase]="engine().phase"
            [animatingMove]="animatingMove()"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer slot-top-right" aria-hidden="true"></span>
        }
      </div>

      <div
        #boardEl
        class="board"
        role="group"
        aria-label="Traditional 15 by 15 Ludo board">
        @let cellMap = cellRenderMap();
        @for (cell of staticCells(); track cell.key) {
          @let cellState = cellMap.get(cell.coordKey);
          <app-board-cell
            [cellClasses]="cell.cellClasses"
            [isStar]="cell.isStar"
            [isSafeStart]="cell.isSafeStart"
            [entryArrowColor]="cell.entryArrowColor"
            [canSelect]="cellState ? cellState.canSelect : false"
            [ariaLabel]="cellState ? cellState.ariaLabel : cell.defaultAriaLabel"
            (cellClick)="selectCell(cell.row, cell.col)">
            @if (cellState) {
              @for (token of cellState.tokens; track token.key; let index = $index) {
                <app-token
                  [color]="token.color"
                  [tokenNumber]="token.token + 1"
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
          @let quadPlayer = getPlayer(quad.color);
          @let isInactiveQuad = !quadPlayer || quadPlayer.status === 'forfeited';
          <div
            class="quadrant"
            [class]="'quadrant-' + quad.color + ' pos-' + quad.slot"
            [class.quadrant-inactive]="isInactiveQuad"
            [attr.data-seat-inactive]="isInactiveQuad ? 'true' : null">
            @if (quad.slot === 'top-left' || quad.slot === 'top-right') {
              <div class="quadrant-label label-top">
                @if (quadPlayer; as player) {
                  <span>{{ player.name }}</span>
                }
              </div>
            }

            @if (yardRankFor(quad.color); as rankEmblem) {
              <div
                class="yard-box yard-rank-emblem"
                [class]="'yard-emblem-' + rankEmblem.status.toLowerCase()"
                role="img"
                [attr.aria-label]="rankEmblem.ariaDescription">
                @if (rankEmblem.crownSrc; as crown) {
                  <img [src]="crown" alt="" class="yard-emblem-crown" aria-hidden="true" />
                }
                <img [src]="rankEmblem.iconSrc" alt="" class="yard-emblem-icon" aria-hidden="true" />
                <span class="yard-emblem-rank">#{{ rankEmblem.rank }}</span>
                <strong class="yard-emblem-label">{{ rankEmblem.yardLabel }}</strong>
                <span class="yard-emblem-sub">{{ rankEmblem.yardSubLabel }}</span>
              </div>
            } @else {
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
                        [tokenNumber]="yardToken.token + 1"
                        [state]="tokenStateFor(yardToken, 1)"
                        [inYard]="true"
                        [zIndex]="isCurrentToken(yardToken.playerId, yardToken.token) ? 7 : 5" />
                    }
                  </button>
                }
              </div>
            }

            @if (quad.slot === 'bottom-left' || quad.slot === 'bottom-right') {
              <div class="quadrant-label label-bottom">
                @if (getPlayer(quad.color); as player) {
                  <span>{{ player.name }}</span>
                }
              </div>
            }
          </div>
        }

        <div class="center-home" aria-label="Home finish zone">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <polygon points="0,0 50,50 0,100" [attr.fill]="colorHex(topLeftColor())" stroke="#0F172A" stroke-width="1.6"/>
            <polygon points="0,0 100,0 50,50" [attr.fill]="colorHex(topRightColor())" stroke="#0F172A" stroke-width="1.6"/>
            <polygon points="100,0 100,100 50,50" [attr.fill]="colorHex(bottomRightColor())" stroke="#0F172A" stroke-width="1.6"/>
            <polygon points="0,100 100,100 50,50" [attr.fill]="colorHex(bottomLeftColor())" stroke="#0F172A" stroke-width="1.6"/>
            <circle cx="50" cy="50" r="14" fill="#0C1528" stroke="#F3C56C" stroke-width="2.2"/>
            <polygon points="50,40 52.8,46.4 59.8,47 54.4,51.6 56,58.4 50,54.8 44,58.4 45.6,51.6 40.2,47 47.2,46.4" fill="#F3C56C"/>
            <rect x="0.8" y="0.8" width="98.4" height="98.4" fill="none" stroke="#0F172A" stroke-width="1.6"/>
          </svg>
          @if (finishedCountFor(topLeftColor()) > 0) {
            <span class="home-finished-badge pos-home-left" aria-hidden="true">{{ finishedCountFor(topLeftColor()) }}★</span>
          }
          @if (finishedCountFor(topRightColor()) > 0) {
            <span class="home-finished-badge pos-home-top" aria-hidden="true">{{ finishedCountFor(topRightColor()) }}★</span>
          }
          @if (finishedCountFor(bottomRightColor()) > 0) {
            <span class="home-finished-badge pos-home-right" aria-hidden="true">{{ finishedCountFor(bottomRightColor()) }}★</span>
          }
          @if (finishedCountFor(bottomLeftColor()) > 0) {
            <span class="home-finished-badge pos-home-bottom" aria-hidden="true">{{ finishedCountFor(bottomLeftColor()) }}★</span>
          }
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
            [finishedCount]="bottomLeftPlayer.finished"
            [capturedCount]="bottomLeftPlayer.captured"
            [rankDescriptor]="yardRankForPlayer(bottomLeftPlayer)"
            [active]="engine().currentPlayer.id === bottomLeftPlayer.id"
            [diceValue]="diceValueForPlayer(bottomLeftPlayer.id)"
            [canRoll]="canRoll(bottomLeftPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === bottomLeftPlayer.id"
            [difficulty]="difficulty()"
            [enginePhase]="engine().phase"
            [animatingMove]="animatingMove()"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer slot-bottom-left" aria-hidden="true"></span>
        }

        @if (getPlayer(bottomRightColor()); as bottomRightPlayer) {
          <app-player-panel
            [class]="'panel-' + bottomRightColor() + ' slot-bottom-right'"
            side="right"
            [class.active]="engine().currentPlayer.id === bottomRightPlayer.id"
            [player]="bottomRightPlayer"
            [finishedCount]="bottomRightPlayer.finished"
            [capturedCount]="bottomRightPlayer.captured"
            [rankDescriptor]="yardRankForPlayer(bottomRightPlayer)"
            [active]="engine().currentPlayer.id === bottomRightPlayer.id"
            [diceValue]="diceValueForPlayer(bottomRightPlayer.id)"
            [canRoll]="canRoll(bottomRightPlayer)"
            [rolling]="isRolling() && engine().currentPlayer.id === bottomRightPlayer.id"
            [difficulty]="difficulty()"
            [enginePhase]="engine().phase"
            [animatingMove]="animatingMove()"
            (roll)="rollRequest.emit($event)" />
        } @else {
          <span class="pod-spacer slot-bottom-right" aria-hidden="true"></span>
        }
      </div>

      <div class="move-choices-slot" aria-live="polite">
        @if (legalMoveOptions().length >= 1) {
          <div class="move-choices" role="group" aria-label="Choose a legal token to move">
            @for (option of legalMoveOptions(); track option.tokenIndex) {
              <button
                type="button"
                class="move-choice"
                [attr.aria-label]="option.ariaLabel"
                (click)="tokenSelect.emit(option.tokenIndex)">
                <span [class]="'choice-dot dot-' + engine().currentPlayer.color"></span>
                {{ option.shortLabel }}
              </button>
            }
          </div>
        }
      </div>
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
  ruleset = input<RulesetVersion>();
  rolling = input(false);
  animatingMove = input(false);
  difficulty = input<Difficulty>('medium');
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
   * Memoized 225-cell static board geometry (`P04.6` / `REC-026`, reconciled for `REC-017` & `REC-030`).
   * Recomputed ONLY when board orientation (`bottomLeftColor`) changes — 0 work per turn or per frame.
   */
  readonly staticCells = computed<readonly StaticBoardCellDescriptor[]>(() => {
    const tl = this.topLeftColor();
    const tr = this.topRightColor();
    const br = this.bottomRightColor();
    const bl = this.bottomLeftColor();
    const homeEntries = getHomeEntryDisplayCells(bl, this.ruleset() ?? this.engine().ruleset);

    return Array.from({ length: 225 }, (_, key) => {
      const row = Math.floor(key / 15);
      const col = key % 15;
      const isStar = isDisplayStarCell(row, col);
      const isSafeStart = isDisplayStartSafeCell(row, col);

      let startColor: PlayerColor | null = null;
      let cellClasses: string;
      if (isDisplayQuadrantCell(row, col)) {
        cellClasses = 'cell-hidden';
      } else if (isDisplayCenterCell(row, col)) {
        cellClasses = 'cell-center';
      } else {
        const classes = ['route'];
        if (row === 6 && col === 1) {
          classes.push(`start-${tl}`);
          startColor = tl;
        }
        if (row === 1 && col === 8) {
          classes.push(`start-${tr}`);
          startColor = tr;
        }
        if (row === 8 && col === 13) {
          classes.push(`start-${br}`);
          startColor = br;
        }
        if (row === 13 && col === 6) {
          classes.push(`start-${bl}`);
          startColor = bl;
        }
        if (row === 7 && col >= 1 && col <= 5) classes.push(`lane-${tl}`);
        if (col === 7 && row >= 1 && row <= 5) classes.push(`lane-${tr}`);
        if (row === 7 && col >= 9 && col <= 13) classes.push(`lane-${br}`);
        if (col === 7 && row >= 9 && row <= 13) classes.push(`lane-${bl}`);
        cellClasses = classes.join(' ');
      }

      const entryMatch = homeEntries.find(e => e.row === row && e.col === col) ?? null;
      const entryArrowColor = entryMatch ? `${entryMatch.color} ${entryMatch.directionClass}` : null;

      let defaultAriaLabel = `Board square ${row + 1}, ${col + 1}`;
      if (isStar) {
        defaultAriaLabel = 'Safe star square';
      } else if (isSafeStart && startColor) {
        defaultAriaLabel = `Safe ${startColor} start square`;
      } else if (entryMatch) {
        defaultAriaLabel = `Home-lane entry square for ${entryMatch.color}`;
      }

      return {
        key,
        coordKey: `${row},${col}`,
        row,
        col,
        cellClasses,
        isStar,
        isSafeStart,
        entryArrowColor,
        defaultAriaLabel
      };
    });
  });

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
      if (player.status === 'forfeited') continue;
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
      if (tokens.length > 1) {
        tokens.sort((a, b) => a.playerId - b.playerId || a.token - b.token);
      }
      const [drStr, dcStr] = coordKey.split(',');
      const safePrefix = isDisplaySafeCell(Number(drStr), Number(dcStr)) ? 'Safe square: ' : '';
      const selectable = isHumanSelecting
        ? tokens.filter(t => t.playerId === currentPlayer.id && valid.includes(t.token))
        : [];
      const ariaLabel =
        safePrefix +
        tokens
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

  /**
   * Dedicated keyboard- and touch-accessible legal-token action descriptors (`P05.10 §2` & `REC-027`).
   * Rendered for ALL human `SELECTING_TOKEN` states (`validTokens().length >= 1`) so small-cell viewports
   * (`<24px`) and keyboard/screen-reader users always have descriptive `>=40px` action buttons.
   */
  readonly legalMoveOptions = computed<readonly LegalMoveOption[]>(() => {
    this.revision();
    const eng = this.engine();
    const player = eng.currentPlayer;
    const valid = this.validTokens();
    const dice = eng.dice;
    if (!player || player.type !== 'human' || eng.phase !== 'SELECTING_TOKEN' || !dice || valid.length === 0) {
      return [];
    }

    return valid.map(tokenIndex => {
      const fromPos = player.tokens[tokenIndex];
      const nextPos = fromPos < 0 ? 0 : fromPos + dice;
      const captures = eng.previewCaptures(tokenIndex, dice, player);
      const nextCoord = eng.getCoordinate(player.color, nextPos);
      const landsSafe =
        nextPos < eng.route.homeStart && nextCoord !== null && SAFE_SQUARES.has(`${nextCoord[0]},${nextCoord[1]}`);

      let shortTag = `Step +${dice}`;
      let detailDesc = `advance ${dice} step${dice > 1 ? 's' : ''} to square ${nextPos}`;
      if (fromPos < 0) {
        shortTag = 'Exit Yard ★';
        detailDesc = 'release from yard onto protected start square';
      } else if (nextPos === eng.route.finish) {
        shortTag = 'Finish Home!';
        detailDesc = 'enter final Home triangle and finish token';
      } else if (captures.length > 0) {
        shortTag = 'Capture!';
        detailDesc = `capture ${captures.length} opponent token${captures.length > 1 ? 's' : ''} and earn bonus roll`;
      } else if (nextPos >= eng.route.homeStart) {
        shortTag = 'Home Lane';
        detailDesc = `advance into protected ${player.color} home lane`;
      } else if (landsSafe) {
        shortTag = 'Safe ★';
        detailDesc = 'land on a protected safe square';
      }

      return {
        tokenIndex,
        shortLabel: `Token ${tokenIndex + 1} · ${shortTag}`,
        ariaLabel: `Move ${player.name} Token ${tokenIndex + 1}: ${detailDesc}`
      };
    });
  });

  ngAfterViewInit(): void {
    this.measureBoard();
    if (typeof ResizeObserver !== 'undefined' && this.boardElementRef?.nativeElement) {
      this.resizeObserver = new ResizeObserver(entries => {
        const last = entries[entries.length - 1];
        if (!last) return;
        const { width, height } = last.contentRect;
        if (width <= 0 || height <= 0) return;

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

  yardRankForPlayer(player: Player | undefined): PlayerRankDescriptor | null {
    this.revision();
    const eng = this.engine();
    return resolvePlayerRankDescriptor(
      player,
      eng.ranking,
      eng.phase === 'GAME_OVER',
      eng.players.length
    );
  }

  yardRankFor(color: PlayerColor): PlayerRankDescriptor | null {
    return this.yardRankForPlayer(this.getPlayer(color));
  }

  finishedCountFor(color: PlayerColor): number {
    this.revision();
    return this.getPlayer(color)?.finished ?? 0;
  }

  yardTokenAt(color: PlayerColor, slotIndex: number): RenderToken | null {
    const player = this.getPlayer(color);
    if (!player || player.status === 'forfeited' || player.tokens[slotIndex] >= 0) return null;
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
    const descriptor = this.staticCells()[row * 15 + col];
    return descriptor ? descriptor.defaultAriaLabel : `Board square ${row + 1}, ${col + 1}`;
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
    if (token.position === this.engine().route.finish) return 'FINISHED';
    if (token.position >= this.engine().route.homeStart) return 'ENTERING_HOME';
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
    const legal = this.isCurrentToken(token.playerId, token.token)
      ? ', legal move — release onto safe start square'
      : '';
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
      player.status !== 'forfeited' &&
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
