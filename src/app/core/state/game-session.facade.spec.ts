import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_DICE_HISTORY, MAX_TURN_HISTORY } from '../engine/ring-buffer';
import { SAVE_STORAGE_KEY } from '../models/persistence.models';
import { MatchConfiguration } from '../models/session.models';
import { GameSessionFacade } from './game-session.facade';

function twoPlayerConfig(): MatchConfiguration {
  return {
    players: [
      { id: 1, name: 'Red Human', color: 'red', type: 'human' },
      { id: 2, name: 'Yellow Human', color: 'yellow', type: 'human' }
    ],
    gameMode: 'classic',
    advantagePreset: 'strong',
    difficulty: 'medium',
    maxConsecutiveSixes: 0,
    extraTurnOnCapture: true
  };
}

describe('P02.4 & P02.6 — GameSessionFacade Write Guards, Bounded History & Unsupported Version Protection', () => {
  let facade: GameSessionFacade;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    facade = TestBed.inject(GameSessionFacade);
  });

  it('blocks checkpoint writes when no initialized active session exists (P02.2 §4 Valid Session Write Guard)', () => {
    expect(facade.store.lifecycle()).toBe('NONE');
    const guard1 = facade.saveCheckpoint(new Map());
    expect(guard1.ok).toBe(false);
    if (!guard1.ok) {
      expect(guard1.reason).toBe('INVALID_SESSION_GUARD');
    }
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    facade.enterConfiguring();
    expect(facade.store.lifecycle()).toBe('CONFIGURING');
    const guard2 = facade.saveCheckpoint(new Map());
    expect(guard2.ok).toBe(false);
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });

  it('caps dice and turn histories at 250 entries while maintaining exact full-match aggregate stats (REC-010)', () => {
    const startRes = facade.createAndStartSession(twoPlayerConfig());
    expect(startRes.ok).toBe(true);

    // Release tokens so players can step repeatedly
    facade.engine.players[0].tokens = [0, 10, 20, 30];
    facade.engine.players[1].tokens = [0, 10, 20, 30];

    for (let i = 0; i < 400; i++) {
      const active = facade.engine.currentPlayer;
      // Keep tokens cycling on common track so 400 turns execute cleanly
      active.tokens[0] = i % 40;
      const rolled = facade.diceService.roll(active.color);
      const evalRes = facade.engine.evaluateRoll(rolled);
      if (evalRes === 'SELECTING_TOKEN') {
        const out = facade.engine.move(0, rolled);
        facade.engine.resolveTurn(rolled, out.captures, out.finished);
      }
    }

    expect(facade.diceService.history.length).toBe(MAX_DICE_HISTORY);
    expect(facade.engine.history.length).toBeLessThanOrEqual(MAX_TURN_HISTORY);
    expect(facade.engine.history.length).toBe(250);
    // Chronological order preserved on ring buffer export
    for (let i = 1; i < facade.engine.history.length; i++) {
      expect(facade.engine.history[i].timestamp).toBeGreaterThanOrEqual(
        facade.engine.history[i - 1].timestamp
      );
    }
    // Aggregate counters track all 400 rolls/moves independently of the 250-entry cap!
    expect(facade.diceService.totalRolls).toBe(400);
    expect(facade.engine.stats.totalRolls).toBe(400);
    expect(facade.engine.stats.totalMoves).toBe(400);

    // Pause + restore preserves bounded history
    facade.pauseSession(new Map([[1, 4]]));
    const restored = facade.restoreSessionFromStorage();
    expect(restored.status).toBe('SUCCESS');
    expect(facade.engine.history.length).toBe(250);
    expect(facade.engine.stats.totalRolls).toBe(400);

    // Replay resets diagnostic histories & aggregate stats while assigning a fresh sessionId
    const oldSessionId = facade.store.sessionId();
    const replayed = facade.replaySession();
    expect(replayed.started).toBe(true);
    expect(facade.store.sessionId()).not.toBe(oldSessionId);
    expect(facade.diceService.history).toEqual([]);
    expect(facade.engine.history).toEqual([]);
    expect(facade.engine.stats).toEqual({
      totalRolls: 0,
      totalMoves: 0,
      totalCaptures: 0,
      totalSixes: 0
    });
  });

  it('refuses to silently overwrite an unsupported future-version save unless explicitly authorized (P02.7 §7)', () => {
    const rawFuture = JSON.stringify({ version: 7, futurePayload: 'do-not-clobber' });
    localStorage.setItem(SAVE_STORAGE_KEY, rawFuture);
    facade.refreshStoredSummaries();
    expect(facade.store.unsupportedSaveVersion()).toBe(7);

    const blockedStart = facade.createAndStartSession(twoPlayerConfig());
    expect(blockedStart.ok).toBe(false);
    expect(localStorage.getItem(SAVE_STORAGE_KEY)).toBe(rawFuture);

    const authorizedStart = facade.createAndStartSession(twoPlayerConfig(), {
      allowOverwriteUnsupported: true
    });
    expect(authorizedStart.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!).version).toBe(2);
  });

  it('exercises rule updates, snapshot inspection, non-persisted migration loads, and external storage conflict detection', () => {
    // Non-initialized rule updates return null safely
    expect(facade.updateActiveMatchConsecutiveSixes(0, new Map())).toBeNull();
    expect(facade.updateActiveMatchDifficulty('hard', new Map())).toBeNull();
    expect(facade.replaySession()).toEqual({ started: false, configuration: null });

    // Start session and exercise active rule updates & captureEngineSnapshot
    facade.createAndStartSession({
      ...twoPlayerConfig(),
      gameMode: 'advantage',
      advantagePreset: 'mild'
    });
    expect(facade.updateActiveMatchConsecutiveSixes(0, new Map())?.ok).toBe(true);
    expect(facade.updateActiveMatchDifficulty('hard', new Map())?.ok).toBe(true);
    const snap = facade.captureEngineSnapshot();
    expect(snap.phase).toBe('WAITING_FOR_ROLL');

    // loadValidatedSession with persistMigratedV1=false
    localStorage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'R', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Y', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL'
      })
    );
    const nonPersistedLoad = facade.persistence.loadValidatedSession({ persistMigratedV1: false });
    expect(nonPersistedLoad.status).toBe('SUCCESS');
    if (nonPersistedLoad.status === 'SUCCESS') {
      expect(nonPersistedLoad.migrationPersistedDurably).toBe(false);
    }

    // External storage inspection when another tab writes a higher revision or different sessionId
    facade.createAndStartSession(twoPlayerConfig());
    const activeId = facade.store.sessionId()!;
    const currentRaw = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!);
    currentRaw.revision = 10;
    currentRaw.lastWriterTabId = 'other-tab-99';
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(currentRaw));

    facade.handleExternalStorageCheck();
    expect(facade.store.multiTabConflict()?.kind).toBe('EXTERNAL_UPDATE');

    // Different sessionId written externally
    currentRaw.sessionId = 'other-session-id';
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(currentRaw));
    facade.handleExternalStorageCheck();
    expect(facade.store.multiTabConflict()?.sessionId).toBe(activeId);

    // External discard detection
    localStorage.removeItem(SAVE_STORAGE_KEY);
    facade.handleExternalStorageCheck();
    expect(facade.store.multiTabConflict()?.kind).toBe('EXTERNAL_DISCARD');
  });
});
