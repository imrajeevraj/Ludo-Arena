import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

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
            fill="#FEF3C7"
            stroke="#1E293B"
            stroke-width="1.5"
            stroke-linejoin="round"/>
        </svg>
      }

      @if (isSafeStart()) {
        <svg class="cell-safe-start" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M12 2.4 L20.4 6.1 V12.2 C20.4 17.5 16.8 21.1 12 22.8 C7.2 21.1 3.6 17.5 3.6 12.2 V6.1 L12 2.4 Z"
            fill="rgba(255,255,255,0.22)"
            stroke="rgba(255,255,255,0.92)"
            stroke-width="1.6"/>
          <polygon
            points="12,5.8 13.7,9.5 17.7,10 14.7,12.7 15.5,16.7 12,14.7 8.5,16.7 9.3,12.7 6.3,10 10.3,9.5"
            fill="#FFFFFF"
            stroke="#0F172A"
            stroke-width="0.9"
            stroke-linejoin="round"/>
        </svg>
      }

      @if (entryArrowColor(); as arrowColor) {
        <svg class="entry-arrow" [class]="'arrow-' + arrowColor" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M4.5 12 H18.5 M13 6.5 L19 12 L13 17.5"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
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
      box-shadow: inset 0 0 0 0.6px #334155;
      border-radius: 0;
      background: #F8FAFC;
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
      background: #F8FAFC;
    }
    .cell.lane-green,
    .cell.start-green {
      background: #15803D;
    }
    .cell.lane-yellow,
    .cell.start-yellow {
      background: #EAB308;
    }
    .cell.lane-blue,
    .cell.start-blue {
      background: #0284C7;
    }
    .cell.lane-red,
    .cell.start-red {
      background: #DC2626;
    }
    .cell.can-select {
      cursor: pointer;
      z-index: 6;
      box-shadow: inset 0 0 0 2px #FACC15, 0 0 8px rgba(250, 204, 21, 0.55);
    }
    .cell.can-select:focus-visible {
      outline: 3px solid #FDE047;
      outline-offset: -1px;
      z-index: 10;
    }
    .cell-star,
    .cell-safe-start {
      width: 74%;
      height: 74%;
      display: block;
      pointer-events: none;
    }
    .entry-arrow {
      width: 68%;
      height: 68%;
      display: block;
      pointer-events: none;
    }
    .arrow-dir-right      { transform: rotate(0deg); }
    .arrow-dir-down       { transform: rotate(90deg); }
    .arrow-dir-left       { transform: rotate(180deg); }
    .arrow-dir-up         { transform: rotate(-90deg); }
    .arrow-dir-down-right { transform: rotate(45deg); }
    .arrow-dir-down-left  { transform: rotate(135deg); }
    .arrow-dir-up-left    { transform: rotate(-135deg); }
    .arrow-dir-up-right   { transform: rotate(-45deg); }

    .arrow-green  { color: #15803D; }
    .arrow-yellow { color: #B45309; }
    .arrow-blue   { color: #0284C7; }
    .arrow-red    { color: #DC2626; }
  `]
})
export class BoardCellComponent {
  cellClasses = input('');
  isStar = input(false);
  isSafeStart = input(false);
  entryArrowColor = input<string | null>(null);
  canSelect = input(false);
  ariaLabel = input('');
  cellClick = output<void>();
}
