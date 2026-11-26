import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LudoBoardComponent } from './features/game/ludo-board.component';
import { WinnerCelebrationComponent } from './features/game/winner-celebration.component';
import { AnimationCoordinatorService } from './core/services/animation-coordinator.service';
import { DiceAnimationService } from './core/services/dice-animation.service';
import { DiceProbabilityService, isValidCustomSixPercent } from './core/services/dice.service';
import { GameAudioService } from './core/services/game-audio.service';
import { BotPlayerService } from './core/services/bot-player.service';
import { GameEngineService } from './core/services/game-engine.service';
import { GamePersistenceService } from './core/services/game-persistence.service';
import { TokenAnimationService } from './core/services/token-animation.service';
import { BotScheduleContext, TurnManagerService } from './core/services/turn-manager.service';
import { VisualEffectsService } from './core/services/visual-effects.service';
import { isValidDiceValue, isValidTokenIndex } from './core/engine/game-engine';
import { PersistedGame, validatePersistedGame } from './core/engine/game-save-validator';
import { ActionOrigin, Difficulty, Player, PlayerColor, PlayerType, GameMode } from './core/models/game.models';

const CLOCKWISE_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, LudoBoardComponent, WinnerCelebrationComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  readonly diceService = inject(DiceProbabilityService);
  readonly diceAnimation = inject(DiceAnimationService);
  readonly tokenAnimation = inject(TokenAnimationService);
  readonly visualEffects = inject(VisualEffectsService);
  readonly coordinator = inject(AnimationCoordinatorService);
  readonly turnManager = inject(TurnManagerService);
  readonly audio = inject(GameAudioService);
  readonly botPlayer = inject(BotPlayerService);
  readonly persistence = inject(GamePersistenceService);
  readonly engine = inject(GameEngineService);
  readonly revision = signal(0);

  screen: 'home' | 'setup' | 'game' = 'home';
  playerCount = 4;
  gameMode: GameMode = 'classic';
  advantagePreset: 'mild' | 'strong' | 'custom' = 'strong';
  difficulty: Difficulty = 'medium';
  maxConsecutiveSixes = 3;
  customBlueSix = 35;
  customRedSix = 8;
  customProbabilityError: string | null = null;
  customProbabilityNotice: string | null = null;
  showRules = false;
  showSettings = false;
  darkTheme = false;
  isFullscreen = false;
  playerNames: string[] = ['Red Player', 'Green Player', 'Yellow Player', 'Blue Player'];
  selectedColors: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
  types: PlayerType[] = ['human', 'human', 'human', 'human'];
  colors: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
  validTokens: number[] = [];
  rolling = false;
  animatingMove = false;
  movingToken: { playerId: number; token: number; color: PlayerColor; row: number; col: number } | null = null;
  displayDice = 1;
  muted = false;
  announcement = 'Welcome to Ludo Arena';
  readonly diceDisplayByPlayer = new Map<number, number>();
  private turnSequence = 0;
  private sessionInitiated = false;

  ngOnInit() {
    this.darkTheme = localStorage.getItem('ludo-arena-theme') === 'dark';
    this.muted = localStorage.getItem('ludo-arena-muted') === 'true';
    this.audio.muted = this.muted;
    // Never clobber a match or setup flow that was already initiated on this App instance before ngOnInit ran
    if (this.sessionInitiated || this.screen !== 'home') {
      return;
    }
    let saved: unknown | null;
    try {
      saved = this.persistence.load();
    } catch (error) {
      console.warn('Saved Ludo game could not be loaded.', error);
      this.persistence.clear();
      return;
    }
    if (saved) {
      try {
        const validation = validatePersistedGame(saved);
        if (!validation.valid) {
          console.warn(`Saved Ludo game rejected (${validation.reason}); discarding corrupt snapshot.`);
          this.persistence.clear();
          this.announcement = 'Previous saved game was invalid and could not be restored.';
          return;
        }
        const state = validation.state;
        // Hydrate engine atomically only after full cross-field validation succeeds (P01.6)
        const hydratedPlayers = state.players.map(player => ({
          ...player,
          name: player.name.trim(),
          tokens: [...player.tokens],
          captured: player.captured ?? 0
        }));
        const hydratedHistory = state.history ? state.history.map(entry => ({ ...entry })) : [];
        const hydratedRanking = state.ranking ? [...state.ranking] : [];
        const hydratedDice = state.phase === 'SELECTING_TOKEN' ? state.dice ?? null : null;

        this.engine.players = hydratedPlayers;
        this.engine.currentPlayerIndex = state.currentPlayerIndex;
        this.engine.history = hydratedHistory;
        this.engine.ranking = hydratedRanking;
        this.engine.phase = state.phase;
        this.engine.dice = hydratedDice;
        this.engine.consecutiveSixes = state.consecutiveSixes ?? 0;
        this.maxConsecutiveSixes = state.maxConsecutiveSixes ?? 3;
        this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
        this.validTokens = hydratedDice !== null ? this.engine.legalMoves(hydratedDice) : [];
        this.screen = 'game';
        this.gameMode = state.gameMode ?? 'classic';
        this.advantagePreset = state.advantagePreset ?? 'strong';
        this.difficulty = state.difficulty ?? 'medium';
        this.customBlueSix = state.customBlueSix ?? 35;
        this.customRedSix = state.customRedSix ?? 8;
        this.applyDicePreset();
        if (state.diceDisplayByPlayer) {
          this.diceDisplayByPlayer.clear();
          for (const [id, value] of state.diceDisplayByPlayer) {
            this.diceDisplayByPlayer.set(id, value);
          }
          this.diceAnimation.setInitialFaces(state.diceDisplayByPlayer);
        }
        if (this.engine.phase === 'SELECTING_TOKEN') {
          this.coordinator.restoreWaitingForTokenSelection();
        } else {
          this.coordinator.cancelAll();
        }
        this.turnSequence++;
        this.turnManager.syncActivePlayer(
          this.engine.currentPlayer.id,
          this.engine.currentPlayer.color
        );
        this.refresh();
        this.scheduleComputerTurn();
      } catch (error) {
        console.warn('Saved Ludo game could not be restored.', error);
        this.persistence.clear();
        this.screen = 'home';
      }
    }
  }

  ngOnDestroy(): void {
    this.cancelAllAnimations();
  }

  setup(opponents: number) {
    this.sessionInitiated = true;
    this.cancelAllAnimations();
    this.screen = 'setup';
    this.types = ['human', 'human', 'human', 'human'];
    if (opponents > 0) {
      this.playerCount = Math.min(4, opponents + 1);
      this.types = ['human', 'computer', 'computer', 'computer'];
    }
    this.resetDefaultColors();
    this.refresh();
  }

  applyYellowVsRedPreset(): void {
    this.playerCount = 2;
    this.selectedColors = ['yellow', 'red', 'green', 'blue'];
    this.playerNames = ['You', 'Bot', 'Green Player', 'Blue Player'];
    this.types = ['human', 'computer', 'computer', 'computer'];
    this.refresh();
  }

  setPlayerCount(count: number) {
    this.playerCount = count;
    this.resetDefaultColors();
    this.refresh();
  }

  setMode(mode: GameMode) {
    this.gameMode = mode;
    this.applyDicePreset();
    this.refresh();
  }

  setAdvantagePreset(preset: 'mild' | 'strong' | 'custom') {
    this.advantagePreset = preset;
    this.applyDicePreset();
    this.refresh();
  }

  applyDicePreset() {
    this.customProbabilityError = null;
    this.customProbabilityNotice = null;
    if (this.gameMode === 'classic') {
      this.diceService.setPreset('fair');
      return;
    }
    if (this.advantagePreset === 'custom') {
      if (
        typeof this.customBlueSix !== 'number' ||
        !Number.isFinite(this.customBlueSix) ||
        typeof this.customRedSix !== 'number' ||
        !Number.isFinite(this.customRedSix)
      ) {
        this.customProbabilityError = 'Enter finite custom six probabilities between 1% and 99%.';
        return;
      }
      const clampedBlue = Math.min(99, Math.max(1, Math.round(this.customBlueSix)));
      const clampedRed = Math.min(99, Math.max(1, Math.round(this.customRedSix)));
      if (clampedBlue !== this.customBlueSix || clampedRed !== this.customRedSix) {
        this.customBlueSix = clampedBlue;
        this.customRedSix = clampedRed;
        this.customProbabilityNotice =
          'Custom six chances must be whole percentages from 1% to 99%; values were adjusted to match active probabilities.';
      }
      this.diceService.setCustomSixPercentages(this.customBlueSix, this.customRedSix);
      return;
    }
    this.diceService.setPreset(this.advantagePreset);
  }

  get activeBlueGreenSixPercent(): number {
    return Math.round(this.diceService.config.blueGreen[6] * 1000) / 10;
  }

  get activeRedYellowSixPercent(): number {
    return Math.round(this.diceService.config.redYellow[6] * 1000) / 10;
  }

  canStartGame(): boolean {
    if (this.playerCount < 2 || this.playerCount > 4) return false;
    if (new Set(this.setupColors).size !== this.playerCount) return false;
    if (this.gameMode === 'advantage' && this.advantagePreset === 'custom') {
      if (
        this.customProbabilityError !== null ||
        !isValidCustomSixPercent(this.customBlueSix) ||
        !isValidCustomSixPercent(this.customRedSix)
      ) {
        return false;
      }
    }
    return true;
  }

  get setupColors(): PlayerColor[] {
    return this.selectedColors.slice(0, this.playerCount);
  }

  isPlayerColorUsed(color: PlayerColor, playerIndex: number): boolean {
    return this.setupColors.some((selected, index) => index !== playerIndex && selected === color);
  }

  private resetDefaultColors() {
    this.selectedColors = this.playerCount === 2
      ? ['red', 'yellow', 'green', 'blue']
      : ['red', 'green', 'yellow', 'blue'];
    this.playerNames = this.selectedColors.map(color => `${color.charAt(0).toUpperCase()}${color.slice(1)} Player`);
  }

  startGame() {
    this.sessionInitiated = true;
    if (this.gameMode === 'advantage' && this.advantagePreset === 'custom') {
      if (!isValidCustomSixPercent(this.customBlueSix) || !isValidCustomSixPercent(this.customRedSix)) {
        this.customProbabilityError = 'Custom six probabilities must be valid numbers between 1% and 99%.';
        this.refresh();
        return;
      }
    }
    if (!this.canStartGame()) {
      this.refresh();
      return;
    }
    this.cancelAllAnimations();
    const players: Player[] = this.setupColors.map((color, i) => {
      const rawName = typeof this.playerNames[i] === 'string' ? this.playerNames[i].trim().slice(0, 40) : '';
      const fallbackName = `${color.charAt(0).toUpperCase()}${color.slice(1)} Player`;
      return {
        id: i + 1,
        name: rawName || fallbackName,
        color,
        type: this.types[i],
        tokens: [-1, -1, -1, -1],
        finished: 0,
        captured: 0
      };
    });
    this.applyDicePreset();
    this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
    this.engine.start(players);
    this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
    this.screen = 'game';
    this.validTokens = [];
    this.diceDisplayByPlayer.clear();
    this.diceAnimation.reset();
    this.turnSequence++;
    this.turnManager.syncActivePlayer(
      this.engine.currentPlayer.id,
      this.engine.currentPlayer.color
    );
    this.announcement = `${this.engine.currentPlayer.name}'s turn`;
    this.save();
    this.scheduleComputerTurn();
    this.refresh();
  }

  async rollDice(
    playerId = this.engine.currentPlayer?.id,
    originOrFromComputer: ActionOrigin | boolean = 'human'
  ): Promise<void> {
    const origin: ActionOrigin =
      typeof originOrFromComputer === 'boolean'
        ? originOrFromComputer
          ? 'computer'
          : 'human'
        : originOrFromComputer;
    const activePlayer = this.engine.currentPlayer;
    if (
      this.screen !== 'game' ||
      this.rolling ||
      this.animatingMove ||
      this.engine.phase !== 'WAITING_FOR_ROLL' ||
      !activePlayer ||
      activePlayer.finished >= 4 ||
      this.engine.ranking.includes(activePlayer.id) ||
      playerId !== activePlayer.id ||
      activePlayer.type !== origin
    ) {
      return;
    }

    const epoch = this.coordinator.beginRollRequest();
    if (epoch === null) return;

    const turnAtStart = this.turnSequence;
    const playerIdAtStart = activePlayer.id;
    this.turnManager.cancelBotSchedule();
    this.rolling = true;
    this.engine.phase = 'ROLLING';
    this.announcement = `${activePlayer.name} is rolling...`;

    // Generate the authoritative dice result ONCE from DiceProbabilityService
    const result = this.diceService.roll(activePlayer.color);
    this.engine.dice = result;
    this.coordinator.markDiceRolling(epoch);
    this.refresh();

    try {
      await this.diceAnimation.animateRoll(
        activePlayer.id,
        result,
        this.audio,
        this.isReducedMotion()
      );
    } catch (error) {
      // Session cancelled while rolling: abandon stale continuation without touching new session state
      if (
        !this.coordinator.isEpochValid(epoch) ||
        this.turnSequence !== turnAtStart ||
        this.screen !== 'game'
      ) {
        return;
      }
      console.warn('Dice animation failed; settling visual die face with authoritative roll.', error);
      this.diceAnimation.settleFaceImmediately(playerIdAtStart, result);
    }

    // Side-effect-free session validation before any post-await mutation (P01.4)
    if (
      !this.coordinator.isEpochValid(epoch) ||
      this.turnSequence !== turnAtStart ||
      this.screen !== 'game' ||
      this.engine.currentPlayer?.id !== playerIdAtStart
    ) {
      return;
    }

    if (!this.coordinator.markDiceSettled(epoch)) {
      return;
    }

    this.displayDice = result;
    this.diceDisplayByPlayer.set(playerIdAtStart, result);
    this.rolling = false;
    this.diceService.releaseLock();
    this.resolveRoll(result, epoch);
    this.refresh();
  }

  resolveRoll(result: number, epoch?: number) {
    this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
    const rollingPlayer = this.engine.currentPlayer;
    const evaluation = this.engine.evaluateRoll(result);
    this.turnSequence++;

    if (evaluation === 'CONSECUTIVE_SIXES_FORFEIT') {
      this.announcement = 'Three sixes! Your turn is over.';
      this.validTokens = [];
      this.coordinator.completeTurn(epoch);
      if ((this.engine.phase as string) === 'GAME_OVER') {
        this.turnManager.cancelBotSchedule();
      } else if (this.engine.currentPlayer) {
        this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
      }
      this.save();
      this.refresh();
      this.scheduleComputerTurn();
      return;
    }

    if (evaluation === 'NO_LEGAL_MOVES') {
      this.validTokens = [];
      this.coordinator.completeTurn(epoch);
      if ((this.engine.phase as string) === 'GAME_OVER') {
        this.turnManager.cancelBotSchedule();
        this.announcement = `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
      } else if (rollingPlayer && this.engine.currentPlayer?.id === rollingPlayer.id) {
        this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
        this.announcement = `${rollingPlayer.name} rolled ${result} — no legal move, bonus roll`;
      } else {
        if (this.engine.currentPlayer) {
          this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
        }
        this.announcement = `${rollingPlayer?.name ?? 'Player'} rolled ${result} — no legal move`;
      }
      this.save();
      this.refresh();
      this.scheduleComputerTurn();
      return;
    }

    this.validTokens = this.engine.legalMoves(result);
    if (epoch !== undefined) {
      this.coordinator.markMovesAvailable(epoch);
    } else {
      this.coordinator.restoreWaitingForTokenSelection();
    }
    this.announcement = `Rolled ${result}. Choose a highlighted token`;
    this.save();
    this.refresh();
    this.scheduleComputerTurn();
  }

  async selectToken(token: number, origin: ActionOrigin = 'human'): Promise<void> {
    if (
      this.screen !== 'game' ||
      this.rolling ||
      this.animatingMove ||
      this.engine.phase !== 'SELECTING_TOKEN'
    ) {
      return;
    }
    const player = this.engine.currentPlayer;
    if (
      !player ||
      player.finished >= 4 ||
      this.engine.ranking.includes(player.id) ||
      player.type !== origin
    ) {
      return;
    }
    const dice = this.engine.dice;
    if (
      !isValidDiceValue(dice) ||
      !isValidTokenIndex(token) ||
      !this.validTokens.includes(token) ||
      !this.engine.legalMoves(dice, player).includes(token)
    ) {
      return;
    }

    const epoch = this.coordinator.beginTokenSelection(token);
    if (epoch === null) return;

    const turnAtStart = this.turnSequence;
    const playerIdAtStart = player.id;
    this.turnManager.cancelBotSchedule();
    const initialPosition = player.tokens[token];
    const isHomeRelease = initialPosition < 0;

    // Preview any captures before engine.move mutates opponent positions
    const previewedCaptures = this.engine.previewCaptures(token, dice, player);

    const startDisplayCoord: [number, number] = isHomeRelease
      ? this.getYardSlotDisplayCoord(player.color, token)
      : this.toDisplayCoord(this.engine.getCoordinate(player.color, initialPosition)!);

    const engineSteps = this.engine.getStepCoordinates(player.color, initialPosition, dice);
    const stepDisplayCoords = engineSteps.map(([r, c]) => this.toDisplayCoord([r, c]));

    this.engine.phase = 'MOVING';
    this.animatingMove = true;
    this.validTokens = [];
    this.coordinator.markTokenMoving(epoch);
    this.refresh();

    try {
      await this.tokenAnimation.animateTokenHops({
        playerId: player.id,
        tokenIndex: token,
        color: player.color,
        startDisplayCoord,
        stepDisplayCoords,
        isHomeRelease,
        isSafeStarCell: (dr, dc) =>
          (dr === 8 && dc === 2) ||
          (dr === 2 && dc === 6) ||
          (dr === 6 && dc === 12) ||
          (dr === 12 && dc === 8),
        isHomeLaneCell: (dr, dc) =>
          (dr === 7 && dc >= 1 && dc <= 5) ||
          (dc === 7 && dr >= 1 && dr <= 5) ||
          (dr === 7 && dc >= 9 && dc <= 13) ||
          (dc === 7 && dr >= 9 && dr <= 13),
        isFinalHomeCell: (dr, dc) => dr >= 6 && dr <= 8 && dc >= 6 && dc <= 8,
        effects: this.visualEffects,
        audio: this.audio,
        reducedMotion: this.isReducedMotion()
      });
    } catch (error) {
      if (
        !this.coordinator.isEpochValid(epoch) ||
        this.turnSequence !== turnAtStart ||
        this.screen !== 'game'
      ) {
        return;
      }
      console.warn('Token hop animation failed; completing selected legal move deterministically.', error);
      this.tokenAnimation.cancel();
      this.visualEffects.clearAll();
    }

    // Side-effect-free session check before logical move commit (P01.4)
    if (
      !this.coordinator.isEpochValid(epoch) ||
      this.turnSequence !== turnAtStart ||
      this.screen !== 'game' ||
      this.engine.currentPlayer?.id !== playerIdAtStart
    ) {
      return;
    }

    if (!this.coordinator.markMoveResolved(epoch)) {
      return;
    }

    // Apply authoritative logical move in GameEngine ONCE
    this.engine.phase = 'SELECTING_TOKEN';
    const outcome = this.engine.move(token, dice);

    // If a capture occurred, animate captured token(s) reacting and returning to their home yard slot
    if (outcome.captures > 0 && previewedCaptures.length > 0) {
      try {
        await this.tokenAnimation.animateCaptures({
          captures: previewedCaptures.map(c => ({
            playerId: c.playerId,
            tokenIndex: c.tokenIndex,
            color: c.color,
            fromDisplayCoord: this.toDisplayCoord(c.coordinate),
            toYardDisplayCoord: this.getYardSlotDisplayCoord(c.color, c.tokenIndex)
          })),
          attackerColor: player.color,
          effects: this.visualEffects,
          audio: this.audio,
          reducedMotion: this.isReducedMotion()
        });
      } catch (error) {
        if (
          !this.coordinator.isEpochValid(epoch) ||
          this.turnSequence !== turnAtStart ||
          this.screen !== 'game'
        ) {
          return;
        }
        console.warn('Capture animation failed; preserving committed capture and snapping visuals.', error);
        this.tokenAnimation.cancel();
        this.visualEffects.clearAll();
      }
    }

    // Side-effect-free session check after capture animation before resolving turn or saving (REC-011)
    if (
      !this.coordinator.isEpochValid(epoch) ||
      this.turnSequence !== turnAtStart ||
      this.screen !== 'game'
    ) {
      return;
    }

    this.movingToken = null;
    this.animatingMove = false;

    const previousPlayerId = player.id;
    this.engine.resolveTurn(dice, outcome.captures, outcome.finished);
    const phaseAfterTurn = this.engine.phase as string;

    if (phaseAfterTurn === 'GAME_OVER') {
      this.turnManager.cancelBotSchedule();
      this.safePlaySound('victory');
      this.announcement = `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
    } else if (this.engine.currentPlayer.id === previousPlayerId) {
      this.safePlaySound('extra-turn');
      this.announcement = outcome.captures
        ? `Captured ${outcome.captures} token${outcome.captures > 1 ? 's' : ''}! Bonus roll for ${player.name}`
        : outcome.finished
          ? `Rolled a 6! Token reached home — bonus roll for ${player.name}`
          : `Rolled a 6! Bonus roll for ${player.name}`;
    } else {
      this.announcement = outcome.finished
        ? `Token reached home — ${this.engine.currentPlayer.name}'s turn`
        : outcome.captures
          ? `Captured ${outcome.captures} token${outcome.captures > 1 ? 's' : ''}`
          : `${this.engine.currentPlayer.name}'s turn`;
    }

    this.turnSequence++;
    this.coordinator.completeTurn(epoch);
    this.turnManager.syncActivePlayer(
      this.engine.currentPlayer.id,
      this.engine.currentPlayer.color
    );
    this.save();
    this.refresh();
    this.scheduleComputerTurn();
  }

  scheduleComputerTurn() {
    if (this.screen !== 'game' || this.engine.phase === 'GAME_OVER') {
      this.turnManager.cancelBotSchedule();
      return;
    }
    const activePlayer = this.engine.currentPlayer;
    if (
      !activePlayer ||
      activePlayer.type !== 'computer' ||
      activePlayer.finished >= 4 ||
      this.engine.ranking.includes(activePlayer.id)
    ) {
      return;
    }

    if (this.engine.phase === 'WAITING_FOR_ROLL') {
      const context: BotScheduleContext = {
        sessionEpoch: this.coordinator.currentEpoch(),
        turnId: this.turnSequence,
        expectedPlayerId: activePlayer.id,
        expectedPhase: 'WAITING_FOR_ROLL'
      };
      this.turnManager.scheduleBotAction(
        () => {
          void this.rollDice(context.expectedPlayerId, 'computer');
        },
        'roll',
        context,
        ctx => this.isBotContextValid(ctx)
      );
    } else if (this.engine.phase === 'SELECTING_TOKEN') {
      const context: BotScheduleContext = {
        sessionEpoch: this.coordinator.currentEpoch(),
        turnId: this.turnSequence,
        expectedPlayerId: activePlayer.id,
        expectedPhase: 'SELECTING_TOKEN'
      };
      this.turnManager.scheduleBotAction(
        () => {
          const move = this.botPlayer.chooseMove(this.engine, this.difficulty);
          if (move >= 0) void this.selectToken(move, 'computer');
        },
        'select',
        context,
        ctx => this.isBotContextValid(ctx)
      );
    }
  }

  private isBotContextValid(ctx: BotScheduleContext): boolean {
    const activePlayer = this.engine.currentPlayer;
    return (
      this.screen === 'game' &&
      !this.rolling &&
      !this.animatingMove &&
      this.coordinator.isEpochValid(ctx.sessionEpoch) &&
      this.turnSequence === ctx.turnId &&
      !!activePlayer &&
      activePlayer.id === ctx.expectedPlayerId &&
      activePlayer.type === 'computer' &&
      activePlayer.finished < 4 &&
      !this.engine.ranking.includes(activePlayer.id) &&
      this.engine.phase === ctx.expectedPhase
    );
  }

  save() {
    try {
      this.persistence.save({
        version: 1,
        players: this.engine.players,
        currentPlayerIndex: this.engine.currentPlayerIndex,
        history: this.engine.history,
        ranking: this.engine.ranking,
        phase: this.engine.phase === 'SELECTING_TOKEN' || this.engine.phase === 'GAME_OVER'
          ? this.engine.phase
          : 'WAITING_FOR_ROLL',
        dice: this.engine.phase === 'SELECTING_TOKEN' ? this.engine.dice : null,
        consecutiveSixes: this.engine.consecutiveSixes,
        maxConsecutiveSixes: this.maxConsecutiveSixes,
        gameMode: this.gameMode,
        advantagePreset: this.advantagePreset,
        difficulty: this.difficulty,
        customBlueSix: this.customBlueSix,
        customRedSix: this.customRedSix,
        diceDisplayByPlayer: [...this.diceDisplayByPlayer]
      });
    } catch (error) {
      console.error('Unable to save the current Ludo game.', error);
      this.announcement = 'The game could not be saved on this device.';
      this.refresh();
    }
  }

  restart() {
    this.cancelAllAnimations();
    this.persistence.clear();
    this.screen = 'setup';
    this.refresh();
  }

  replayMatch() {
    this.cancelAllAnimations();
    this.persistence.clear();
    this.startGame();
  }

  backHome() {
    this.cancelAllAnimations();
    this.save();
    this.screen = 'home';
    this.refresh();
  }

  toggleFullscreen(): void {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => {
        this.isFullscreen = true;
        this.refresh();
      }).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => {
        this.isFullscreen = false;
        this.refresh();
      }).catch(() => {});
    }
  }

  diceDots(value: number): number[] {
    const patterns: Record<number, number[]> = {
      1: [5],
      2: [1, 9],
      3: [1, 5, 9],
      4: [1, 3, 7, 9],
      5: [1, 3, 5, 7, 9],
      6: [1, 3, 4, 6, 7, 9]
    };
    return patterns[value] ?? [5];
  }

  playerNameFor(id: number) {
    return this.engine.players.find(player => player.id === id)?.name ?? 'Player';
  }

  get diceResults(): Record<number, number> {
    return Object.fromEntries(this.diceDisplayByPlayer);
  }

  toggleTheme() {
    this.darkTheme = !this.darkTheme;
    localStorage.setItem('ludo-arena-theme', this.darkTheme ? 'dark' : 'light');
    this.refresh();
  }

  toggleSound() {
    this.muted = !this.muted;
    this.audio.muted = this.muted;
    localStorage.setItem('ludo-arena-muted', String(this.muted));
    this.refresh();
  }

  private cancelAllAnimations(): void {
    this.turnSequence++;
    this.turnManager.cancelBotSchedule();
    this.coordinator.cancelAll();
    this.rolling = false;
    this.animatingMove = false;
    this.movingToken = null;
    this.diceService.releaseLock();
  }

  private safePlaySound(sound: Parameters<GameAudioService['play']>[0]): void {
    try {
      this.audio.play(sound);
    } catch (error) {
      console.warn('Audio playback error ignored to preserve turn integrity.', error);
    }
  }

  private isReducedMotion(): boolean {
    return typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private toDisplayCoord([engineRow, engineCol]: [number, number]): [number, number] {
    const anchor = this.engine.players[0]?.color ?? 'red';
    switch (anchor) {
      case 'red':
        return [14 - engineCol, engineRow];
      case 'green':
        return [14 - engineRow, 14 - engineCol];
      case 'yellow':
        return [engineCol, 14 - engineRow];
      case 'blue':
        return [engineRow, engineCol];
    }
  }

  private getYardSlotDisplayCoord(color: PlayerColor, slotIndex: number): [number, number] {
    const anchor = this.engine.players[0]?.color ?? 'red';
    const baseIdx = Math.max(0, CLOCKWISE_COLORS.indexOf(anchor));
    const offset = (CLOCKWISE_COLORS.indexOf(color) - baseIdx + 4) % 4;
    const quadrantSlot =
      offset === 0
        ? 'bottom-left'
        : offset === 1
          ? 'top-left'
          : offset === 2
            ? 'top-right'
            : 'bottom-right';
    return this.tokenAnimation.getYardSlotDisplayCoord(quadrantSlot, slotIndex);
  }

  private refresh() {
    this.revision.update(value => value + 1);
  }

  private isValidSave(value: unknown): value is PersistedGame {
    return validatePersistedGame(value).valid;
  }
}
