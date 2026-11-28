import { AfterViewInit, Directive, ElementRef, OnDestroy, inject, input, output } from '@angular/core';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

/**
 * Lightweight reusable accessible modal dialog controller (`P05.8`, `P05.10` / `REC-019`).
 * Provides initial focus entry, cyclic `Tab`/`Shift+Tab` containment, `Escape` dismissal,
 * background `aria-hidden` isolation, and deterministic focus restoration on close.
 */
@Directive({
  selector: '[appAccessibleDialog]'
})
export class AccessibleDialogDirective implements AfterViewInit, OnDestroy {
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly canEscapeDismiss = input<boolean>(true);
  readonly requestClose = output<void>();

  private previouslyFocused: HTMLElement | null = null;
  private hiddenSiblings: { el: Element; prevAriaHidden: string | null }[] = [];

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      if (this.canEscapeDismiss()) {
        event.preventDefault();
        event.stopPropagation();
        this.requestClose.emit();
      }
      return;
    }

    if (event.key === 'Tab') {
      this.containTabFocus(event);
    }
  };

  ngAfterViewInit(): void {
    if (typeof document === 'undefined') return;
    const dialogEl = this.hostRef.nativeElement;

    const active = document.activeElement;
    if (active instanceof HTMLElement && !dialogEl.contains(active)) {
      this.previouslyFocused = active;
    }

    this.isolateBackgroundFromScreenReaders(dialogEl);
    document.addEventListener('keydown', this.onKeyDown, true);
    this.moveInitialFocus(dialogEl);
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.onKeyDown, true);
    }
    this.restoreBackgroundScreenReaderVisibility();

    const target = this.previouslyFocused;
    this.previouslyFocused = null;
    if (target && typeof document !== 'undefined' && document.contains(target)) {
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
    }
  }

  private moveInitialFocus(dialogEl: HTMLElement): void {
    const preferred =
      dialogEl.querySelector<HTMLElement>('[data-dialog-autofocus]:not([disabled])') ??
      this.getFocusableElements(dialogEl)[0];

    if (preferred) {
      try {
        preferred.focus({ preventScroll: true });
      } catch {
        preferred.focus();
      }
      return;
    }

    if (!dialogEl.hasAttribute('tabindex')) {
      dialogEl.setAttribute('tabindex', '-1');
    }
    try {
      dialogEl.focus({ preventScroll: true });
    } catch {
      dialogEl.focus();
    }
  }

  private containTabFocus(event: KeyboardEvent): void {
    const dialogEl = this.hostRef.nativeElement;
    const focusables = this.getFocusableElements(dialogEl);
    if (focusables.length === 0) {
      event.preventDefault();
      dialogEl.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const isInside = active instanceof HTMLElement && dialogEl.contains(active);

    if (event.shiftKey) {
      if (!isInside || active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (!isInside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private getFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      el => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
    );
  }

  private isolateBackgroundFromScreenReaders(dialogEl: HTMLElement): void {
    const appShell = dialogEl.closest('.app-shell');
    if (!appShell) return;
    for (const child of Array.from(appShell.children)) {
      if (child.contains(dialogEl)) continue;
      this.hiddenSiblings.push({
        el: child,
        prevAriaHidden: child.getAttribute('aria-hidden')
      });
      child.setAttribute('aria-hidden', 'true');
    }
  }

  private restoreBackgroundScreenReaderVisibility(): void {
    for (const { el, prevAriaHidden } of this.hiddenSiblings) {
      if (prevAriaHidden === null) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', prevAriaHidden);
      }
    }
    this.hiddenSiblings = [];
  }
}
