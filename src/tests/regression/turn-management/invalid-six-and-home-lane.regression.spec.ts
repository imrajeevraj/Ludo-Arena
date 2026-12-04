import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/app';
import { createAIStateSnapshot } from '../../../app/core/ai/engine/ai-state-snapshot';
import { SimulationEngine } from '../../../app/core/ai/simulation/simulation-engine';
import { LEGACY_RULESET, RulesetVersion, TRADITIONAL_RULESET } from '../../../app/core/engine/board-routes';
import { resolveAutomaticBoard } from '../../../app/core/engine/board-selection';
import { GameEngine } from '../../../app/core/engine/game-engine';
import {
  BoardType,
  Player,
  SUPPORTED_PLAYER_COUNTS,
  SupportedPlayerCount,
  ValidDiceValue
} from '../../../app/core/models/game.models';
import { PersistedGameV2, SAVE_STORAGE_KEY } from '../../../app/core/models/persistence.models';
import { validatePersistedGameV2 } from '../../../app/core/persistence/game-save-validator';

function createConfiguredEngine(
  count: SupportedPlayerCount,
  ruleset: RulesetVersion = TRADITIONAL_RULESET,
  allBots = false
): GameEngine {
  const cfg = resolveAutomaticBoard(count);
  const effectiveRuleset = cfg.boardId === 'classic-square' ? ruleset : TRADITIONAL_RULESET;
  const engine = new GameEngine(3, true, effectiveRuleset, cfg.boardId, cfg.boardVersion);
  const players: Player[] = cfg.defaultColors.map((color, idx) => ({
    id: idx + 1,
    name: `${color.toUpperCase()} ${idx + 1}`,
    color,
    type: allBots || idx === 1 ? 'computer' : 'human',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
  engine.start(players, cfg.boardId);
  return engine;
}

function setPlayerTokens(engine: GameEngine, playerIndex: number, tokens: [number, number, number, number]): void {
  const finish = engine.route.finish;
  engine.players[playerIndex].tokens = [...tokens];
  engine.players[playerIndex].finished = tokens.filter(pos => pos === finish).length;
}

describe('Invalid Six, Home-Lane Validation & Turn Resolution Regression Suite', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('1. terminates turn with zero bonus roll when 1 remaining token needs 1..5 steps and rolls 6 (engine + AI parity)', () => {
    for (const remainingSteps of [1, 2, 3, 4, 5]) {
      const engine = createConfiguredEngine(4, TRADITIONAL_RULESET);
      const finish = engine.route.finish;
      setPlayerTokens(engine, 0, [finish - remainingSteps, finish, finish, finish]);

      const beforeSnap = createAIStateSnapshot(engine);
      const simEval = SimulationEngine.evaluateRoll(beforeSnap, 6);

      expect(engine.legalMoves(6)).toEqual([]);
      expect(engine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
      expect(engine.currentPlayerIndex).toBe(1);
      expect(engine.phase).toBe('WAITING_FOR_ROLL');
      expect(engine.dice).toBeNull();
      expect(engine.consecutiveSixes).toBe(0);
      expect(engine.accounting[0].sixBonuses).toBe(0);
      expect(engine.automaticToken()).toBeUndefined();

      expect(simEval.outcome).toBe('NO_LEGAL_MOVES');
      expect(createAIStateSnapshot(engine)).toEqual(simEval.state);
    }
  });

  it('2. validates two remaining tokens with different Home distances independently (2 steps vs 4 steps)', () => {
    const cases: { dice: ValidDiceValue; expectedLegal: number[]; expectTurnAdvance: boolean }[] = [
      { dice: 1, expectedLegal: [0, 1], expectTurnAdvance: false },
      { dice: 2, expectedLegal: [0, 1], expectTurnAdvance: false },
      { dice: 3, expectedLegal: [1], expectTurnAdvance: false },
      { dice: 4, expectedLegal: [1], expectTurnAdvance: false },
      { dice: 5, expectedLegal: [], expectTurnAdvance: true },
      { dice: 6, expectedLegal: [], expectTurnAdvance: true }
    ];

    for (const { dice, expectedLegal, expectTurnAdvance } of cases) {
      const engine = createConfiguredEngine(4, TRADITIONAL_RULESET);
      const finish = engine.route.finish;
      setPlayerTokens(engine, 0, [finish - 2, finish - 4, finish, finish]);

      expect(engine.legalMoves(dice)).toEqual(expectedLegal);
      const simEval = SimulationEngine.evaluateRoll(createAIStateSnapshot(engine), dice);
      const outcome = engine.evaluateRoll(dice);

      if (expectTurnAdvance) {
        expect(outcome).toBe('NO_LEGAL_MOVES');
        expect(engine.currentPlayerIndex).toBe(1);
        expect(engine.phase).toBe('WAITING_FOR_ROLL');
        expect(engine.consecutiveSixes).toBe(0);
        expect(engine.dice).toBeNull();
      } else {
        expect(outcome).toBe('SELECTING_TOKEN');
        expect(engine.currentPlayerIndex).toBe(0);
        expect(engine.phase).toBe('SELECTING_TOKEN');
        expect(engine.dice).toBe(dice);
      }
      expect(createAIStateSnapshot(engine)).toEqual(simEval.state);
    }
  });

  it('3 & 4. validates three and four remaining tokens inside the final Home lane and passes on overshooting dice including 6', () => {
    // 3 tokens inside final Home lane needing 1, 2, 4 steps (token 4 finished)
    const threeLaneEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    const fin = threeLaneEngine.route.finish;
    setPlayerTokens(threeLaneEngine, 0, [fin - 1, fin - 2, fin - 4, fin]);
    expect(threeLaneEngine.legalMoves(1)).toEqual([0, 1, 2]);
    expect(threeLaneEngine.legalMoves(2)).toEqual([1, 2]);
    expect(threeLaneEngine.legalMoves(4)).toEqual([2]);
    expect(threeLaneEngine.legalMoves(5)).toEqual([]);
    expect(threeLaneEngine.legalMoves(6)).toEqual([]);
    expect(threeLaneEngine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
    expect(threeLaneEngine.currentPlayerIndex).toBe(1);
    expect(threeLaneEngine.consecutiveSixes).toBe(0);

    // 4 tokens inside final Home lane needing 1, 2, 3, 5 steps
    const fourLaneEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    setPlayerTokens(fourLaneEngine, 0, [fin - 1, fin - 2, fin - 3, fin - 5]);
    expect(fourLaneEngine.legalMoves(1)).toEqual([0, 1, 2, 3]);
    expect(fourLaneEngine.legalMoves(3)).toEqual([2, 3]);
    expect(fourLaneEngine.legalMoves(5)).toEqual([3]);
    expect(fourLaneEngine.legalMoves(6)).toEqual([]);
    expect(fourLaneEngine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
    expect(fourLaneEngine.currentPlayerIndex).toBe(1);
    expect(fourLaneEngine.consecutiveSixes).toBe(0);
  });

  it('5, 6 & 7. rejects all overshooting dice values, accepts smaller valid dice (preserving auto-move), and handles exact Home arrival', () => {
    const engine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    const fin = engine.route.finish;

    // Max remaining distance is 2 -> dice 3, 4, 5, 6 all overshoot and pass turn
    for (const badDice of [3, 4, 5, 6] as ValidDiceValue[]) {
      const e = createConfiguredEngine(4, TRADITIONAL_RULESET);
      setPlayerTokens(e, 0, [fin - 2, fin, fin, fin]);
      expect(e.evaluateRoll(badDice)).toBe('NO_LEGAL_MOVES');
      expect(e.currentPlayerIndex).toBe(1);
      expect(e.automaticToken()).toBeUndefined();
    }

    // Valid smaller dice (1 on distance 4) preserves single-active-token automatic movement
    setPlayerTokens(engine, 0, [fin - 4, fin, fin, fin]);
    expect(engine.evaluateRoll(1)).toBe('SELECTING_TOKEN');
    expect(engine.automaticToken()).toBe(0);
    const smallMove = engine.move(0, 1, 'automatic');
    expect(smallMove.finished).toBe(false);
    engine.resolveTurn(1, smallMove.captures, smallMove.finished);
    expect(engine.currentPlayerIndex).toBe(1);

    // Exact Home arrival when player still has another unfinished token earns bonus roll
    const exactEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    setPlayerTokens(exactEngine, 0, [fin - 3, 10, fin, fin]);
    expect(exactEngine.evaluateRoll(3)).toBe('SELECTING_TOKEN');
    const exactOutcome = exactEngine.move(0, 3, 'human');
    expect(exactOutcome.finished).toBe(true);
    exactEngine.resolveTurn(3, exactOutcome.captures, exactOutcome.finished);
    expect(exactEngine.currentPlayerIndex).toBe(0);
    expect(exactEngine.phase).toBe('WAITING_FOR_ROLL');
  });

  it('8 & 9. keeps 6 valid when a token remains in the yard OR on the outer track (never auto-moved on 6)', () => {
    // 8. Token 0 stuck 2 steps from Home, Token 3 still in starting yard (-1) -> 6 releases yard token manually
    const yardEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    const fin = yardEngine.route.finish;
    setPlayerTokens(yardEngine, 0, [fin - 2, fin, fin, -1]);
    expect(yardEngine.legalMoves(6)).toEqual([3]);
    expect(yardEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    expect(yardEngine.automaticToken()).toBeUndefined(); // manual selection preserved on 6
    const rel = yardEngine.move(3, 6, 'human');
    yardEngine.resolveTurn(6, rel.captures, rel.finished);
    expect(yardEngine.players[0].tokens[3]).toBe(0);
    expect(yardEngine.currentPlayerIndex).toBe(0); // bonus roll granted AFTER legal 6 move committed!
    expect(yardEngine.consecutiveSixes).toBe(1);

    // 9. Token 0 stuck 2 steps from Home, Token 1 on outer track (pos 10) -> 6 moves ONLY Token 1 and grants bonus roll
    const trackEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    setPlayerTokens(trackEngine, 0, [fin - 2, 10, fin, fin]);
    expect(trackEngine.legalMoves(6)).toEqual([1]);
    expect(trackEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    expect(trackEngine.automaticToken()).toBeUndefined();
    const moved = trackEngine.move(1, 6, 'human');
    trackEngine.resolveTurn(6, moved.captures, moved.finished);
    expect(trackEngine.players[0].tokens[1]).toBe(16);
    expect(trackEngine.currentPlayerIndex).toBe(0);
    expect(trackEngine.consecutiveSixes).toBe(1);
  });

  it('10, 11 & 12. enforces 1st/2nd/3rd consecutive sixes, cancels bonus streak on subsequent invalid six, and denies bonus on final 4th token finish', () => {
    // 10. 1st, 2nd, and 3rd consecutive sixes
    const streakEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    setPlayerTokens(streakEngine, 0, [0, 10, -1, -1]);
    expect(streakEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    let m = streakEngine.move(0, 6, 'human');
    streakEngine.resolveTurn(6, m.captures, m.finished);
    expect(streakEngine.currentPlayerIndex).toBe(0);
    expect(streakEngine.consecutiveSixes).toBe(1);

    expect(streakEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    m = streakEngine.move(0, 6, 'human');
    streakEngine.resolveTurn(6, m.captures, m.finished);
    expect(streakEngine.currentPlayerIndex).toBe(0);
    expect(streakEngine.consecutiveSixes).toBe(2);

    // 3rd consecutive six forfeits turn and resets consecutiveSixes
    expect(streakEngine.evaluateRoll(6)).toBe('CONSECUTIVE_SIXES_FORFEIT');
    expect(streakEngine.currentPlayerIndex).toBe(1);
    expect(streakEngine.consecutiveSixes).toBe(0);

    // 11. Invalid six immediately after a previously valid bonus roll resets streak and passes turn!
    const postBonusEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    const fin = postBonusEngine.route.finish;
    // Start at fin - 8: first 6 moves legally to fin - 2 (bonus roll granted, consecutiveSixes = 1)
    setPlayerTokens(postBonusEngine, 0, [fin - 8, fin, fin, fin]);
    expect(postBonusEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    const firstMove = postBonusEngine.move(0, 6, 'human');
    postBonusEngine.resolveTurn(6, firstMove.captures, firstMove.finished);
    expect(postBonusEngine.players[0].tokens[0]).toBe(fin - 2);
    expect(postBonusEngine.currentPlayerIndex).toBe(0);
    expect(postBonusEngine.consecutiveSixes).toBe(1);

    // Bonus roll is another 6, now unusable (only 2 steps left!) -> MUST immediately end turn & reset streak!
    const simPostBonus = SimulationEngine.evaluateRoll(createAIStateSnapshot(postBonusEngine), 6);
    expect(postBonusEngine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
    expect(postBonusEngine.currentPlayerIndex).toBe(1);
    expect(postBonusEngine.consecutiveSixes).toBe(0);
    expect(postBonusEngine.dice).toBeNull();
    expect(createAIStateSnapshot(postBonusEngine)).toEqual(simPostBonus.state);

    // 12. Player finishing their final (4th) token on a 6 must NOT receive another turn
    const finishEngine = createConfiguredEngine(4, TRADITIONAL_RULESET);
    setPlayerTokens(finishEngine, 0, [fin - 6, fin, fin, fin]);
    expect(finishEngine.evaluateRoll(6)).toBe('SELECTING_TOKEN');
    const finalMove = finishEngine.move(0, 6, 'human');
    expect(finalMove.finished).toBe(true);
    finishEngine.resolveTurn(6, finalMove.captures, finalMove.finished);
    expect(finishEngine.players[0].finished).toBe(4);
    expect(finishEngine.ranking).toEqual([1]);
    expect(finishEngine.currentPlayerIndex).toBe(1); // NEVER stays on finished player!
    expect(finishEngine.consecutiveSixes).toBe(0);
  });

  it('13 & 14. handles Human & AI invalid-six UI transitions, cancels pending AI actions, and recovers cleanly after save/refresh/pendingRoll', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0.05;
    app.tokenAnimation.timeScale = 0.05;
    fixture.detectChanges();

    // Play vs Computer (Human seat 0, Computer seat 1)
    app.setupVsComputer(2);
    app.startGame();
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();

    const fin = app.engine.route.finish;
    setPlayerTokens(app.engine, 0, [fin - 2, fin, fin, fin]);
    setPlayerTokens(app.engine, 1, [fin - 3, fin, fin, fin]);
    app.engine.consecutiveSixes = 1; // simulate coming off a valid bonus roll

    // 13a. Human rolls unusable 6 -> dice settles -> "No valid move. Turn passed." -> advances to Computer!
    const rollSpy = vi.spyOn(app.diceService, 'roll').mockReturnValue(6);
    await app.rollDice(1, 'human');
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();

    expect(app.announcement).toBe('No valid move. Turn passed.');
    expect(app.validTokens).toEqual([]);
    expect(app.engine.currentPlayerIndex).toBe(1);
    expect(app.engine.consecutiveSixes).toBe(0);
    expect(app.engine.dice).toBeNull();
    expect(app.sessionStore.pendingRoll()).toBeNull();

    // Verify persisted snapshot immediately after invalid six restores straight to Player 2
    const savedRaw = localStorage.getItem(SAVE_STORAGE_KEY)!;
    const saved = JSON.parse(savedRaw) as PersistedGameV2;
    expect(validatePersistedGameV2(saved).valid).toBe(true);
    expect(saved.engine.currentPlayerIndex).toBe(1);
    expect(saved.engine.consecutiveSixes).toBe(0);
    expect(saved.engine.dice).toBeNull();
    expect(saved.engine.pendingRoll).toBeUndefined();

    // Tampered save claiming SELECTING_TOKEN with dice 6 when no token can move is rejected
    const tampered = structuredClone(saved);
    tampered.engine.phase = 'SELECTING_TOKEN';
    tampered.engine.dice = 6;
    expect(validatePersistedGameV2(tampered)).toEqual({
      valid: false,
      reason: 'SELECTING_TOKEN_NO_LEGAL_MOVES'
    });

    // 13b. AI rolls unusable 6 -> immediately passes back to Human without retrying or sticking!
    await app.rollDice(2, 'computer');
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();

    expect(app.announcement).toBe('No valid move. Turn passed.');
    expect(app.validTokens).toEqual([]);
    expect(app.engine.currentPlayerIndex).toBe(0);
    expect(app.engine.consecutiveSixes).toBe(0);

    // 14. Crash/restart recovery with pendingRoll = invalid 6 resolves cleanly to next player without bonus roll
    app.backHome();
    const pendingCrashSnap = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    pendingCrashSnap.engine.currentPlayerIndex = 0;
    pendingCrashSnap.engine.phase = 'WAITING_FOR_ROLL';
    pendingCrashSnap.engine.consecutiveSixes = 1;
    pendingCrashSnap.engine.pendingRoll = { playerId: 1, dice: 6 };
    expect(validatePersistedGameV2(pendingCrashSnap).valid).toBe(true);

    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(pendingCrashSnap));
    app.sessionFacade.refreshStoredSummaries();
    expect(app.resumeSavedMatch()).toBe(true);
    app.turnManager.cancelBotSchedule();
    fixture.detectChanges();

    expect(app.engine.currentPlayerIndex).toBe(1);
    expect(app.engine.consecutiveSixes).toBe(0);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(app.sessionStore.pendingRoll()).toBeNull();
    expect(app.announcement).toBe('No valid move. Turn passed.');
    const persistedAfterRecovery = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as PersistedGameV2;
    expect(persistedAfterRecovery.engine.currentPlayerIndex).toBe(1);
    expect(persistedAfterRecovery.engine.consecutiveSixes).toBe(0);
    expect(persistedAfterRecovery.engine.pendingRoll).toBeUndefined();

    rollSpy.mockRestore();
  });

  it('15 & 16. skips finished, inactive, and forfeited seats and enforces dynamic canonical finish across all 2–8 players & Classic/Hexagonal/Octagonal boards', () => {
    // 15. 5P Hexagonal (1 inactive seat on 6-seat board) with Seat 1 finished and Seat 2 forfeited:
    // Seat 0 rolling invalid 6 must skip Seat 1 (finished) & Seat 2 (forfeited) and land directly on Seat 3!
    const hex5 = createConfiguredEngine(5, TRADITIONAL_RULESET);
    const hexFinish = hex5.route.finish;
    setPlayerTokens(hex5, 0, [hexFinish - 1, hexFinish, hexFinish, hexFinish]);
    setPlayerTokens(hex5, 1, [hexFinish, hexFinish, hexFinish, hexFinish]);
    hex5.players[1].status = 'finished';
    hex5.ranking = [hex5.players[1].id];
    expect(hex5.forfeitPlayer(hex5.players[2].id).ok).toBe(true);

    expect(hex5.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
    expect(hex5.currentPlayerIndex).toBe(3);
    expect(hex5.currentPlayer.id).toBe(4);
    expect(hex5.consecutiveSixes).toBe(0);

    // 16. Verify EVERY supported player count (2..8) and BOTH Classic Legacy & Traditional + Hexagonal + Octagonal!
    const seenBoards = new Set<BoardType>();
    const seenFinishes = new Set<number>();

    for (const count of SUPPORTED_PLAYER_COUNTS) {
      const rulesets: RulesetVersion[] =
        count <= 4 ? [LEGACY_RULESET, TRADITIONAL_RULESET] : [TRADITIONAL_RULESET];

      for (const ruleset of rulesets) {
        const engine = createConfiguredEngine(count, ruleset);
        const finish = engine.route.finish;
        seenBoards.add(engine.boardId);
        seenFinishes.add(finish);

        // Verify dynamic canonical finish path length matches board geometry (never hardcoded!)
        expect(engine.getCoordinate(engine.players[0].color, finish)).not.toBeNull();
        expect(engine.getCoordinate(engine.players[0].color, finish + 1)).toBeNull();

        // All unfinished tokens inside home lane needing 1..5 steps -> roll 6 MUST immediately advance turn!
        setPlayerTokens(engine, 0, [finish - 2, finish - 5, finish, finish]);
        engine.consecutiveSixes = 1;
        const simBefore = createAIStateSnapshot(engine);
        const simAfter = SimulationEngine.evaluateRoll(simBefore, 6);

        expect(engine.evaluateRoll(6)).toBe('NO_LEGAL_MOVES');
        expect(engine.currentPlayerIndex).toBe(1);
        expect(engine.phase).toBe('WAITING_FOR_ROLL');
        expect(engine.consecutiveSixes).toBe(0);
        expect(engine.dice).toBeNull();
        expect(createAIStateSnapshot(engine)).toEqual(simAfter.state);

        // Also verify rollNoMove(6) directly never awards a bonus roll
        const noMoveEngine = createConfiguredEngine(count, ruleset);
        setPlayerTokens(noMoveEngine, 0, [finish - 1, finish, finish, finish]);
        noMoveEngine.consecutiveSixes = 1;
        noMoveEngine.rollNoMove(6);
        expect(noMoveEngine.currentPlayerIndex).toBe(1);
        expect(noMoveEngine.consecutiveSixes).toBe(0);
      }
    }

    expect(seenBoards).toEqual(new Set(['classic-square', 'hexagonal-arena', 'octagonal-arena']));
    // 4 distinct canonical finish indices: Classic Legacy (57), Classic Traditional (56), Hexagonal (82), Octagonal (108)
    expect(seenFinishes.size).toBe(4);
  });
});
