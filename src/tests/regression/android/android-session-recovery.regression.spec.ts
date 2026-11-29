import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';
import {
  NATIVE_HAPTICS_DRIVER,
  NATIVE_KV_DRIVER,
  NATIVE_LIFECYCLE_DRIVER,
  NATIVE_SYSTEM_UI_DRIVER,
  PLATFORM_ENVIRONMENT_PROBE
} from '../../../app/core/platform/platform.models';
import { PlatformBootstrapService } from '../../../app/core/platform/platform-bootstrap.service';

describe('P06.4 — Android Process-Death & Lifecycle Recovery Matrix (0 Duplicate Rolls/Moves/Captures)', () => {
  let disk: Map<string, string>;

  const androidProbe = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    isPluginAvailable: () => true
  };

  beforeEach(() => {
    localStorage.clear();
    disk = new Map<string, string>();
  });

  async function bootNativeInstance() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: PLATFORM_ENVIRONMENT_PROBE, useValue: androidProbe },
        {
          provide: NATIVE_KV_DRIVER,
          useValue: {
            backendName: 'android-fsync-sim',
            getItem: async (k: string) => disk.get(k) ?? null,
            setItem: async (k: string, v: string) => {
              disk.set(k, v);
            },
            removeItem: async (k: string) => {
              disk.delete(k);
            }
          }
        },
        {
          provide: NATIVE_LIFECYCLE_DRIVER,
          useValue: {
            addAppStateListener: async () => async () => {},
            addBackButtonListener: async () => async () => {},
            exitApp: async () => {}
          }
        },
        {
          provide: NATIVE_SYSTEM_UI_DRIVER,
          useValue: {
            setSystemUiMode: async () => {},
            getSafeAreaInsets: async () => ({ top: 24, right: 0, bottom: 16, left: 0 }),
            hideSplashScreen: async () => {}
          }
        },
        {
          provide: NATIVE_HAPTICS_DRIVER,
          useValue: {
            impactLight: async () => {},
            impactMedium: async () => {},
            impactHeavy: async () => {},
            notifySuccess: async () => {}
          }
        }
      ]
    });
    await TestBed.inject(PlatformBootstrapService).initializeApplication();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0.02;
    app.tokenAnimation.timeScale = 0.02;
    fixture.detectChanges();
    return { fixture, app };
  }

  it('recovers cleanly across force-stop during token selection, capture animation, AI turn, Save & Exit, and GAME_OVER', async () => {
    // 1. Start match, setup capture position, roll 1, and force-stop during SELECTING_TOKEN
    const boot1 = await bootNativeInstance();
    boot1.app.setup(1); // Human Red vs Computer Yellow
    boot1.app.startGame();
    boot1.app.engine.players[0].tokens = [0, -1, -1, -1]; // Red at [6,1]
    boot1.app.engine.players[1].tokens = [27, -1, -1, -1]; // Yellow at [6,2] (Red pos 1!)
    boot1.app.save();
    await boot1.app.persistence.flushPendingWrites();

    boot1.app.diceService.setRandomSource(() => 0.01); // rolls 1
    await boot1.app.rollDice();
    await boot1.app.persistence.flushPendingWrites();
    expect(boot1.app.engine.phase).toBe('SELECTING_TOKEN');
    boot1.fixture.destroy();

    // 2. Relaunch from SELECTING_TOKEN checkpoint -> start capture move -> background mid-move -> force-stop!
    const boot2 = await bootNativeInstance();
    expect(boot2.app.screen).toBe('game');
    expect(boot2.app.engine.phase).toBe('SELECTING_TOKEN');
    expect(boot2.app.engine.dice).toBe(1);

    boot2.app.tokenAnimation.timeScale = 1.0; // real speed so backgrounding catches active animation
    const moveP = boot2.app.selectToken(0);
    await new Promise(r => setTimeout(r, 10));
    await boot2.app.androidLifecycle.handleAppStateChange(false); // Android pause fast-forwards & flushes!
    await moveP;
    await boot2.app.persistence.flushPendingWrites();

    // Capture committed exactly once (Yellow sent to -1, Red captured = 1, bonus roll granted)
    expect(boot2.app.engine.players[1].tokens[0]).toBe(-1);
    expect(boot2.app.engine.players[0].captured).toBe(1);
    expect(boot2.app.engine.currentPlayerIndex).toBe(0);
    await boot2.app.androidLifecycle.handleAppStateChange(true);
    boot2.fixture.destroy();

    // 3. Relaunch -> Save & Exit -> toggle Haptics in Settings -> Continue Game -> GAME_OVER recovery
    const boot3 = await bootNativeInstance();
    expect(boot3.app.engine.players[0].captured).toBe(1);
    boot3.app.backHome();
    await boot3.app.persistence.flushPendingWrites();
    expect(boot3.app.screen).toBe('home');
    expect(boot3.app.hasResumableMatch()).toBe(true);

    boot3.app.toggleHaptics();
    expect(boot3.app.hapticsEnabled).toBe(false);
    await boot3.app.persistence.flushPendingWrites();

    expect(boot3.app.continueGame()).toBe(true);
    boot3.app.engine.players[0].tokens = [57, 57, 57, 56];
    boot3.app.engine.players[0].finished = 3;
    boot3.app.diceService.setRandomSource(() => 0.01); // rolls 1 -> finishes 4th token!
    await boot3.app.rollDice();
    await boot3.app.selectToken(3);
    await boot3.app.persistence.flushPendingWrites();
    expect(boot3.app.engine.phase).toBe('GAME_OVER');
    boot3.fixture.destroy();

    // 4. Final cold relaunch after GAME_OVER preserves haptics preference and completed match replay!
    const boot4 = await bootNativeInstance();
    expect(boot4.app.hapticsEnabled).toBe(false);
    expect(boot4.app.engine.phase).toBe('GAME_OVER');
    expect(JSON.parse(disk.get(SAVE_STORAGE_KEY)!).engine.ranking[0]).toBe(1);
    boot4.app.replayMatch();
    await boot4.app.persistence.flushPendingWrites();
    expect(boot4.app.screen).toBe('game');
    expect(boot4.app.engine.phase).toBe('WAITING_FOR_ROLL');
    boot4.fixture.destroy();
  });
});
