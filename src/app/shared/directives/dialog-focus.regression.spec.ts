import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app';
import { AccessibleDialogDirective } from './accessible-dialog.directive';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccessibleDialogDirective],
  template: `
    <div class="app-shell">
      <div class="sibling-keep" aria-hidden="false">Background</div>
      @if (open()) {
        <div class="wrapper">
          <div
            class="bare-dialog"
            role="dialog"
            appAccessibleDialog
            [canEscapeDismiss]="allowEsc"
            (requestClose)="open.set(false)">
            <p>Read-only notice without buttons</p>
          </div>
        </div>
      }
    </div>
  `
})
class BareDialogHostComponent {
  readonly open = signal(true);
  allowEsc = false;
}

describe('P05.8 & P05.10 — Accessible Modal Dialog Focus Containment, Escape & Restoration (REC-019)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App, BareDialogHostComponent] });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('moves initial focus into How to Play & Settings modals, traps Tab/Shift+Tab, hides background from SR, closes on Escape, and restores focus', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    const homeLinks = host.querySelectorAll<HTMLButtonElement>('.home-links button');
    const howToPlayTrigger = homeLinks[0];
    howToPlayTrigger.focus();
    expect(document.activeElement).toBe(howToPlayTrigger);

    howToPlayTrigger.click();
    fixture.detectChanges();
    expect(app.showRules).toBe(true);

    const dialog = host.querySelector<HTMLElement>('.settings-modal')!;
    const closeBtn = dialog.querySelector<HTMLButtonElement>('.modal-close')!;
    const homeSection = host.querySelector<HTMLElement>('.home-screen')!;

    expect(homeSection.getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement).toBe(closeBtn);

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escEvent);
    fixture.detectChanges();
    expect(app.showRules).toBe(false);
    expect(homeSection.getAttribute('aria-hidden')).toBeNull();
    expect(document.activeElement).toBe(howToPlayTrigger);

    const settingsTrigger = homeLinks[1];
    settingsTrigger.focus();
    settingsTrigger.click();
    fixture.detectChanges();
    expect(app.showSettings).toBe(true);

    const settingsModal = host.querySelector<HTMLElement>('.settings-modal')!;
    const focusables = Array.from(
      settingsModal.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled])')
    );
    expect(focusables.length).toBeGreaterThanOrEqual(5);
    expect(document.activeElement).toBe(focusables[0]);

    const shiftTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true
    });
    document.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusables[focusables.length - 1]);

    const forwardTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: false,
      bubbles: true,
      cancelable: true
    });
    document.dispatchEvent(forwardTab);
    expect(forwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusables[0]);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(app.showSettings).toBe(false);
    expect(document.activeElement).toBe(settingsTrigger);
  });

  it('traps focus and supports Escape dismissal on Replace-Save Confirmation, Session Discard Confirmation, Winner Celebration, and 0-button dialogs', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.engine.players[0].tokens = [4, -1, -1, -1];
    app.backHome();
    fixture.detectChanges();

    app.setup(0);
    fixture.detectChanges();
    const startBtn = host.querySelector<HTMLButtonElement>('.start-game-btn')!;
    startBtn.focus();
    startBtn.click();
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(app.showReplaceSaveConfirm).toBe(false);
    expect(document.activeElement).toBe(startBtn);

    app.backHome();
    fixture.detectChanges();
    const discardBtn = host.querySelector<HTMLButtonElement>('.discard-inline-btn')!;
    discardBtn.focus();
    discardBtn.click();
    fixture.detectChanges();
    expect(app.pendingConfirmAction).toBe('discard-save');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(app.pendingConfirmAction).toBeNull();

    app.resumeSavedMatch();
    app.engine.players[0].tokens = [57, 57, 57, 57];
    app.engine.players[0].finished = 4;
    app.engine.ranking = [1, 2];
    app.engine.phase = 'GAME_OVER';
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    expect(host.querySelector('.winner-card')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(app.winnerOverlayDismissed).toBe(true);
    host.querySelector<HTMLButtonElement>('.reopen-results-btn')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.winner-card')).toBeTruthy();
    fixture.destroy();

    // Test BareDialogHostComponent: 0 focusable children, canEscapeDismiss=false, and prior aria-hidden restoration
    const bareFixture = TestBed.createComponent(BareDialogHostComponent);
    bareFixture.detectChanges();
    const bareRoot = bareFixture.nativeElement as HTMLElement;
    const bareDialog = bareRoot.querySelector<HTMLElement>('.bare-dialog')!;
    const sibling = bareRoot.querySelector<HTMLElement>('.sibling-keep')!;

    expect(bareDialog.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(bareDialog);
    expect(sibling.getAttribute('aria-hidden')).toBe('true');

    // Escape is ignored when canEscapeDismiss = false
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    bareFixture.detectChanges();
    expect(bareFixture.componentInstance.open()).toBe(true);

    // Tab keeps focus on bareDialog
    const tabEv = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabEv);
    expect(tabEv.defaultPrevented).toBe(true);

    // Close and verify prior aria-hidden="false" attribute is restored
    bareFixture.componentInstance.open.set(false);
    bareFixture.detectChanges();
    expect(sibling.getAttribute('aria-hidden')).toBe('false');
  });
});
