import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../animation/animation-clock';
import {
  NATIVE_KV_DRIVER,
  NATIVE_LIFECYCLE_DRIVER,
  NativeAppLifecycleDriver,
  PLATFORM_ENVIRONMENT_PROBE
} from '../platform.models';
import { PlatformBootstrapService } from '../platform-bootstrap.service';
import { AndroidBackNavigationService } from './android-back-navigation.service';

describe('P06.5 — Android Hardware Back Button & Gesture Navigation Policy', () => {
  let clock: ManualFrameClock;
  let exitAppCalls: number;
  const backTrigger: { fire?: () => void } = {};

  beforeEach(async () => {
    localStorage.clear();
    clock = new ManualFrameClock(0);
    exitAppCalls = 0;
    const lifecycleDriver: NativeAppLifecycleDriver = {
      addAppStateListener: async () => async () => {},
      addBackButtonListener: async cb => {
        backTrigger.fire = () => cb({ canGoBack: false });
        return async () => {};
      },
      exitApp: async () => {
        exitAppCalls++;
      }
    };
    const disk = new Map<string, string>();

    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock },
        {
          provide: PLATFORM_ENVIRONMENT_PROBE,
          useValue: {
            isNativePlatform: () => true,
            getPlatform: () => 'android',
            isPluginAvailable: () => true
          }
        },
        {
          provide: NATIVE_KV_DRIVER,
          useValue: {
            backendName: 'mem',
            getItem: async (k: string) => disk.get(k) ?? null,
            setItem: async (k: string, v: string) => {
              disk.set(k, v);
            },
            removeItem: async (k: string) => {
              disk.delete(k);
            }
          }
        },
        { provide: NATIVE_LIFECYCLE_DRIVER, useValue: lifecycleDriver }
      ]
    });

    await TestBed.inject(PlatformBootstrapService).initializeApplication();
  });

  it('executes exact back-button priority across dialogs, setup, mid-animation queueing, save-and-exit confirmation, winner, and home exit', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const backSvc = TestBed.inject(AndroidBackNavigationService);
    fixture.detectChanges();

    // 1. Rules & Settings dialogs dismiss without exiting Home
    app.openRules();
    expect(await backSvc.handleBackPress()).toBe('CLOSED_DIALOG');
    expect(app.showRules).toBe(false);

    app.openSettings();
    expect(await backSvc.handleBackPress()).toBe('CLOSED_DIALOG');
    expect(app.showSettings).toBe(false);

    // 2. Setup screen returns non-destructively to Home
    app.setup(0);
    expect(app.screen).toBe('setup');
    expect(await backSvc.handleBackPress()).toBe('RETURNED_HOME_FROM_SETUP');
    expect(app.screen).toBe('home');

    // 3. Home screen invokes native exitApp()
    backTrigger.fire?.();
    await new Promise(r => setTimeout(r, 5));
    expect(exitAppCalls).toBe(1);
    expect(backSvc.lastOutcome()).toBe('EXITED_APP');

    // 4. Active match mid-roll queues confirmation until roll settles (0 torn transactions!)
    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    app.diceService.setRandomSource(() => 0.99);
    const rollP = app.rollDice();
    await new Promise(r => setTimeout(r, 5));
    expect(app.rolling).toBe(true);

    expect(await backSvc.handleBackPress()).toBe('QUEUED_DURING_ANIMATION');
    expect(backSvc.hasQueuedBackConfirmation()).toBe(true);
    expect(app.pendingConfirmAction).toBeNull();

    // Finish roll -> queued back request automatically opens Save & Exit confirmation!
    clock.advance(900);
    await rollP;
    expect(app.pendingConfirmAction).toBe('save-and-exit');

    // Pressing Back while confirmation is open cancels confirmation and stays in match
    expect(await backSvc.handleBackPress()).toBe('CANCELLED_CONFIRMATION');
    expect(app.pendingConfirmAction).toBeNull();
    expect(app.screen).toBe('game');

    // Pressing Back during idle turn opens Save & Exit confirmation; confirming saves & returns Home!
    expect(await backSvc.handleBackPress()).toBe('OPENED_SAVE_EXIT_CONFIRM');
    expect(app.pendingConfirmAction).toBe('save-and-exit');
    app.confirmPendingSessionAction();
    expect(app.screen).toBe('home');
    expect(app.hasResumableMatch()).toBe(true);

    // 5. Winner screen returns cleanly to Home
    app.resumeSavedMatch();
    app.engine.players[0].tokens = [57, 57, 57, 57];
    app.engine.players[0].finished = 4;
    app.engine.ranking = [1, 2];
    app.engine.phase = 'GAME_OVER';
    expect(await backSvc.handleBackPress()).toBe('RETURNED_HOME_FROM_WINNER');
    expect(app.screen).toBe('home');

    // 6. Replace-save confirmation dialog cancelled via Back button
    app.setup(0);
    app.startGame();
    app.backHome(); // Creates an active resumable saved match
    app.setup(0);
    app.requestStartGame();
    expect(app.showReplaceSaveConfirm).toBe(true);
    expect(await backSvc.handleBackPress()).toBe('CANCELLED_CONFIRMATION');
    expect(app.showReplaceSaveConfirm).toBe(false);

    // 7. Unregistered target returns UNHANDLED safely
    await backSvc.detach();
    backSvc.registerTarget(null);
    expect(await backSvc.handleBackPress()).toBe('UNHANDLED');
  });
});
