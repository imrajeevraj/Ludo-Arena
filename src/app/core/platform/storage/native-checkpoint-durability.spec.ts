import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app';
import { ANIMATION_CLOCK, ManualFrameClock } from '../../animation/animation-clock';
import { SAVE_STORAGE_KEY } from '../../models/persistence.models';
import {
  NATIVE_KV_DRIVER,
  NativeKeyValueDriver,
  PLATFORM_ENVIRONMENT_PROBE
} from '../platform.models';
import { PlatformBootstrapService } from '../platform-bootstrap.service';

describe('P06.3 §3 — Authoritative Pending-Roll Checkpoint Durability on Android Native', () => {
  let nativeDisk: Map<string, string>;
  let writeEvents: string[];
  let clock: ManualFrameClock;

  const androidProbe = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    isPluginAvailable: () => true
  };

  beforeEach(() => {
    localStorage.clear();
    nativeDisk = new Map<string, string>();
    writeEvents = [];
    clock = new ManualFrameClock(0);
  });

  function createDriver(pendingWrite?: () => Promise<void>): NativeKeyValueDriver {
    return {
      backendName: 'durable-fsync-test',
      async getItem(key) {
        return nativeDisk.get(key) ?? null;
      },
      async setItem(key, value) {
        if (key === SAVE_STORAGE_KEY && JSON.parse(value).engine.pendingRoll) await pendingWrite?.();
        nativeDisk.set(key, value);
        if (key === SAVE_STORAGE_KEY) {
          writeEvents.push(value);
        }
      },
      async removeItem(key) {
        nativeDisk.delete(key);
      }
    };
  }

  it('flushes pending-roll checkpoint to native storage BEFORE dice animation settles and restores exact roll after abrupt process death', async () => {
    let finishWrite!: () => void;
    const pendingWrite = new Promise<void>(resolve => { finishWrite = resolve; });
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock },
        { provide: PLATFORM_ENVIRONMENT_PROBE, useValue: androidProbe },
        { provide: NATIVE_KV_DRIVER, useValue: createDriver(() => pendingWrite) }
      ]
    });
    await TestBed.inject(PlatformBootstrapService).initializeApplication();

    const fixture1 = TestBed.createComponent(App);
    const app1 = fixture1.componentInstance;
    fixture1.detectChanges();

    app1.setup(0);
    app1.setPlayerCount(2);
    app1.startGame();
    await app1.persistence.flushPendingWrites();

    // Force authoritative roll = 6
    app1.diceService.setRandomSource(() => 0.99);
    const rollPromise = app1.rollDice();
    expect(app1.diceAnimation.snapshot()).toMatchObject({ stage: 'PRESSING', visibleValue: 1 });
    expect(JSON.parse(nativeDisk.get(SAVE_STORAGE_KEY)!).engine.pendingRoll).toBeFalsy();

    const onset = app1.diceAnimation.snapshot().rotation.z;
    clock.advance(20);
    expect(app1.diceAnimation.snapshot().rotation.z).toBeGreaterThan(onset);
    expect(app1.diceAnimation.snapshot()).toMatchObject({ targetValue: 1, visibleValue: 1 });
    expect(app1.validTokens).toEqual([]);
    await app1.rollDice();

    finishWrite();
    await app1.persistence.flushPendingWrites();

    const midRollRaw = nativeDisk.get(SAVE_STORAGE_KEY)!;
    expect(midRollRaw).toBeTruthy();
    const midRollSaved = JSON.parse(midRollRaw);
    expect(midRollSaved.engine.pendingRoll).toEqual({ playerId: 1, dice: 6 });

    // Simulate abrupt OS SIGKILL / force-stop mid-dice-animation by destroying fixture1 without advancing clock
    fixture1.destroy();

    // Cold relaunch in a brand-new TestBed attached to the same surviving nativeDisk
    TestBed.resetTestingModule();
    const clock2 = new ManualFrameClock(0);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock2 },
        { provide: PLATFORM_ENVIRONMENT_PROBE, useValue: androidProbe },
        { provide: NATIVE_KV_DRIVER, useValue: createDriver() }
      ]
    });
    await TestBed.inject(PlatformBootstrapService).initializeApplication();

    const fixture2 = TestBed.createComponent(App);
    const app2 = fixture2.componentInstance;
    fixture2.detectChanges();

    // Restored match immediately resolved the exact authoritative pendingRoll (dice = 6) with 0 duplicate rolls!
    expect(app2.screen).toBe('game');
    expect(app2.engine.phase).toBe('SELECTING_TOKEN');
    expect(app2.engine.dice).toBe(6);
    expect(app2.validTokens).toEqual([0, 1, 2, 3]);
    void rollPromise;
  });

  it('keeps a roll private and retries the same draw after the native write fails', async () => {
    const driver = createDriver(async () => { throw new Error('Native storage unavailable'); });
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock },
        { provide: PLATFORM_ENVIRONMENT_PROBE, useValue: androidProbe },
        { provide: NATIVE_KV_DRIVER, useValue: driver }
      ]
    });
    await TestBed.inject(PlatformBootstrapService).initializeApplication();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(0);
    app.setPlayerCount(2);
    app.startGame();
    await app.persistence.flushPendingWrites();
    const draw = vi.fn(() => 0.99);
    app.diceService.setRandomSource(draw);

    await app.rollDice();
    await app.rollDice();

    expect(draw).toHaveBeenCalledTimes(1);
    expect(app.diceAnimation.getFaceForPlayer(1)).toBe(1);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(app.engine.stats.totalRolls).toBe(0);
    expect(app.validTokens).toEqual([]);
    expect(app.storageWarningMessage()).toContain('Dice rolls stay pending');
    expect(JSON.parse(nativeDisk.get(SAVE_STORAGE_KEY)!).engine.pendingRoll).toBeUndefined();
    expect(clock.pendingCount()).toBe(0);
  });

  it('safely aborts rollDice if session is cancelled while awaiting native flush', async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: ANIMATION_CLOCK, useValue: clock },
        { provide: PLATFORM_ENVIRONMENT_PROBE, useValue: androidProbe },
        { provide: NATIVE_KV_DRIVER, useValue: createDriver() }
      ]
    });
    await TestBed.inject(PlatformBootstrapService).initializeApplication();

    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setup(0);
    app.startGame();
    const rollP = app.rollDice();
    // Immediately restart session while flushPendingWrites is in flight
    app.restart();
    await rollP;
    expect(app.screen).toBe('setup');
    expect(app.rolling).toBe(false);
  });
});
