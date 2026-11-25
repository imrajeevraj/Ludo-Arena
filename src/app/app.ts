import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LudoBoardComponent } from './features/game/ludo-board.component';
import { WinnerCelebrationComponent } from './features/game/winner-celebration.component';
import { AnimationCoordinatorService } from './core/services/animation-coordinator.service';
import { DiceAnimationService } from './core/services/dice-animation.service';
import { DiceProbabilityService } from './core/services/dice.service';
import { GameAudioService } from './core/services/game-audio.service';
import { BotPlayerService } from './core/services/bot-player.service';
import { GameEngineService } from './core/services/game-engine.service';
import { GamePersistenceService } from './core/services/game-persistence.service';
import { TokenAnimationService } from './core/services/token-animation.service';
import { TurnManagerService } from './core/services/turn-manager.service';
import { VisualEffectsService } from './core/services/visual-effects.service';
import { Difficulty, Player, PlayerColor, PlayerType, GameMode, TurnHistoryEntry } from './core/models/game.models';

const CLOCKWISE_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

interface PersistedGame {
  version: 1;
  players: Player[];
  currentPlayerIndex: number;
  history?: TurnHistoryEntry[];
  ranking?: number[];
  phase: 'WAITING_FOR_ROLL' | 'SELECTING_TOKEN' | 'GAME_OVER';
  dice?: number | null;
  consecutiveSixes?: number;
  maxConsecutiveSixes?: number;
  gameMode?: GameMode;
  advantagePreset?: 'mild' | 'strong' | 'custom';
  difficulty?: Difficulty;
  customBlueSix?: number;
  customRedSix?: number;
  diceDisplayByPlayer?: [number, number][];
}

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

  ngOnInit() {
    this.darkTheme = localStorage.getItem('ludo-arena-theme') === 'dark';
    this.muted = localStorage.getItem('ludo-arena-muted') === 'true';
    this.audio.muted = this.muted;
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
        if (this.isValidSave(saved)) {
          const state = saved;
          this.engine.players = state.players.map(player => ({ ...player, captured: player.captured ?? 0 }));
          this.engine.currentPlayerIndex = state.currentPlayerIndex;
          this.engine.history = state.history ?? [];
          this.engine.ranking = state.ranking ?? [];
          this.engine.phase = state.phase;
          this.engine.dice = state.phase === 'SELECTING_TOKEN' ? state.dice ?? null : null;
          this.engine.consecutiveSixes = state.consecutiveSixes ?? 0;
          this.maxConsecutiveSixes = state.maxConsecutiveSixes ?? 3;
          this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
          this.validTokens = this.engine.dice ? this.engine.legalMoves(this.engine.dice) : [];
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
          this.turnManager.syncActivePlayer(
            this.engine.currentPlayer.id,
            this.engine.currentPlayer.color
          );
          this.refresh();
          this.scheduleComputerTurn();
        }
      } catch (error) {
        console.warn('Saved Ludo game could not be restored.', error);
        this.persistence.clear();
      }
    }
  }

  ngOnDestroy(): void {
    this.cancelAllAnimations();
  }

  setup(opponents: number) {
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
    if (this.gameMode === 'classic') {
      this.diceService.setPreset('fair');
    } else if (this.advantagePreset === 'custom') {
      const blueSix = this.customBlueSix / 100;
      const redSix = this.customRedSix / 100;
      if (blueSix <= 0 || blueSix >= 1 || redSix <= 0 || redSix >= 1) return;
      this.diceService.setCustom(
        { 1: (1 - blueSix) / 5, 2: (1 - blueSix) / 5, 3: (1 - blueSix) / 5, 4: (1 - blueSix) / 5, 5: (1 - blueSix) / 5, 6: blueSix },
        { 1: (1 - redSix) / 5, 2: (1 - redSix) / 5, 3: (1 - redSix) / 5, 4: (1 - redSix) / 5, 5: (1 - redSix) / 5, 6: redSix }
      );
    } else {
      this.diceService.setPreset(this.advantagePreset);
    }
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
    this.cancelAllAnimations();
    const players: Player[] = this.setupColors.map((color, i) => ({
      id: i + 1,
      name: this.playerNames[i],
      color,
      type: this.types[i],
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }));
    this.applyDicePreset();
    this.engine.start(players);
    this.engine.maxConsecutiveSixes = this.maxConsecutiveSixes;
    this.screen = 'game';
    this.validTokens = [];
    this.diceDisplayByPlayer.clear();
    this.diceAnimation.reset();
    this.turnManager.syncActivePlayer(
      this.engine.currentPlayer.id,
      this.engine.currentPlayer.color
    );
    this.announcement = `${this.engine.currentPlayer.name}'s turn`;
    this.save();
    this.scheduleComputerTurn();
    this.refresh();
  }

  async rollDice(playerId = this.engine.currentPlayer?.id, fromComputer = false): Promise<void> {
    if (
      this.rolling ||
      this.animatingMove ||
      this.engine.phase !== 'WAITING_FOR_ROLL' ||
      playerId !== this.engine.currentPlayer?.id ||
      (this.engine.currentPlayer.type !== 'human' && !fromComputer)
    ) {
      return;
    }

    const epoch = this.coordinator.beginRollRequest();
    if (epoch === null) return;

    this.turnManager.cancelBotSchedule();
    const activePlayer = this.engine.currentPlayer;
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
    } catch {
      this.rolling = false;
      this.diceService.releaseLock();
      this.coordinator.cancelAll();
      this.refresh();
      return;
    }

    if (!this.coordinator.markDiceSettled(epoch)) {
      this.rolling = false;
      this.diceService.releaseLock();
      return;
    }

    this.displayDice = result;
    this.diceDisplayByPlayer.set(activePlayer.id, result);
    this.rolling = false;
    this.diceService.releaseLock();
    this.resolveRoll(result, epoch);
    this.refresh();
  }

  resolveRoll(result: number, epoch?: number) {
    if (result === 6 && this.maxConsecutiveSixes > 0 && this.engine.consecutiveSixes === this.maxConsecutiveSixes - 1) {
      this.announcement = 'Three sixes! Your turn is over.';
      this.engine.resolveTurn(result, 0, false);
      this.validTokens = [];
      this.coordinator.completeTurn(epoch);
      this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
      this.save();
      this.refresh();
      this.scheduleComputerTurn();
      return;
    }

    this.validTokens = this.engine.legalMoves(result);
    if (!this.validTokens.length) {
      this.announcement = `${this.engine.currentPlayer.name} rolled ${result} — no legal move`;
      this.engine.resolveTurn(result, 0, false);
      this.validTokens = [];
      this.coordinator.completeTurn(epoch);
      this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
      this.save();
      this.refresh();
      this.scheduleComputerTurn();
      return;
    }

    this.engine.phase = 'SELECTING_TOKEN';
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

  async selectToken(token: number): Promise<void> {
    if (this.rolling || this.animatingMove || this.engine.phase !== 'SELECTING_TOKEN') return;
    const dice = this.engine.dice;
    if (dice === null || !this.validTokens.includes(token)) return;

    const epoch = this.coordinator.beginTokenSelection(token);
    if (epoch === null) return;

    this.turnManager.cancelBotSchedule();
    const player = this.engine.currentPlayer;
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

    if (!this.coordinator.markMoveResolved(epoch)) {
      this.animatingMove = false;
      this.movingToken = null;
      return;
    }

    // Apply authoritative logical move in GameEngine
    this.engine.phase = 'SELECTING_TOKEN';
    const outcome = this.engine.move(token, dice);

    // If a capture occurred, animate captured token(s) reacting and returning to their home yard slot
    if (outcome.captures > 0 && previewedCaptures.length > 0) {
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
    }

    this.movingToken = null;
    this.animatingMove = false;

    const previousPlayerId = player.id;
    this.engine.resolveTurn(dice, outcome.captures, outcome.finished);
    const phaseAfterTurn = this.engine.phase as string;

    if (phaseAfterTurn === 'GAME_OVER') {
      this.audio.play('victory');
      this.announcement = `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
    } else if (this.engine.currentPlayer.id === previousPlayerId) {
      this.audio.play('extra-turn');
      this.announcement = outcome.captures
        ? `Captured ${outcome.captures} token${outcome.captures > 1 ? 's' : ''}! Bonus roll for ${player.name}`
        : outcome.finished
          ? `Token reached home! Roll again, ${player.name}`
          : `Rolled a 6! Bonus roll for ${player.name}`;
    } else {
      this.announcement = outcome.finished
        ? 'Token reached home'
        : outcome.captures
          ? `Captured ${outcome.captures} token${outcome.captures > 1 ? 's' : ''}`
          : `${this.engine.currentPlayer.name}'s turn`;
    }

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
    if (this.engine.phase === 'GAME_OVER') return;
    if (this.engine.currentPlayer?.type !== 'computer') return;

    if (this.engine.phase === 'WAITING_FOR_ROLL') {
      this.turnManager.scheduleBotAction(() => {
        if (this.screen === 'game' && this.engine.phase === 'WAITING_FOR_ROLL' && this.engine.currentPlayer?.type === 'computer') {
          void this.rollDice(this.engine.currentPlayer.id, true);
        }
      }, 'roll');
    } else if (this.engine.phase === 'SELECTING_TOKEN') {
      this.turnManager.scheduleBotAction(() => {
        if (this.screen === 'game' && this.engine.phase === 'SELECTING_TOKEN' && this.engine.currentPlayer?.type === 'computer') {
          const move = this.botPlayer.chooseMove(this.engine, this.difficulty);
          if (move >= 0) void this.selectToken(move);
        }
      }, 'select');
    }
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
    this.turnManager.cancelBotSchedule();
    this.coordinator.cancelAll();
    this.rolling = false;
    this.animatingMove = false;
    this.movingToken = null;
    this.diceService.releaseLock();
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
    if (!value || typeof value !== 'object') return false;
    const state = value as Partial<PersistedGame>;
    const colors = new Set<PlayerColor>(['red', 'green', 'yellow', 'blue']);
    if (!Array.isArray(state.players) || state.players.length < 2 || state.players.length > 4) return false;
    const playerIds = new Set<number>();
    const playerColors = new Set<PlayerColor>();
    const playersAreValid = state.players.every((player: Player) => {
      if (
        !player ||
        typeof player.id !== 'number' ||
        !Number.isInteger(player.id) ||
        typeof player.name !== 'string' ||
        !['human', 'computer'].includes(player.type) ||
        !colors.has(player.color) ||
        !Array.isArray(player.tokens) ||
        player.tokens.length !== 4 ||
        player.tokens.some(position => !Number.isInteger(position) || position < -1 || position > 57) ||
        !Number.isInteger(player.finished) ||
        player.finished < 0 ||
        player.finished > 4 ||
        (player.captured !== undefined && (!Number.isInteger(player.captured) || player.captured < 0))
      ) {
        return false;
      }
      if (playerIds.has(player.id) || playerColors.has(player.color)) return false;
      playerIds.add(player.id);
      playerColors.add(player.color);
      return true;
    });
    return (
      state?.version === 1 &&
      playersAreValid &&
      typeof state.currentPlayerIndex === 'number' &&
      Number.isInteger(state.currentPlayerIndex) &&
      state.currentPlayerIndex >= 0 &&
      state.currentPlayerIndex < state.players.length &&
      typeof state.phase === 'string' &&
      ['WAITING_FOR_ROLL', 'SELECTING_TOKEN', 'GAME_OVER'].includes(state.phase) &&
      (state.ranking === undefined || (Array.isArray(state.ranking) && state.ranking.every(id => playerIds.has(id)))) &&
      (state.history === undefined ||
        (Array.isArray(state.history) &&
          state.history.every(
            entry =>
              Number.isInteger(entry.playerId) &&
              Number.isInteger(entry.dice) &&
              entry.dice >= 1 &&
              entry.dice <= 6 &&
              Number.isInteger(entry.captures) &&
              typeof entry.timestamp === 'number'
          ))) &&
      (state.dice === null || state.dice === undefined || (Number.isInteger(state.dice) && state.dice >= 1 && state.dice <= 6)) &&
      (state.phase !== 'SELECTING_TOKEN' || (state.dice !== null && state.dice !== undefined)) &&
      (state.gameMode === undefined || state.gameMode === 'classic' || state.gameMode === 'advantage') &&
      (state.advantagePreset === undefined || ['mild', 'strong', 'custom'].includes(state.advantagePreset)) &&
      (state.difficulty === undefined || ['easy', 'medium', 'hard'].includes(state.difficulty)) &&
      (state.maxConsecutiveSixes === undefined ||
        (Number.isInteger(state.maxConsecutiveSixes) && state.maxConsecutiveSixes >= 0 && state.maxConsecutiveSixes <= 6)) &&
      (state.consecutiveSixes === undefined ||
        (Number.isInteger(state.consecutiveSixes) && state.consecutiveSixes >= 0 && state.consecutiveSixes <= 6)) &&
      (state.customBlueSix === undefined || (state.customBlueSix > 0 && state.customBlueSix < 100)) &&
      (state.customRedSix === undefined || (state.customRedSix > 0 && state.customRedSix < 100)) &&
      (state.diceDisplayByPlayer === undefined ||
        (Array.isArray(state.diceDisplayByPlayer) &&
          state.diceDisplayByPlayer.every(
            ([id, value]) => playerIds.has(id) && Number.isInteger(value) && value >= 1 && value <= 6
          )))
    );
  }
}
