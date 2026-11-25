import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { PlayerColor } from '../../core/models/game.models';

@Component({
  selector: 'app-board-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="cell"
      [class]="cellClasses()"
      [class.can-select]="canSelect()"
      [disabled]="!canSelect()"
      [attr.aria-label]="ariaLabel()"
      (click)="cellClick.emit()">

      @if (isStar()) {
        <svg class="cell-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <polygon
            points="12,2.2 14.9,8.3 21.6,9.1 16.6,13.7 17.9,20.3 12,17 6.1,20.3 7.4,13.7 2.4,9.1 9.1,8.3"
            fill="#ffffff"
            stroke="#1f2937"
            stroke-width="1.45"
            stroke-linejoin="round"/>
        </svg>
      }

      @if (entryArrowColor(); as arrowColor) {
        <svg class="entry-arrow" [class]="'arrow-' + arrowColor" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M4 12 H19 M13.5 6.5 L19.5 12 L13.5 17.5"
            fill="none"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"/>
        </svg>
      }

      <ng-content />
    </button>
  `,
  styles: [`
    :host {
      display: contents;
    }
    .cell {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      min-height: 0;
      padding: 0;
      border: 0;
      box-shadow: inset 0 0 0 0.5px #262626;
      border-radius: 0;
      background: #ffffff;
      cursor: default;
      overflow: visible;
    }
    .cell:disabled {
      opacity: 1;
      color: inherit;
    }
    .cell.cell-hidden {
      visibility: hidden;
      pointer-events: none;
      box-shadow: none;
    }
    .cell.cell-center {
      background: transparent;
      box-shadow: none;
      z-index: 3;
    }
    .cell.route {
      background: #ffffff;
    }
    .cell.lane-green,
    .cell.start-green {
      background: #0f8c08;
    }
    .cell.lane-yellow,
    .cell.start-yellow {
      background: #ffdf00;
    }
    .cell.lane-blue,
    .cell.start-blue {
      background: #1598eb;
    }
    .cell.lane-red,
    .cell.start-red {
      background: #ef0808;
    }
    .cell.can-select {
      cursor: pointer;
      z-index: 6;
    }
    .cell-star {
      width: 76%;
      height: 76%;
      display: block;
      pointer-events: none;
    }
    .entry-arrow {
      width: 72%;
      height: 72%;
      display: block;
      pointer-events: none;
    }
    .arrow-dir-right { transform: rotate(0deg); }
    .arrow-dir-down  { transform: rotate(90deg); }
    .arrow-dir-left  { transform: rotate(180deg); }
    .arrow-dir-up    { transform: rotate(-90deg); }

    .arrow-green  { color: #0f8c08; }
    .arrow-yellow { color: #e6be00; }
    .arrow-blue   { color: #1598eb; }
    .arrow-red    { color: #ef0808; }
  `]
})
export class BoardCellComponent {
  cellClasses = input('');
  isStar = input(false);
  entryArrowColor = input<string | null>(null);
  canSelect = input(false);
  ariaLabel = input('');
  cellClick = output<void>();
}
