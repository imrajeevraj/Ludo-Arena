import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { SAVE_STORAGE_KEY, PersistedGameV2 } from '../models/persistence.models';
import {
  SUPPORTED_PLAYER_COUNTS,
  SupportedPlayerCount
} from '../models/game.models';
import { getBoardDefinition } from './board-definitions';
import {
  AUTOMATIC_BOARD_MAPPING,
  SetupEntryMode,
  TOKENS_PER_PLAYER,
  defaultSeatTypesForMode,
  reconcileSetupState,
  resolveAutomaticBoard,
  resolveAutomaticBoardDefinition,
  resolveBoardCapacity
} from './board-selection';

const REMOVED_ARENA_LABELS = [
  'Head-to-Head',
  'Triple Challenge',
  'Classic Arena',
  'Hexagonal Arena',
  'Grand Arena'
] as const;

describe('Centralized Automatic Board Selection Mapping & Reactive Setup', () => {
  it('maps every supported player count to its exact canonical board definition without duplicating geometry', () => {
    const expected: Record<
      SupportedPlayerCount,
      {
        canonicalName: string;
        boardId: 'classic-square' | 'hexagonal-arena' | 'octagonal-arena';
        sharedTrackLength: number;
        safeCount: number;
        allowAdvantageModes: boolean;
      }
    > = {
      2: {
        canonicalName: 'Head-to-Head',
        boardId: 'classic-square',
        sharedTrackLength: 52,
        safeCount: 8,
        allowAdvantageModes: true
      },
      3: {
        canonicalName: 'Triple Challenge',
        boardId: 'classic-square',
        sharedTrackLength: 52,
        safeCount: 8,
        allowAdvantageModes: true
      },
      4: {
        canonicalName: 'Classic Arena',
        boardId: 'classic-square',
        sharedTrackLength: 52,
        safeCount: 8,
        allowAdvantageModes: true
      },
      5: {
        canonicalName: 'Hexagonal Arena',
        boardId: 'hexagonal-arena',
        sharedTrackLength: 78,
        safeCount: 12,
        allowAdvantageModes: false
      },
      6: {
        canonicalName: 'Hexagonal Arena',
        boardId: 'hexagonal-arena',
        sharedTrackLength: 78,
        safeCount: 12,
        allowAdvantageModes: false
      },
      7: {
        canonicalName: 'Grand Arena',
        boardId: 'octagonal-arena',
        sharedTrackLength: 104,
        safeCount: 16,
        allowAdvantageModes: false
      },
      8: {
        canonicalName: 'Grand Arena',
        boardId: 'octagonal-arena',
        sharedTrackLength: 104,
        safeCount: 16,
        allowAdvantageModes: false
      }
    };

    for (const count of SUPPORTED_PLAYER_COUNTS) {
      const cfg = resolveAutomaticBoard(count);
      const spec = expected[count];
      const expectedCap = resolveBoardCapacity(count);
      expect(cfg).toBe(AUTOMATIC_BOARD_MAPPING[count]);
      expect(cfg.canonicalName).toBe(spec.canonicalName);
      expect(cfg.boardId).toBe(spec.boardId);
      expect(cfg.capacity).toBe(expectedCap);
      expect(cfg.inactiveSeats).toBe(expectedCap - count);
      expect(cfg.tokensPerPlayer).toBe(TOKENS_PER_PLAYER);
      expect(cfg.allowAdvantageModes).toBe(spec.allowAdvantageModes);
      expect(cfg.defaultColors).toHaveLength(count);
      expect(new Set(cfg.defaultColors).size).toBe(count);

      const boardDef = resolveAutomaticBoardDefinition(count);
      expect(boardDef).toBe(getBoardDefinition(spec.boardId));
      expect(boardDef.capacity).toBe(expectedCap);
      expect(boardDef.sharedTrackLength).toBe(spec.sharedTrackLength);
      expect(boardDef.safeCellIds).toHaveLength(spec.safeCount);
      expect(boardDef.homeLaneLength).toBe(5);
    }

    for (const invalid of [0, 1, 9, 10, -2, NaN]) {
      expect(() => resolveAutomaticBoard(invalid)).toThrow('Unsupported player count');
    }
  });

  it('reconciles custom names, compatible colors, profiles, seat difficulties, and prevents stale state across repeated switches', () => {
    // Start in 6P Play Offline with custom names, mixed seats, a Career profile on seat 0, and custom difficulty on seat 1
    const step1 = reconcileSetupState({
      previousCount: 6,
      nextCount: 8,
      entryMode: 'offline',
      selectedColors: ['purple', 'green', 'yellow', 'blue', 'red', 'orange'],
      playerNames: ['Alice', 'Bot Alpha', 'Yellow Player', 'Blue Player', 'Red Player', 'Orange Player'],
      types: ['human', 'computer', 'human', 'computer', 'human', 'computer'],
      profileIds: ['profile-00000000-0000-4000-8000-000000000001', null, null, null, null, null],
      seatDifficulties: [undefined, 'hard', undefined, 'easy', undefined, undefined],
      gameMode: 'classic'
    });
    expect(step1.board.boardId).toBe('octagonal-arena');
    expect(step1.selectedColors).toHaveLength(8);
    expect(new Set(step1.selectedColors).size).toBe(8);
    expect(step1.selectedColors[0]).toBe('purple');
    expect(step1.playerNames[0]).toBe('Alice');
    expect(step1.playerNames[1]).toBe('Bot Alpha');
    expect(step1.types.slice(0, 6)).toEqual(['human', 'computer', 'human', 'computer', 'human', 'computer']);
    expect(step1.profileIds[0]).toBe('profile-00000000-0000-4000-8000-000000000001');
    expect(step1.seatDifficulties[1]).toBe('hard');
    expect(step1.seatDifficulties[3]).toBe('easy');

    // Switch 8P -> 2P: invalid 'purple' color on seat 0 is replaced by a valid classic color,
    // custom names & profile are preserved, and expanded seat difficulties are completely cleared.
    const step2 = reconcileSetupState({
      previousCount: 8,
      nextCount: 2,
      entryMode: 'offline',
      selectedColors: step1.selectedColors,
      playerNames: step1.playerNames,
      types: step1.types,
      profileIds: step1.profileIds,
      seatDifficulties: step1.seatDifficulties,
      gameMode: 'classic'
    });
    expect(step2.board.boardId).toBe('classic-square');
    expect(step2.selectedColors).toHaveLength(2);
    expect(step2.selectedColors.every(c => step2.board.availableColors.includes(c))).toBe(true);
    expect(new Set(step2.selectedColors).size).toBe(2);
    expect(step2.playerNames).toEqual(['Alice', 'Bot Alpha']);
    expect(step2.types).toEqual(['human', 'computer']);
    expect(step2.profileIds).toEqual(['profile-00000000-0000-4000-8000-000000000001', null]);
    expect(step2.seatDifficulties).toEqual([]);

    // Switch 2P Advantage -> 6P: gameMode forced back to classic (fair dice)
    const step3 = reconcileSetupState({
      previousCount: 2,
      nextCount: 6,
      entryMode: 'offline',
      selectedColors: ['red', 'yellow'],
      playerNames: ['Red Player', 'Yellow Player'],
      types: ['human', 'computer'],
      profileIds: [null, null],
      seatDifficulties: [],
      gameMode: 'advantage'
    });
    expect(step3.gameMode).toBe('classic');
    expect(step3.board.boardId).toBe('hexagonal-arena');
    expect(step3.types).toEqual(['human', 'computer', 'computer', 'computer', 'computer', 'computer']);

    // Verify default seat type helper across all 3 modes
    expect(defaultSeatTypesForMode('friends', 6)).toEqual([
      'human',
      'human',
      'human',
      'human',
      'human',
      'human'
    ]);
    expect(defaultSeatTypesForMode('computer', 8)).toEqual([
      'human',
      'computer',
      'computer',
      'computer',
      'computer',
      'computer',
      'computer',
      'computer'
    ]);
  });
});

describe('Home UI Simplification, 15 Game Configurations & Saved-Match Compatibility', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('displays only the three primary game modes on Home and zero manual arena selectors on Home or Setup', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.home-arenas')).toBeNull();
    expect(host.querySelector('.arena-mode-row')).toBeNull();

    const modeLabels = Array.from(
      host.querySelectorAll<HTMLElement>('.home-actions button .btn-label')
    ).map(el => el.textContent?.trim());
    expect(modeLabels).toEqual(['Play Offline', 'Play with Friends', 'Play vs Computer']);

    const homeText = host.querySelector('.home-screen')?.textContent ?? '';
    for (const removed of REMOVED_ARENA_LABELS) {
      expect(homeText).not.toContain(removed);
    }

    // Enter Setup via Play Offline and verify zero manual arena selectors and none of the 5 arena names
    host.querySelector<HTMLButtonElement>('.home-actions > button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('.arena-mode-row')).toBeNull();

    const playerCountSelect = host.querySelector<HTMLSelectElement>('select[name="playerCount"]')!;
    expect(playerCountSelect).not.toBeNull();
    const optionValues = Array.from(playerCountSelect.options).map(opt => Number(opt.value));
    expect(optionValues).toEqual([2, 3, 4, 5, 6, 7, 8]);

    for (const count of SUPPORTED_PLAYER_COUNTS) {
      playerCountSelect.value = String(count);
      playerCountSelect.dispatchEvent(new Event('change'));
      fixture.detectChanges();

      const setupText = host.querySelector('.setup-screen')?.textContent ?? '';
      for (const removed of REMOVED_ARENA_LABELS) {
        expect(setupText).not.toContain(removed);
      }
      expect(host.querySelectorAll('.player-row')).toHaveLength(count);
      const previewImg = host.querySelector<HTMLImageElement>('.setup-board-preview-icon')!;
      expect(previewImg.getAttribute('src')).toBe(resolveAutomaticBoard(count).previewAsset);
    }
  });

  it('validates all 21 supported game configurations (3 modes × 7 player counts 2–8) end-to-end', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    const entryActions: { mode: SetupEntryMode; enter: () => void }[] = [
      { mode: 'offline', enter: () => app.setup(0) },
      { mode: 'friends', enter: () => app.setupFriendsPassAndPlay() },
      { mode: 'computer', enter: () => app.setupVsComputer() }
    ];

    for (const { mode, enter } of entryActions) {
      for (const count of SUPPORTED_PLAYER_COUNTS) {
        localStorage.clear();
        app.backHome();
        enter();
        app.setPlayerCount(count);
        fixture.detectChanges();

        expect(app.screen).toBe('setup');
        expect(app.playerCount).toBe(count);
        expect(app.setupColors).toHaveLength(count);
        expect(new Set(app.setupColors).size).toBe(count);
        expect(host.querySelectorAll('.player-row')).toHaveLength(count);

        if (mode === 'friends') {
          expect(app.humanSeatCount).toBe(count);
          expect(app.computerSeatCount).toBe(0);
        } else if (mode === 'computer') {
          expect(app.humanSeatCount).toBe(1);
          expect(app.computerSeatCount).toBe(count - 1);
          expect(app.types[0]).toBe('human');
          expect(app.types.slice(1, count).every(t => t === 'computer')).toBe(true);
        } else {
          // Verify Play Offline supports custom human + computer mix at every player count
          app.onPlayerTypeChange(count - 1, 'computer');
          expect(app.humanSeatCount).toBe(count - 1);
          expect(app.computerSeatCount).toBe(1);
        }

        const expectedBoard = resolveAutomaticBoard(count);
        expect(app.resolvedBoard.boardId).toBe(expectedBoard.boardId);

        app.startGame();
        app.turnManager.cancelBotSchedule();
        fixture.detectChanges();

        expect(app.screen).toBe('game');
        expect(app.engine.boardId).toBe(expectedBoard.boardId);
        expect(app.engine.boardVersion).toBe(expectedBoard.boardVersion);
        expect(app.engine.players).toHaveLength(count);
        for (const player of app.engine.players) {
          expect(player.tokens).toEqual([-1, -1, -1, -1]);
          expect(expectedBoard.availableColors).toContain(player.color);
        }

        if (count <= 4) {
          expect(host.querySelector('app-ludo-board')).not.toBeNull();
          expect(host.querySelector('app-radial-board')).toBeNull();
          expect(host.querySelectorAll('.quadrant-inactive')).toHaveLength(4 - count);
        } else {
          await vi.waitFor(
            () => {
              fixture.detectChanges();
              expect(host.querySelector('app-radial-board')).not.toBeNull();
            },
            { timeout: 3000, interval: 25 }
          );
          expect(host.querySelector('app-ludo-board')).toBeNull();
          expect(host.querySelectorAll('app-radial-board app-player-panel')).toHaveLength(count);
          expect(host.querySelectorAll('app-radial-board .radial-token')).toHaveLength(count * 4);
          expect(host.querySelectorAll('app-radial-board .seat-inactive')).toHaveLength(
            expectedBoard.inactiveSeats
          );
        }
      }
    }
  });

  it('prevents stale board or seat state during rapid player-count oscillation and preserves restored legacy saved matches', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    fixture.detectChanges();

    app.setupVsComputer();
    const sequence: SupportedPlayerCount[] = [2, 8, 5, 3, 7, 6, 4, 5, 7, 8, 2, 6, 3, 4];
    for (const count of sequence) {
      app.setPlayerCount(count);
      const expected = resolveAutomaticBoard(count);
      expect(app.resolvedBoard.boardId).toBe(expected.boardId);
      expect(app.selectedColors).toHaveLength(count);
      expect(app.playerNames).toHaveLength(count);
      expect(app.types).toHaveLength(count);
      expect(app.profileIds).toHaveLength(count);
      expect(app.humanSeatCount).toBe(1);
      expect(app.computerSeatCount).toBe(count - 1);
      expect(app.selectedColors.every(c => expected.availableColors.includes(c))).toBe(true);
      expect(app.canStartGame()).toBe(true);
    }

    // Backward compatibility: restoring a persisted legacy v1-ruleset / boardVersion-1 6-player match
    // must keep its exact recorded board configuration and ruleset untouched.
    const savedLegacyExpanded: PersistedGameV2 = {
      version: 2,
      sessionId: 'sess-legacy-6p-preserve',
      revision: 9,
      metadata: { createdAt: 1000, updatedAt: 2000 },
      configuration: {
        boardId: 'hexagonal-arena',
        boardVersion: 1,
        ruleset: 'traditional-v2',
        players: [
          { id: 1, name: 'Saved P1', color: 'red', type: 'human' },
          { id: 2, name: 'Saved P2', color: 'green', type: 'computer' },
          { id: 3, name: 'Saved P3', color: 'yellow', type: 'computer' },
          { id: 4, name: 'Saved P4', color: 'blue', type: 'computer' },
          { id: 5, name: 'Saved P5', color: 'purple', type: 'computer' },
          { id: 6, name: 'Saved P6', color: 'orange', type: 'computer' }
        ],
        gameMode: 'classic',
        advantagePreset: 'strong',
        difficulty: 'medium',
        maxConsecutiveSixes: 3,
        extraTurnOnCapture: true
      },
      engine: {
        players: [
          { id: 1, name: 'Saved P1', color: 'red', type: 'human', tokens: [4, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Saved P2', color: 'green', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 3, name: 'Saved P3', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 4, name: 'Saved P4', color: 'blue', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 5, name: 'Saved P5', color: 'purple', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 6, name: 'Saved P6', color: 'orange', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        dice: null,
        consecutiveSixes: 0,
        ranking: [],
        history: [],
        stats: { totalRolls: 2, totalMoves: 1, totalCaptures: 0, totalSixes: 1 }
      },
      presentation: { diceDisplayByPlayer: [[1, 4]] }
    };

    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(savedLegacyExpanded));
    const resumed = app.resumeSavedMatch();
    app.turnManager.cancelBotSchedule();
    expect(resumed).toBe(true);
    expect(app.screen).toBe('game');
    expect(app.engine.boardId).toBe('hexagonal-arena');
    expect(app.engine.boardVersion).toBe(1);
    expect(app.engine.players[0].tokens[0]).toBe(4);
    expect(app.engine.players[0].name).toBe('Saved P1');
  });
});
