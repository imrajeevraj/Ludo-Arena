import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/app';
import { GameEngine, SAFE_SQUARES } from '../../../app/core/engine/game-engine';
import { Player } from '../../../app/core/models/game.models';
import { BotPlayerService } from '../../../app/core/services/bot-player.service';

describe('Phase 00 Regression — Bot Authorization & Hard AI Scoring (REC-001, REC-008)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App] });
  });

  it('REC-001a: App.selectToken blocks unauthenticated human token selection during a computer turn', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;

    app.setup(1); // Player 1 = Human (Red), Player 2 = Computer (Yellow)
    app.startGame();

    // Put Computer (index 1) in SELECTING_TOKEN with two legal moves
    app.turnManager.cancelBotSchedule();
    app.engine.currentPlayerIndex = 1;
    app.engine.players[1].tokens = [0, 10, -1, -1];
    app.engine.dice = 3;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0, 1];
    app.coordinator.restoreWaitingForTokenSelection();

    // Simulate human clicking Token 0 (which is suboptimal compared to bot choice Token 1)
    await app.selectToken(0);

    // Computer's tokens must remain untouched by direct human UI invocation
    expect(app.engine.players[1].tokens).toEqual([0, 10, -1, -1]);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
  });

  it('REC-001b: LudoBoardComponent does not mark computer tokens as user-selectable on board cells', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.setup(1);
    app.startGame();
    app.turnManager.cancelBotSchedule();

    app.engine.currentPlayerIndex = 1; // Computer player
    app.engine.players[1].tokens = [0, -1, -1, -1];
    app.engine.dice = 4;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.revision.update(v => v + 1);
    fixture.detectChanges();

    const selectableButtons = (fixture.nativeElement as HTMLElement).querySelectorAll('button.can-select');
    expect(selectableButtons.length).toBe(0);
  });

  it('REC-008: Hard AI does not award +60 capture bonus for landing on an opponent on a protected safe square', () => {
    const engine = new GameEngine();
    const players: Player[] = [
      { id: 1, name: 'Red Bot', color: 'red', type: 'computer', tokens: [5, 40, -1, -1], finished: 0, captured: 0 },
      { id: 2, name: 'Green', color: 'green', type: 'human', tokens: [47, -1, -1, -1], finished: 0, captured: 0 }
    ];
    engine.start(players);
    engine.players[0].tokens = [5, 40, -1, -1];
    // Green at pos 47 maps to COMMON_PATH[(13 + 47) % 52] = COMMON_PATH[8] = [2,6] (safe star square!)
    engine.players[1].tokens = [47, -1, -1, -1];
    engine.dice = 3;
    engine.phase = 'SELECTING_TOKEN';

    const safeTarget = engine.getCoordinate('red', 8)!;
    expect(SAFE_SQUARES.has(`${safeTarget[0]},${safeTarget[1]}`)).toBe(true);
    expect(engine.previewCaptures(0, 3)).toEqual([]); // Confirm capture is impossible

    const bot = new BotPlayerService();
    // Token 1 advances to 43 (closer to home), whereas Token 0 lands on 8 ([2,6] safe star, 0 captures)
    expect(bot.chooseMove(engine, 'hard')).toBe(1);
  });

  it('P01.3 / REC-022: Stale bot timers cannot act after restart, new session, or on a human turn', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.diceAnimation.timeScale = 0;
    app.tokenAnimation.timeScale = 0;
    app.turnManager.botRollDelayMs = 40;
    app.turnManager.botSelectDelayMs = 40;

    // Start an all-computer match so Seat 0 (Computer) immediately schedules a roll timer
    app.setup(0);
    app.types = ['computer', 'computer', 'computer', 'computer'];
    app.startGame();
    expect(app.turnManager.hasPendingBotSchedule()).toBe(true);

    // Immediately switch to a new all-human match BEFORE the 40ms bot timer fires
    app.setup(0);
    app.types = ['human', 'human', 'human', 'human'];
    app.startGame();
    expect(app.turnManager.hasPendingBotSchedule()).toBe(false);

    await new Promise(resolve => setTimeout(resolve, 70));

    // Human match must remain untouched in WAITING_FOR_ROLL at Player 1
    expect(app.engine.currentPlayerIndex).toBe(0);
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    expect(app.engine.dice).toBeNull();

    // Computer-origin actions on a human turn must also be rejected
    await app.rollDice(1, 'computer');
    expect(app.engine.phase).toBe('WAITING_FOR_ROLL');
    app.engine.players[0].tokens[0] = 0;
    app.engine.dice = 2;
    app.engine.phase = 'SELECTING_TOKEN';
    app.validTokens = [0];
    app.coordinator.restoreWaitingForTokenSelection();
    await app.selectToken(0, 'computer');
    expect(app.engine.players[0].tokens[0]).toBe(0);
    expect(app.engine.phase).toBe('SELECTING_TOKEN');
  });
});
