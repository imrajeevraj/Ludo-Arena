import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/app';
import { createIsolatedSeededRng } from '../../app/core/ai/engine/ai-state-snapshot';
import { AIDecisionService } from '../../app/core/ai/services/ai-decision.service';
import {
  buildRecord,
  createProfile,
  decodeLedger,
  emptyLedger,
  recordCompletion
} from '../../app/core/career/career-ledger';
import { TRADITIONAL_RULESET } from '../../app/core/engine/board-routes';
import { resolveAutomaticBoard } from '../../app/core/engine/board-selection';
import { GameEngine } from '../../app/core/engine/game-engine';
import {
  Player,
  SupportedPlayerCount,
  getPlayerStatus,
  isPlayerForfeited
} from '../../app/core/models/game.models';
import { resolvePlayerRankDescriptor } from '../../app/core/models/rank-emblem.models';
import { PersistedGameV2, SAVE_STORAGE_KEY } from '../../app/core/models/persistence.models';
import { validatePersistedGameV2 } from '../../app/core/persistence/game-save-validator';
import { DiceProbabilityService } from '../../app/core/services/dice.service';

function makePlayersForCount(count: SupportedPlayerCount, allBots = false): Player[] {
  const cfg = resolveAutomaticBoard(count);
  return cfg.defaultColors.map((color, idx) => ({
    id: idx + 1,
    name: `${color.toUpperCase()} ${idx + 1}`,
    color,
    type: allBots || idx > 0 ? 'computer' : 'human',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
}

describe('Universal 5-Player & 7-Player Full-Match Simulations, Inactive Seats & Career Integrity', () => {
  it.each([
    { count: 5 as const, expectedBoard: 'hexagonal-arena' as const, capacity: 6, trackLen: 78 },
    { count: 7 as const, expectedBoard: 'octagonal-arena' as const, capacity: 8, trackLen: 104 }
  ])(
    'completes a full deterministic $count-player AI match on canonical $expectedBoard with 1 inactive seat and intact shared track',
    ({ count, expectedBoard, capacity, trackLen }) => {
      const engine = new GameEngine(3, true, TRADITIONAL_RULESET, expectedBoard);
      const players = makePlayersForCount(count, true);
      engine.start(players, expectedBoard);

      expect(engine.boardId).toBe(expectedBoard);
      expect(engine.boardDefinition.capacity).toBe(capacity);
      expect(engine.boardDefinition.sharedTrackLength).toBe(trackLen);
      expect(engine.players).toHaveLength(count);

      const activeColorSet = new Set(engine.players.map(p => p.color));
      const inactiveSeats = engine.boardDefinition.seats.filter(s => !activeColorSet.has(s.color));
      expect(inactiveSeats).toHaveLength(1);
      const inactiveSectorStart = inactiveSeats[0].startTrackIndex;

      // Verify active player 0 traverses right through the inactive seat's sector without path shortening
      let traversedInactiveSector = false;
      const p0Color = engine.players[0].color;
      for (let pos = 0; pos < engine.route.homeStart; pos++) {
        const coord = engine.getCoordinate(p0Color, pos);
        const expectedInactiveCoord = engine.boardDefinition.sharedTrack[inactiveSectorStart].coord;
        if (coord && coord[0] === expectedInactiveCoord[0] && coord[1] === expectedInactiveCoord[1]) {
          traversedInactiveSector = true;
          break;
        }
      }
      expect(traversedInactiveSector).toBe(true);

      const ai = new AIDecisionService();
      const diceSvc = new DiceProbabilityService();
      const rng = createIsolatedSeededRng(count === 5 ? 0x55a11f01 : 0x77b22e09);
      let midMatchSelectingValidated = false;
      let turns = 0;
      const maxTurns = 12000;

      while (engine.phase !== 'GAME_OVER' && turns < maxTurns) {
        turns++;
        const roll = (Math.floor(rng() * 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6;
        const evalOutcome = engine.evaluateRoll(roll);
        if (evalOutcome !== 'SELECTING_TOKEN') continue;

        // Validate save/restore mid-match during SELECTING_TOKEN on 5P/7P boards!
        if (!midMatchSelectingValidated && turns > 20) {
          midMatchSelectingValidated = true;
          const midSnap: PersistedGameV2 = {
            version: 2,
            sessionId: `sess-sim-${count}p-mid`,
            revision: turns,
            metadata: { createdAt: 1000, updatedAt: 2000 },
            configuration: {
              boardId: engine.boardId,
              boardVersion: engine.boardVersion,
              ruleset: TRADITIONAL_RULESET,
              players: engine.players.map(p => ({
                id: p.id,
                name: p.name,
                color: p.color,
                type: p.type
              })),
              gameMode: 'classic',
              advantagePreset: 'strong',
              difficulty: 'medium',
              maxConsecutiveSixes: 3,
              extraTurnOnCapture: true
            },
            engine: {
              players: engine.players.map(p => ({ ...p, tokens: [...p.tokens] })),
              currentPlayerIndex: engine.currentPlayerIndex,
              phase: 'SELECTING_TOKEN',
              dice: engine.dice,
              consecutiveSixes: engine.consecutiveSixes,
              ranking: [...engine.ranking],
              history: engine.history,
              stats: { ...engine.stats },
              accounting: engine.accounting.map(s => ({ ...s }))
            },
            presentation: { diceDisplayByPlayer: [[engine.currentPlayer.id, roll]] }
          };
          expect(validatePersistedGameV2(midSnap).valid).toBe(true);
        }

        const ctx = ai.createDecisionContext(engine, 'medium', {
          diceConfig: diceSvc.config,
          sessionId: `sim-${count}p`,
          turnId: turns,
          expectedRevision: turns,
          sessionEpoch: 1
        });
        expect(ctx).not.toBeNull();
        const decision = ai.decideSync(ctx!);
        expect(ctx!.legalMoves).toContain(decision.tokenIndex);
        const moved = engine.move(decision.tokenIndex, roll, 'computer');
        engine.resolveTurn(roll, moved.captures, moved.finished);
      }

      expect(engine.phase).toBe('GAME_OVER');
      expect(engine.ranking).toHaveLength(count);
      expect(new Set(engine.ranking).size).toBe(count);
      expect(engine.players.filter(p => p.finished === 4)).toHaveLength(count - 1);

      // Verify Career ledger records 5P & 7P matches cleanly and survives encode/decode round-trip
      const ledger = emptyLedger('personal');
      const profileId = 'profile-11111111-1111-4111-8111-111111111111';
      createProfile(ledger, profileId, 'Tester', 1000);
      const completedSnap: PersistedGameV2 = {
        version: 2,
        sessionId: `sess-career-${count}p-complete`,
        revision: turns,
        metadata: { createdAt: 1000, updatedAt: 5000, completedAt: 5000 },
        configuration: {
          boardId: engine.boardId,
          boardVersion: engine.boardVersion,
          ruleset: TRADITIONAL_RULESET,
          careerEdition: 'personal',
          profileIds: engine.players.map((_, idx) => (idx === 0 ? profileId : null)),
          players: engine.players.map((p, idx) => ({
            id: p.id,
            name: p.name,
            color: p.color,
            type: idx === 0 ? 'human' : 'computer'
          })),
          gameMode: 'classic',
          advantagePreset: 'strong',
          difficulty: 'medium',
          maxConsecutiveSixes: 3,
          extraTurnOnCapture: true
        },
        engine: {
          players: engine.players.map((p, idx) => ({
            ...p,
            type: idx === 0 ? 'human' : 'computer',
            tokens: [...p.tokens]
          })),
          currentPlayerIndex: engine.currentPlayerIndex,
          phase: 'GAME_OVER',
          dice: null,
          consecutiveSixes: 0,
          ranking: [...engine.ranking],
          history: engine.history,
          stats: { ...engine.stats },
          accounting: engine.accounting.map(s => ({ ...s }))
        },
        presentation: { diceDisplayByPlayer: [] }
      };

      expect(validatePersistedGameV2(completedSnap).valid).toBe(true);
      const record = buildRecord(completedSnap, 'personal');
      expect(record.playerCount).toBe(count);
      expect(record.boardId).toBe(expectedBoard);
      expect(recordCompletion(ledger, record)).toBe(true);

      const roundTripped = decodeLedger(JSON.stringify(ledger), 'personal');
      expect(roundTripped.history).toHaveLength(1);
      expect(roundTripped.history[0].playerCount).toBe(count);
      expect(roundTripped.profiles[0].totals.matches).toBe(1);
    }
  );
});

describe('Mid-Game Player Exit, Atomic Forfeit, Concurrency & Anti-Farming Matrix', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('handles exits on own turn, another player turn, bonus roll, after a finisher, and consecutive exits to forfeit victory without changing board geometry', () => {
    const engine = new GameEngine(3, true, TRADITIONAL_RULESET, 'hexagonal-arena');
    engine.start(makePlayersForCount(6, false), 'hexagonal-arena');

    // Give P1..P6 active tokens on board
    engine.players[0].tokens = [10, 20, -1, -1];
    engine.players[1].tokens = [12, 30, -1, -1];
    engine.players[2].tokens = [15, -1, -1, -1];
    engine.players[3].tokens = [18, -1, -1, -1];

    // 1. Exit on own turn during SELECTING_TOKEN with bonus streak active
    engine.dice = 6;
    engine.consecutiveSixes = 2;
    engine.phase = 'SELECTING_TOKEN';
    const r1 = engine.forfeitPlayer(1);
    expect(r1.ok).toBe(true);
    expect(r1.wasCurrentPlayer).toBe(true);
    expect(r1.removedTokensCount).toBe(2);
    expect(r1.matchEnded).toBe(false);
    expect(engine.players[0].status).toBe('forfeited');
    expect(engine.players[0].tokens).toEqual([-1, -1, -1, -1]);
    expect(engine.dice).toBeNull();
    expect(engine.consecutiveSixes).toBe(0);
    expect(engine.currentPlayer.id).toBe(2);
    expect(engine.boardId).toBe('hexagonal-arena');

    // 2. Exit on another player's turn while P2 is selecting token
    engine.dice = 4;
    engine.phase = 'SELECTING_TOKEN';
    const r2 = engine.forfeitPlayer(3);
    expect(r2.ok).toBe(true);
    expect(r2.wasCurrentPlayer).toBe(false);
    expect(r2.removedTokensCount).toBe(1);
    expect(engine.players[2].status).toBe('forfeited');
    expect(engine.players[2].tokens).toEqual([-1, -1, -1, -1]);
    expect(engine.currentPlayer.id).toBe(2);
    expect(engine.phase).toBe('SELECTING_TOKEN');
    expect(r2.legalMovesAfter).toEqual([0, 1]);

    // 3. P2 finishes normally (4/4) -> 1st place must be preserved when others forfeit!
    const fin = engine.route.finish;
    engine.players[1].tokens = [fin, fin, fin, fin];
    engine.players[1].finished = 4;
    engine.players[1].status = 'finished';
    engine.ranking = [2];
    engine.phase = 'WAITING_FOR_ROLL';
    engine.dice = null;
    engine.currentPlayerIndex = 3; // P4

    // Finished player cannot forfeit
    expect(engine.forfeitPlayer(2).ok).toBe(false);

    // 4. Consecutive exits by P4 and P5 leave only P6 active -> match ends cleanly!
    expect(engine.forfeitPlayer(4).matchEnded).toBe(false);
    expect(engine.currentPlayer.id).toBe(5);
    const finalExit = engine.forfeitPlayer(5);
    expect(finalExit.ok).toBe(true);
    expect(finalExit.matchEnded).toBe(true);
    expect(finalExit.completionReason).toBe('forfeit');
    expect(engine.phase).toBe('GAME_OVER');
    expect(engine.boardId).toBe('hexagonal-arena'); // Geometry never changed!

    // Ranking order: P2 (finished 1st), P6 (surviving 2nd), then forfeited P1, P3, P4, P5 strictly at the tail!
    expect(engine.ranking[0]).toBe(2);
    expect(engine.ranking[1]).toBe(6);
    expect(new Set(engine.ranking.slice(2))).toEqual(new Set([1, 3, 4, 5]));
  });

  it('safely executes UI confirmation, cancels AI thinking, queues exits during dice rolling / token hops / reverse capture, and preserves forfeited state across reload', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0.05;
    app.tokenAnimation.timeScale = 0.05;
    fixture.detectChanges();

    // Start 4P Play Offline: 2 humans + 2 computers
    app.setup(0);
    app.setPlayerCount(4);
    app.onPlayerTypeChange(2, 'computer');
    app.onPlayerTypeChange(3, 'computer');
    app.startGame();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    // 1. Open Settings UI -> verify Leave Match / Remove Player / Remove Computer actions + confirmation dialog
    app.openSettings();
    fixture.detectChanges();
    const removeButtons = host.querySelectorAll<HTMLButtonElement>('[data-forfeit-player-id]');
    expect(removeButtons).toHaveLength(4);
    expect(removeButtons[0].textContent?.trim()).toBe('Leave Match');
    expect(removeButtons[1].textContent?.trim()).toBe('Remove Player');
    expect(removeButtons[2].textContent?.trim()).toBe('Remove Computer');

    // Request remove Computer #4 -> Cancel preserves seat
    removeButtons[3].click();
    fixture.detectChanges();
    expect(app.pendingForfeitPlayerId).toBe(4);
    expect(host.querySelector('.forfeit-confirm-modal')?.textContent).toContain(
      'Are you sure you want to remove this player? Their remaining tokens will be removed, and the match will continue with the other participants.'
    );
    app.cancelPlayerForfeit();
    fixture.detectChanges();
    expect(app.engine.players[3].status).not.toBe('forfeited');

    // 2. Confirm removal of Computer #4 while scheduled / thinking
    app.requestPlayerForfeit(4);
    app.confirmPlayerForfeit();
    fixture.detectChanges();
    expect(app.engine.players[3].status).toBe('forfeited');
    expect(app.engine.phase).not.toBe('GAME_OVER');

    // 3. Queue exit of P1 DURING active dice rolling animation -> settles cleanly and skips P1's turn!
    vi.spyOn(app.diceService, 'roll').mockReturnValue(6);
    const rollPromise = app.rollDice(1, 'human');
    expect(app.rolling).toBe(true);
    expect(app.executeOrQueuePlayerForfeit(1)).toBe(true);
    await rollPromise;
    fixture.detectChanges();

    expect(app.engine.players[0].status).toBe('forfeited');
    expect(app.rolling).toBe(false);
    expect(app.engine.currentPlayer.id).toBe(2); // Skipped forfeited P1 cleanly!
    expect(app.sessionStore.pendingRoll()).toBeNull();

    // 4. Persist & reload -> P1 & P4 remain forfeited and tokens NEVER reappear!
    const rawSaved = localStorage.getItem(SAVE_STORAGE_KEY)!;
    expect(rawSaved).toBeTruthy();
    const parsedSaved = JSON.parse(rawSaved) as PersistedGameV2;
    expect(validatePersistedGameV2(parsedSaved).valid).toBe(true);

    // Tampered save trying to resurrect active board tokens for a forfeited player is strictly rejected!
    const tampered = structuredClone(parsedSaved);
    tampered.engine.players[0].tokens[0] = 5;
    expect(validatePersistedGameV2(tampered)).toEqual({
      valid: false,
      reason: 'FORFEITED_PLAYER_HAS_ACTIVE_TOKENS'
    });

    // Resume into a clean fresh component state
    app.backHome();
    expect(app.resumeSavedMatch()).toBe(true);
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();
    expect(app.engine.players[0].status).toBe('forfeited');
    expect(app.engine.players[3].status).toBe('forfeited');
    expect(app.engine.players[0].tokens).toEqual([-1, -1, -1, -1]);
    expect(app.engine.currentPlayer.id).toBe(2);

    // 5. Queue exit of P3 DURING P2's token movement + capture animation -> match completes cleanly with P2 winning by forfeit!
    app.engine.players[1].tokens = [10, -1, -1, -1];
    app.engine.players[2].tokens = [0, -1, -1, -1]; // put P3 on board
    app.engine.phase = 'SELECTING_TOKEN';
    app.engine.dice = 2;
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();
    const movePromise = app.selectToken(0, 'human');
    expect(app.animatingMove).toBe(true);
    expect(app.executeOrQueuePlayerForfeit(3)).toBe(true);
    await movePromise;
    fixture.detectChanges();

    expect(app.engine.players[2].status).toBe('forfeited');
    expect(app.engine.phase).toBe('GAME_OVER');
    expect(app.engine.ranking[0]).toBe(2);
    expect(app.announcement).toContain('wins by forfeit');

    // 6. Verify replay after forfeit restores all 4 players to clean active state
    app.replayMatch();
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(app.engine.players).toHaveLength(4);
    expect(app.engine.players.every(p => p.status === 'active')).toBe(true);
    expect(app.engine.players.every(p => p.tokens.every(t => t === -1))).toBe(true);

    // 7. Verify exit during reverse-capture animation settles cleanly with zero ghost tokens!
    const redPos = 15;
    const redCoord = app.engine.getCoordinate('red', redPos + 2)!;
    let greenOverlapPos = -1;
    for (let p = 1; p < 52; p++) {
      const c = app.engine.getCoordinate('green', p);
      if (c && c[0] === redCoord[0] && c[1] === redCoord[1]) {
        greenOverlapPos = p;
        break;
      }
    }
    expect(greenOverlapPos).toBeGreaterThan(0);
    app.engine.players[0].tokens = [redPos, -1, -1, -1];
    app.engine.players[1].tokens = [greenOverlapPos, 5, -1, -1];
    app.engine.currentPlayerIndex = 0;
    app.engine.phase = 'SELECTING_TOKEN';
    app.engine.dice = 2;
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();

    const captureMove = app.selectToken(0, 'human');
    // Forfeit victim Green while move/capture animation is in progress
    expect(app.executeOrQueuePlayerForfeit(2)).toBe(true);
    await captureMove;
    fixture.detectChanges();
    expect(app.engine.players[1].status).toBe('forfeited');
    expect(app.engine.players[1].tokens).toEqual([-1, -1, -1, -1]);
    expect(app.engine.players[0].captured).toBeGreaterThanOrEqual(1);
    expect(app.animatingMove).toBe(false);

    // 8. Verify engine forfeit error guards, validator forfeit rejection branches, and rank descriptors
    expect(app.engine.forfeitPlayer(999).reason).toBe('PLAYER_NOT_FOUND');
    expect(app.engine.forfeitPlayer(2).reason).toBe('ALREADY_FORFEITED');
    // Complete match by forfeiting remaining players (3 & 4) so 1 wins by forfeit
    app.executeOrQueuePlayerForfeit(3);
    app.executeOrQueuePlayerForfeit(4);
    expect(app.engine.phase).toBe('GAME_OVER');
    expect(app.engine.forfeitPlayer(1).reason).toBe('MATCH_ALREADY_OVER');
    // Exercise confirmPlayerForfeit when null & invalid slider inputs
    app.confirmPlayerForfeit();
    app.onGameplayGainChange('bad');
    app.onMusicVolumeChange('bad');

    // Validate game-save-validator forfeit integrity rejections
    const gameOverSaved = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    expect(validatePersistedGameV2(gameOverSaved).valid).toBe(true);

    const badStatus = structuredClone(gameOverSaved);
    (badStatus.engine.players[0] as { status?: string }).status = 'ghost';
    expect(validatePersistedGameV2(badStatus)).toEqual({
      valid: false,
      reason: 'INVALID_PLAYER_STATUS'
    });

    const badForfeitOrder = structuredClone(gameOverSaved);
    badForfeitOrder.engine.ranking = [2, 1, 3, 4];
    expect(validatePersistedGameV2(badForfeitOrder)).toEqual({
      valid: false,
      reason: 'GAME_OVER_FORFEITED_PLAYER_RANKED_AHEAD'
    });

    const badForfeitFinished = structuredClone(gameOverSaved);
    badForfeitFinished.engine.players[1].tokens = [56, 56, 56, 56];
    badForfeitFinished.engine.players[1].finished = 4;
    expect(validatePersistedGameV2(badForfeitFinished)).toEqual({
      valid: false,
      reason: 'FORFEITED_PLAYER_ALREADY_FINISHED'
    });

    const badFinishedStatus = structuredClone(gameOverSaved);
    badFinishedStatus.engine.players[0].status = 'finished';
    expect(validatePersistedGameV2(badFinishedStatus)).toEqual({
      valid: false,
      reason: 'INVALID_PLAYER_STATUS'
    });

    // Hydrating GAME_OVER with all players forfeited shows abandoned message cleanly
    const allForfeitSnap = structuredClone(gameOverSaved);
    for (const pl of allForfeitSnap.engine.players) {
      pl.status = 'forfeited';
      pl.tokens = [-1, -1, -1, -1];
      pl.finished = 0;
    }
    expect(validatePersistedGameV2(allForfeitSnap).valid).toBe(true);
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(allForfeitSnap));
    expect(app.resumeSavedMatch()).toBe(true);
    fixture.detectChanges();
    expect(app.announcement).toBe('Match ended by forfeit.');
  });

  it('prevents XP and victory-achievement farming from immediate zero-move forfeits and forfeited seats', () => {
    const engine = new GameEngine(3, true, TRADITIONAL_RULESET, 'classic-square');
    engine.start(makePlayersForCount(2, false), 'classic-square');

    // Immediate forfeit before first roll (0 moves / 0 rolls)
    const outcome = engine.forfeitPlayer(2);
    expect(outcome.matchEnded).toBe(true);
    expect(engine.ranking).toEqual([1, 2]);

    const ledger = emptyLedger('personal');
    const p1Profile = 'profile-22222222-2222-4222-8222-222222222222';
    const p2Profile = 'profile-33333333-3333-4333-8333-333333333333';
    createProfile(ledger, p1Profile, 'Alpha', 1000);
    createProfile(ledger, p2Profile, 'Beta', 1000);

    const snap: PersistedGameV2 = {
      version: 2,
      sessionId: 'sess-zero-move-forfeit',
      revision: 2,
      metadata: { createdAt: 1000, updatedAt: 2000, completedAt: 2000 },
      configuration: {
        ruleset: TRADITIONAL_RULESET,
        careerEdition: 'personal',
        profileIds: [p1Profile, p2Profile],
        players: [
          { id: 1, name: 'Alpha', color: 'red', type: 'human' },
          { id: 2, name: 'Beta', color: 'yellow', type: 'human' }
        ],
        gameMode: 'classic',
        advantagePreset: 'strong',
        difficulty: 'medium',
        maxConsecutiveSixes: 3,
        extraTurnOnCapture: true
      },
      engine: {
        players: engine.players.map((p, i) => ({
          ...p,
          name: i === 0 ? 'Alpha' : 'Beta',
          type: 'human',
          tokens: [...p.tokens]
        })),
        currentPlayerIndex: engine.currentPlayerIndex,
        phase: 'GAME_OVER',
        dice: null,
        consecutiveSixes: 0,
        ranking: [...engine.ranking],
        history: [],
        stats: { totalRolls: 0, totalMoves: 0, totalCaptures: 0, totalSixes: 0 },
        accounting: engine.accounting.map(s => ({ ...s }))
      },
      presentation: { diceDisplayByPlayer: [] }
    };

    const record = buildRecord(snap, 'personal');
    expect(record.completionReason).toBe('forfeit');
    expect(record.seats[1].forfeited).toBe(true);
    expect(recordCompletion(ledger, record)).toBe(true);

    // Zero XP, zero wins, zero achievements granted for 0-move forfeit farming attempt!
    expect(ledger.profiles[0].xp).toBe(0);
    expect(ledger.profiles[0].totals.wins).toBe(0);
    expect(ledger.profiles[0].achievements).toEqual([]);
    expect(ledger.profiles[1].xp).toBe(0);
    expect(ledger.profiles[1].totals.wins).toBe(0);
    expect(decodeLedger(JSON.stringify(ledger), 'personal').history).toHaveLength(1);

    // Legitimate played match with a mid-game forfeit: surviving winner earns rightful XP, forfeited seat earns 0 XP/wins
    const playedSnap = structuredClone(snap);
    playedSnap.sessionId = 'sess-played-forfeit-fair';
    playedSnap.engine.stats = { totalRolls: 14, totalMoves: 10, totalCaptures: 1, totalSixes: 3 };
    playedSnap.engine.accounting![0].rolls = 7;
    playedSnap.engine.accounting![0].manual = 5;
    playedSnap.engine.accounting![1].rolls = 7;
    playedSnap.engine.accounting![1].manual = 5;
    const playedRecord = buildRecord(playedSnap, 'personal');
    expect(recordCompletion(ledger, playedRecord)).toBe(true);
    expect(ledger.profiles[0].xp).toBeGreaterThan(0);
    expect(ledger.profiles[0].totals.wins).toBe(1);
    expect(ledger.profiles[1].xp).toBe(0);
    expect(ledger.profiles[1].totals.wins).toBe(0);

    // Exercise status & rank descriptor helpers across active, finished, forfeited, and surviving forfeit placements
    const activeP: Player = { id: 1, name: 'A', color: 'red', type: 'human', tokens: [4, -1, -1, -1], finished: 0, captured: 0, status: 'active' };
    const finP: Player = { id: 2, name: 'B', color: 'green', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0, status: 'finished' };
    const forfP: Player = { id: 3, name: 'C', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0, status: 'forfeited' };
    const survP4: Player = { id: 4, name: 'D', color: 'blue', type: 'human', tokens: [12, -1, -1, -1], finished: 0, captured: 0, status: 'active' };
    expect(getPlayerStatus(activeP)).toBe('active');
    expect(getPlayerStatus(finP)).toBe('finished');
    expect(getPlayerStatus(forfP)).toBe('forfeited');
    expect(isPlayerForfeited(forfP)).toBe(true);
    expect(isPlayerForfeited(activeP)).toBe(false);
    expect(resolvePlayerRankDescriptor(forfP, [2, 1, 4, 3], true, 4)?.status).toBe('FORFEITED');
    expect(resolvePlayerRankDescriptor(activeP, [1, 3], true, 2)?.isForfeitWin).toBe(true);
    expect(resolvePlayerRankDescriptor(activeP, [2, 1, 3], true, 3)?.status).toBe('SILVER');
    expect(resolvePlayerRankDescriptor(survP4, [2, 1, 4, 3], true, 4)?.status).toBe('BRONZE');
    expect(resolvePlayerRankDescriptor(survP4, [2, 1, 5, 4, 3], true, 5)?.status).toBe('FINISHER');
  });
});
