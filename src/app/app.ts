import { ACHIEVEMENTS } from './core/career/career.models';
import type { CareerComponent } from './features/career/career.component';
import type { RadialBoardComponent } from './features/game/radial-board.component';
import { ALLOW_ADVANTAGE } from './edition';
import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  OnDestroy,
  OnInit,
  Type,
  ViewContainerRef,
  effect,
  inject,
  inputBinding,
  outputBinding,
  signal,
  viewChild
} from '@angular/core';
import type { LudoBoardComponent } from './features/game/ludo-board.component';
import {
  eagerClassicBoard,
  eagerRankBanner,
  eagerWinnerCelebration
} from './features/game/classic-board-renderer';
import { PIP_PATTERNS } from './core/models/animation.models';
import type {
  ActiveRankCelebration,
  RankAnnouncementBannerComponent
} from './features/game/rank-announcement-banner.component';
import type { WinnerCelebrationComponent } from './features/game/winner-celebration.component';
import {
  AnimationQualityService,
  VisualQualityMode
} from './core/animation/animation-quality.service';
import {
  AnimationHandle,
  AnimationScheduler
} from './core/animation/animation-scheduler';
import {
  AnimationSpeed,
  AnimationSpeedService
} from './core/animation/animation-speed.service';
import {
  getPlayerYardSlotDisplayCoord,
  isDisplayCenterCell,
  isDisplayHomeLaneCell,
  isDisplayStarCell,
  toDisplayCoord as projectToDisplayCoord
} from './core/engine/board-geometry';
import { AnimationCoordinatorService } from './core/services/animation-coordinator.service';
import { DiceAnimationService } from './core/services/dice-animation.service';
import { DiceProbabilityService, isValidCustomSixPercent } from './core/services/dice.service';
import { GameAudioService } from './core/services/game-audio.service';
import { BotPlayerService } from './core/services/bot-player.service';
import { GameEngineService } from './core/services/game-engine.service';
import { GamePersistenceService } from './core/services/game-persistence.service';
import { PreferencesService } from './core/services/preferences.service';
import { PwaInstallService } from './core/services/pwa-install.service';
import { TokenAnimationService } from './core/services/token-animation.service';
import { BotScheduleContext, TurnManagerService } from './core/services/turn-manager.service';
import { VisualEffectsService } from './core/services/visual-effects.service';
import { GameSessionFacade } from './core/state/game-session.facade';
import { GameSessionStore } from './core/state/game-session.store';
import { isValidDiceValue, isValidTokenIndex } from './core/engine/game-engine';
import { pointToOverlayCoord, radialCell } from './core/engine/board-definitions';
import {
  AutomaticBoardConfig,
  SetupEntryMode,
  defaultPlayerNameForColor,
  defaultSeatTypesForMode,
  reconcileSetupState,
  resolveAutomaticBoard,
  resolveAutomaticBoardDefinition
} from './core/engine/board-selection';
import {
  ActionOrigin,
  isSupportedPlayerCount,
  SUPPORTED_PLAYER_COUNTS,
  SupportedPlayerCount,
  Difficulty,
  GameMode,
  Player,
  PlayerColor,
  PlayerType,
  ValidDiceValue
} from './core/models/game.models';
import { resolvePlayerRankDescriptor } from './core/models/rank-emblem.models';
import { PersistedGameV2 } from './core/models/persistence.models';
import {
  AdvantagePreset,
  MatchConfiguration,
  MultiTabConflict,
  PlayerDescriptor,
  ResumableMatchSummary
} from './core/models/session.models';
import { STORAGE_UNAVAILABLE_WARNING, StorageHealth } from './core/models/storage.models';
import { HapticFeedbackService } from './core/platform/feedback/haptic-feedback.service';
import { AndroidLifecycleService } from './core/platform/lifecycle/android-lifecycle.service';
import { AndroidBackNavigationService } from './core/platform/navigation/android-back-navigation.service';
import { PlatformService } from './core/platform/platform.service';
import { SystemUiService } from './core/platform/system-ui/system-ui.service';
import { AccessibleDialogDirective } from './shared/directives/accessible-dialog.directive';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AccessibleDialogDirective],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  readonly diceService = inject(DiceProbabilityService);
  readonly diceAnimation = inject(DiceAnimationService);
  readonly tokenAnimation = inject(TokenAnimationService);
  readonly visualEffects = inject(VisualEffectsService);
  readonly coordinator = inject(AnimationCoordinatorService);
  readonly animationQuality = inject(AnimationQualityService);
  readonly animationSpeedService = inject(AnimationSpeedService);
  private readonly scheduler = inject(AnimationScheduler);
  readonly turnManager = inject(TurnManagerService);
  readonly audio = inject(GameAudioService);
  readonly botPlayer = inject(BotPlayerService);
  readonly persistence = inject(GamePersistenceService);
  readonly preferences = inject(PreferencesService);
  readonly pwaInstall = inject(PwaInstallService);
  readonly platform = inject(PlatformService);
  readonly haptics = inject(HapticFeedbackService);
  readonly androidLifecycle = inject(AndroidLifecycleService);
  readonly backNavigation = inject(AndroidBackNavigationService);
  readonly systemUi = inject(SystemUiService);
  readonly sessionStore = inject(GameSessionStore);
  readonly sessionFacade = inject(GameSessionFacade);
  readonly engine = inject(GameEngineService);
  readonly career = this.sessionFacade.career;
  private readonly careerHost = viewChild('careerHost', { read: ViewContainerRef });
  private readonly careerPanel = signal<Type<CareerComponent> | null>(null);
  private readonly radialHost = viewChild('radialHost', { read: ViewContainerRef });
  private readonly classicHost = viewChild('classicHost', { read: ViewContainerRef });
  private readonly winnerHost = viewChild('winnerHost', { read: ViewContainerRef });
  private readonly rankBannerHost = viewChild('rankBannerHost', { read: ViewContainerRef });
  private readonly classicBoard = signal<Type<LudoBoardComponent> | null>(eagerClassicBoard);
  readonly classicLoadError = signal(false);
  private classicLoading = false;
  private readonly winnerCelebration = signal<Type<WinnerCelebrationComponent> | null>(eagerWinnerCelebration);
  private winnerLoading = false;
  private readonly rankBannerComponent = signal<Type<RankAnnouncementBannerComponent> | null>(eagerRankBanner);
  private rankBannerLoading = false;
  private readonly radialBoard = signal<Type<RadialBoardComponent> | null>(null);
  readonly radialLoadError = signal(false);
  private radialLoading = false;
  readonly careerLoadError = signal(false);

  constructor() {
    const refresh = <T>(read: () => T) => () => { this.revision(); return read(); };
    const bindings = () => [
      inputBinding('engine', () => this.engine),
      inputBinding('revision', this.revision),
      inputBinding('validTokens', refresh(() => this.validTokens)),
      inputBinding('rolling', refresh(() => this.rolling)),
      inputBinding('animatingMove', refresh(() => this.animatingMove)),
      inputBinding('difficulty', refresh(() => this.difficulty)),
      inputBinding('diceResults', refresh(() => this.diceResults)),
      outputBinding<number>('rollRequest', id => void this.rollDice(id)),
      outputBinding<number>('tokenSelect', index => void this.selectToken(index))
    ];
    effect(() => {
      const host = this.classicHost();
      const board = this.classicBoard();
      if (!host) return;
      if (!board) {
        this.loadClassicBoard();
        return;
      }
      host.createComponent(board, { bindings: [
        ...bindings(), inputBinding('ruleset', refresh(() => this.engine.ruleset)),
        inputBinding('movingToken', refresh(() => this.movingToken))
      ] });
    });
    effect(() => {
      const host = this.radialHost();
      const board = this.radialBoard();
      if (!host) return;
      if (!board) {
        this.loadRadialBoard();
        return;
      }
      host.createComponent(board, { bindings: [
        ...bindings(), inputBinding('boardId', refresh(() => this.engine.boardId)),
        inputBinding('seatDescriptors', () => this.sessionStore.configuration()?.players ?? [])
      ] });
    });
    effect(() => {
      const host = this.careerHost();
      const panel = this.careerPanel();
      if (!host || !panel) return;
      host.clear();
      const component = host.createComponent(panel);
      const subscription = component.instance.close.subscribe(() => this.backHome());
      component.onDestroy(() => subscription.unsubscribe());
    });
    effect(() => {
      const host = this.winnerHost();
      const panel = this.winnerCelebration();
      if (!host) return;
      if (!panel) {
        if (!this.winnerLoading) {
          this.winnerLoading = true;
          void import('./features/game/winner-celebration.component')
            .then(m => this.winnerCelebration.set(m.WinnerCelebrationComponent), () => undefined)
            .finally(() => { this.winnerLoading = false; });
        }
        return;
      }
      host.clear();
      host.createComponent(panel, {
        bindings: [
          inputBinding('ranking', refresh(() => this.engine.ranking)),
          inputBinding('players', refresh(() => this.engine.players)),
          inputBinding('stats', refresh(() => this.engine.stats)),
          inputBinding('accounting', refresh(() => this.engine.accounting)),
          inputBinding('careerRecord', () => { this.revision(); this.career.ledger(); return this.activeCareerRecord(); }),
          inputBinding('durationMs', refresh(() => this.matchDurationMs())),
          inputBinding('careerStatus', () => {
            this.revision();
            this.career.ledger();
            return this.hasPendingCareerCompletion()
              ? (this.career.error() || 'Recording match rewards?')
              : this.careerRewards();
          }),
          inputBinding('careerPending', () => { this.revision(); return this.hasPendingCareerCompletion(); }),
          inputBinding('careerRetry', () => { this.revision(); return this.hasPendingCareerCompletion() && !!this.career.error(); }),
          outputBinding<void>('retryCareer', () => this.sessionFacade.retryCareerCompletion()),
          outputBinding<void>('playAgain', () => this.replayMatch()),
          outputBinding<void>('newSetup', () => this.restart()),
          outputBinding<void>('returnHome', () => this.backHome()),
          outputBinding<void>('dismissOverlay', () => { this.winnerOverlayDismissed = true; this.refresh(); })
        ]
      });
    });
    effect(() => {
      const host = this.rankBannerHost();
      const panel = this.rankBannerComponent();
      if (!host) return;
      if (!panel) {
        if (!this.rankBannerLoading) {
          this.rankBannerLoading = true;
          void import('./features/game/rank-announcement-banner.component')
            .then(m => this.rankBannerComponent.set(m.RankAnnouncementBannerComponent), () => undefined)
            .finally(() => { this.rankBannerLoading = false; });
        }
        return;
      }
      host.clear();
      host.createComponent(panel, {
        bindings: [
          inputBinding('celebration', this.activeRankBanner),
          outputBinding<void>('dismiss', () => this.dismissRankBanner())
        ]
      });
    });
  }

  loadClassicBoard(): void {
    if (this.classicLoading) return;
    this.classicLoading = true;
    this.classicLoadError.set(false);
    void import('./features/game/ludo-board.component').then(
      module => this.classicBoard.set(module.LudoBoardComponent),
      () => this.classicLoadError.set(true)
    ).finally(() => { this.classicLoading = false; });
  }

  loadRadialBoard(): void {
    if (this.radialLoading) return;
    this.radialLoading = true;
    this.radialLoadError.set(false);
    void import('./features/game/radial-board.component').then(
      module => this.radialBoard.set(module.RadialBoardComponent),
      () => this.radialLoadError.set(true)
    ).finally(() => { this.radialLoading = false; });
  }

  readonly revision = signal(0);

  readonly appVersion = '1.0.0-beta.1';
  screen: 'home' | 'setup' | 'game' | 'career' = 'home';
  setupEntryMode: SetupEntryMode = 'offline';
  playerCount = 4;
  gameMode: GameMode = 'classic';
  get resolvedBoard(): AutomaticBoardConfig {
    return resolveAutomaticBoard(isSupportedPlayerCount(this.playerCount) ? this.playerCount : 4);
  }
  get allowAdvantageModes(): boolean { return ALLOW_ADVANTAGE && this.resolvedBoard.allowAdvantageModes; }
  get rulesBoard() {
    return this.screen === 'game'
      ? this.engine.boardDefinition
      : resolveAutomaticBoardDefinition(this.resolvedBoard.playerCount);
  }
  get setupModeSubtitle(): string {
    if (this.setupEntryMode === 'friends') return 'PLAY WITH FRIENDS · LOCAL PASS & PLAY';
    if (this.setupEntryMode === 'computer') return 'PLAY VS COMPUTER · SOLO VS TACTICAL AI';
    return 'PLAY OFFLINE · CONFIGURE YOUR TABLE';
  }
  readonly playerCounts = SUPPORTED_PLAYER_COUNTS;
  private acceptedSharedRules: string | null = null;
  advantagePreset: AdvantagePreset = 'strong';
  difficulty: Difficulty = this.preferences.defaultDifficulty();
  maxConsecutiveSixes = this.preferences.defaultMaxConsecutiveSixes();
  customBlueSix = 35;
  customRedSix = 8;
  customProbabilityError: string | null = null;
  customProbabilityNotice: string | null = null;
  showRules = false;
  showSettings = false;
  showReplaceSaveConfirm = false;
  pendingConfirmAction: 'discard-save' | 'restart-match' | 'save-and-exit' | null = null;
  pendingForfeitPlayerId: number | null = null;
  private pendingForfeitQueue: number[] = [];
  winnerOverlayDismissed = false;
  isFullscreen = false;
  profileIds: (string | null)[] = [null, null, null, null];
  playerNames: string[] = ['Red Player', 'Green Player', 'Yellow Player', 'Blue Player'];
  selectedColors: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
  types: PlayerType[] = ['human', 'human', 'human', 'human'];
  seatDifficulties: (Difficulty | undefined)[] = [];
  get colors(): readonly PlayerColor[] { return this.resolvedBoard.availableColors; }
  validTokens: number[] = [];
  rolling = false;
  animatingMove = false;
  movingToken: { playerId: number; token: number; color: PlayerColor; row: number; col: number } | null = null;
  displayDice = 1;
  announcement = 'Welcome to Ludo Arena';
  readonly diceDisplayByPlayer = new Map<number, number>();
  readonly activeRankBanner = signal<ActiveRankCelebration | null>(null);

  private turnSequence = 0;
  private rankBannerId = 0;
  private rankBannerHandle: AnimationHandle | null = null;
  private announcedRankPlayerIds = new Set<number>();
  private sessionInitiated = false;
  private visibilityListener: (() => void) | null = null;
  private pageHideListener: (() => void) | null = null;
  private pageShowListener: (() => void) | null = null;

  get darkTheme(): boolean {
    return this.preferences.isDarkTheme();
  }

  set darkTheme(value: boolean) {
    this.preferences.updateTheme(value ? 'dark' : 'light');
  }

  get muted(): boolean {
    return this.preferences.muted();
  }

  set muted(value: boolean) {
    this.preferences.updateMuted(value);
    this.audio.muted = Boolean(value);
  }

  get visualQuality(): VisualQualityMode {
    return this.preferences.visualQuality();
  }

  get animationSpeed(): AnimationSpeed {
    return this.preferences.animationSpeed();
  }

  get audioVolumePercent(): number {
    return Math.round(this.preferences.volume() * 100);
  }

  get gameplayGainPercent(): number {
    return Math.round(this.preferences.gameplayGain() * 100);
  }

  get musicVolumePercent(): number {
    return Math.round(this.preferences.musicVolume() * 100);
  }

  get pendingForfeitPlayer(): Player | null {
    if (this.pendingForfeitPlayerId === null) return null;
    return this.engine.players.find(p => p.id === this.pendingForfeitPlayerId) ?? null;
  }

  get hapticsEnabled(): boolean {
    return this.preferences.hapticsEnabled();
  }

  get humanSeatCount(): number {
    return this.types.slice(0, this.playerCount).filter(t => t === 'human').length;
  }

  get computerSeatCount(): number {
    return this.types.slice(0, this.playerCount).filter(t => t === 'computer').length;
  }

  storageHealth(): StorageHealth {
    return this.persistence.storageHealth();
  }

  storageWarningMessage(): string | null {
    return this.persistence.storageHealth().durable ? null : this.storageUnavailableMessage();
  }

  private storageUnavailableMessage(): string {
    return this.platform.isAndroidNative()
      ? 'Device storage is unavailable. Dice rolls stay pending until they can be saved.'
      : STORAGE_UNAVAILABLE_WARNING;
  }

  hasResumableMatch(): boolean {
    return this.sessionStore.hasResumableMatch();
  }

  resumableSummary(): ResumableMatchSummary | null {
    return this.sessionStore.resumableSummary();
  }

  hasCompletedMatch(): boolean {
    return this.sessionStore.hasCompletedMatch();
  }

  unsupportedSaveVersion(): number | null {
    return this.sessionStore.unsupportedSaveVersion();
  }

  multiTabConflict(): MultiTabConflict | null {
    return this.sessionStore.multiTabConflict();
  }

  ngOnInit(): void {
    void this.botPlayer.aiDecisionService.loadAdvancedSearch().catch(() => undefined);
    const prefs = this.preferences.loadAndMigrate();
    this.audio.muted = prefs.muted;
    this.audio.volume = prefs.volume ?? 0.8;
    this.audio.gameplayGain = prefs.gameplayGain ?? 2.5;
    this.audio.musicVolume = prefs.musicVolume ?? 0.4;
    this.audio.hapticsEnabled = prefs.hapticsEnabled ?? true;
    if (prefs.visualQuality) {
      this.animationQuality.setMode(prefs.visualQuality);
    }
    this.registerLifecycleListeners();
    this.registerNativePlatformBridges();

    if (this.sessionInitiated || this.screen !== 'home') {
      void this.finishInitialNativePresentation();
      return;
    }

    this.difficulty = prefs.defaultDifficulty;
    this.maxConsecutiveSixes = prefs.defaultMaxConsecutiveSixes;

    const loadRes = this.sessionFacade.restoreSessionFromStorage();
    if (loadRes.status === 'CORRUPT_DISCARDED') {
      console.warn(`Saved Ludo game rejected (${loadRes.reason}); discarding corrupt snapshot.`);
      this.announcement = 'Previous saved game was invalid and could not be restored.';
      this.screen = 'home';
      this.refresh();
      void this.finishInitialNativePresentation();
      return;
    }
    if (loadRes.status === 'UNSUPPORTED_VERSION') {
      this.announcement = `Saved match uses a newer format (v${loadRes.version}) and requires an updated app version.`;
      this.screen = 'home';
      this.refresh();
      void this.finishInitialNativePresentation();
      return;
    }
    if (loadRes.status === 'SUCCESS') {
      this.enterHydratedSession(loadRes.snapshot, loadRes.durable);
    }
    void this.finishInitialNativePresentation();
  }

  ngOnDestroy(): void {
    this.androidLifecycle.registerSessionCallbacks(null);
    this.backNavigation.registerTarget(null);
    this.unregisterLifecycleListeners();
    this.cancelAllAnimations();
  }

  openCareer(): void {
    this.screen = 'career';
    this.careerLoadError.set(false);
    if (!this.careerPanel()) {
      void import('./features/career/career.component').then(
        module => this.careerPanel.set(module.CareerComponent),
        () => this.careerLoadError.set(true)
      );
    }
    void this.career.refresh();
    this.refresh();
  }

  hasPendingCareerCompletion(): boolean {
    this.career.recordingCount();
    return this.sessionFacade.hasPendingCareerCompletion();
  }

  careerRewards(): string {
    const record = this.career.reward(this.sessionStore.sessionId());
    return record?.seats.filter(seat => seat.xp > 0).map(seat => {
      const profile = this.career.ledger()?.profiles.find(p => p.id === seat.profileId);
      const unlocks = seat.unlocks.map(id => ACHIEVEMENTS[id] ?? id).join(', ');
      return `${profile?.name ?? 'Player'} earned ${seat.xp} XP${unlocks ? ' · ' + unlocks : ''}`;
    }).join(' · ') ?? '';
  }

  activeCareerRecord() {
    return this.career.reward(this.sessionStore.sessionId()) ?? null;
  }

  matchDurationMs(): number | null {
    const start = this.sessionStore.createdAt();
    const end = this.sessionStore.completedAt() ?? this.sessionStore.updatedAt();
    return start > 0 && end >= start ? end - start : null;
  }

  dismissRankBanner(): void {
    this.rankBannerHandle?.cancel();
    this.rankBannerHandle = null;
    this.activeRankBanner.set(null);
  }

  selectCareerProfile(seat: number, id: string): void {
    const profile = this.career.ledger()?.profiles.find(p => p.id === id);
    if (profile && this.profileIds.some((selected, index) => index !== seat && selected === id)) return;
    this.profileIds[seat] = profile?.id ?? null;
    if (profile) this.playerNames[seat] = profile.name;
    this.refresh();
  }

  openRules(): void {
    this.showSettings = false;
    this.showRules = true;
    this.audio.warmUp();
    this.safePlaySound('ui-tap');
    this.refresh();
  }

  openSettings(): void {
    this.showRules = false;
    this.showSettings = true;
    this.audio.warmUp();
    this.safePlaySound('ui-tap');
    this.refresh();
  }

  closeModal(): void {
    this.showRules = false;
    this.showSettings = false;
    this.refresh();
  }

  async installPwa(): Promise<void> {
    const outcome = await this.pwaInstall.triggerInstall();
    if (outcome === 'accepted') {
      this.announcement = 'Ludo Arena installation accepted.';
    } else if (outcome === 'manual-guidance') {
      this.announcement = 'Use browser Share -> Add to Home Screen to install Ludo Arena.';
    }
    this.refresh();
  }

  async applyAppUpdate(): Promise<void> {
    this.handleBackgroundCheckpoint();
    await this.persistence.flushPendingWrites();
    await this.pwaInstall.activateUpdate();
  }

  resumeSavedMatch(): boolean {
    this.sessionInitiated = true;
    this.audio.warmUp();
    this.cancelAllAnimations();
    const loadRes = this.sessionFacade.restoreSessionFromStorage();
    if (loadRes.status !== 'SUCCESS') {
      if (loadRes.status === 'CORRUPT_DISCARDED') {
        this.announcement = 'Saved match was invalid and could not be resumed.';
      } else if (loadRes.status === 'UNSUPPORTED_VERSION') {
        this.announcement = `Saved match uses unsupported schema version v${loadRes.version}.`;
      }
      this.screen = 'home';
      this.refresh();
      return false;
    }
    this.enterHydratedSession(loadRes.snapshot, loadRes.durable);
    return true;
  }

  continueGame(): boolean {
    return this.resumeSavedMatch();
  }

  setup(opponents: number): void {
    const entryMode: SetupEntryMode = opponents > 0 ? 'computer' : 'offline';
    const initialCount: SupportedPlayerCount =
      opponents > 0
        ? (Math.min(4, Math.max(2, opponents + 1)) as SupportedPlayerCount)
        : 4;
    this.openSetupForMode(entryMode, initialCount);
  }

  setupFriendsPassAndPlay(): void {
    this.openSetupForMode('friends', 4);
  }

  setupVsComputer(count: SupportedPlayerCount = 2): void {
    this.openSetupForMode('computer', count);
  }

  private openSetupForMode(entryMode: SetupEntryMode, initialCount: SupportedPlayerCount): void {
    void this.career.refresh();
    this.setupEntryMode = entryMode;
    this.acceptedSharedRules = null;
    this.sessionInitiated = true;
    this.audio.warmUp();
    this.showReplaceSaveConfirm = false;
    this.pendingConfirmAction = null;
    this.cancelAllAnimations();
    this.sessionFacade.enterConfiguring();
    this.screen = 'setup';
    this.difficulty = this.preferences.defaultDifficulty();
    this.maxConsecutiveSixes = this.preferences.defaultMaxConsecutiveSixes();
    const board = resolveAutomaticBoard(initialCount);
    this.playerCount = board.playerCount;
    this.selectedColors = [...board.defaultColors];
    this.playerNames = board.defaultColors.map(color => defaultPlayerNameForColor(color));
    this.types = defaultSeatTypesForMode(entryMode, board.playerCount);
    this.profileIds = Array<string | null>(board.playerCount).fill(null);
    this.seatDifficulties = [];
    if (!board.allowAdvantageModes) {
      this.gameMode = 'classic';
    }
    this.applyDicePreset();
    this.refresh();
  }

  setSeatDifficulty(index: number, value: string): void {
    this.seatDifficulties[index] = value === 'easy' || value === 'medium' || value === 'hard' ? value : undefined;
    this.refresh();
  }

  openSetupPreservingActiveMatch(): void {
    if (this.rolling || this.animatingMove) return;
    this.cancelAllAnimations();
    if (this.screen === 'game' && this.engine.phase !== 'GAME_OVER') {
      this.sessionFacade.pauseSession(this.diceDisplayByPlayer, {
        difficulty: this.difficulty,
        maxConsecutiveSixes: this.maxConsecutiveSixes
      });
    }
    this.sessionFacade.enterConfiguring();
    this.screen = 'setup';
    this.showReplaceSaveConfirm = false;
    this.pendingConfirmAction = null;
    this.refresh();
  }

  applyYellowVsRedPreset(): void {
    this.setupEntryMode = 'computer';
    this.playerCount = 2;
    this.profileIds = [null, null];
    this.seatDifficulties = [];
    this.selectedColors = ['yellow', 'red'];
    this.playerNames = ['You', 'Bot'];
    this.types = ['human', 'computer'];
    this.refresh();
  }

  resetCustomProbabilities(): void {
    this.customBlueSix = 35;
    this.customRedSix = 8;
    this.applyDicePreset();
    this.refresh();
  }

  setPlayerCount(count: number): void {
    if (!isSupportedPlayerCount(count)) return;
    const reconciled = reconcileSetupState({
      previousCount: this.playerCount,
      nextCount: count,
      entryMode: this.setupEntryMode,
      selectedColors: this.selectedColors,
      playerNames: this.playerNames,
      types: this.types,
      profileIds: this.profileIds,
      seatDifficulties: this.seatDifficulties,
      gameMode: this.gameMode
    });
    this.playerCount = reconciled.playerCount;
    this.selectedColors = reconciled.selectedColors;
    this.playerNames = reconciled.playerNames;
    this.types = reconciled.types;
    this.profileIds = reconciled.profileIds;
    this.seatDifficulties = reconciled.seatDifficulties;
    this.gameMode = reconciled.gameMode;
    this.applyDicePreset();
    this.refresh();
  }

  setMode(mode: GameMode): void {
    this.gameMode = this.allowAdvantageModes ? mode : 'classic';
    this.applyDicePreset();
    this.refresh();
  }

  setAdvantagePreset(preset: AdvantagePreset): void {
    if (!ALLOW_ADVANTAGE) return;
    this.advantagePreset = preset;
    this.applyDicePreset();
    this.refresh();
  }

  applyDicePreset(): void {
    this.customProbabilityError = null;
    this.customProbabilityNotice = null;
    if (!ALLOW_ADVANTAGE || this.gameMode === 'classic') {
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

  get activeBlueGreenOtherFacePercent(): number {
    return Math.round(this.diceService.config.blueGreen[1] * 1000) / 10;
  }

  get activeRedYellowOtherFacePercent(): number {
    return Math.round(this.diceService.config.redYellow[1] * 1000) / 10;
  }

  hasEditionIncompatibleSave(): boolean {
    return this.sessionStore.hasEditionIncompatibleSave();
  }

  needsSharedRulesConsent(): boolean {
    return ALLOW_ADVANTAGE && this.gameMode === 'advantage' && this.humanSeatCount > 1;
  }

  private sharedRulesKey(): string {
    return JSON.stringify([this.playerCount, this.setupColors, this.playerNames, this.types,
      this.advantagePreset, this.activeBlueGreenSixPercent, this.activeRedYellowSixPercent]);
  }

  sharedRulesAccepted(): boolean {
    return this.acceptedSharedRules !== null && this.acceptedSharedRules === this.sharedRulesKey();
  }

  acceptSharedRules(accepted: boolean): void {
    this.acceptedSharedRules = accepted ? this.sharedRulesKey() : null;
    this.refresh();
  }

  canStartGame(): boolean {
    if (!this.allowAdvantageModes && this.gameMode !== 'classic') return false;
    if (this.needsSharedRulesConsent() && !this.sharedRulesAccepted()) return false;
    if (!isSupportedPlayerCount(this.playerCount) || new Set(this.setupColors).size !== this.playerCount ||
        this.setupColors.some(color => !this.colors.includes(color))) return false;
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

  requestStartGame(): void {
    if (this.hasPendingCareerCompletion()) {
      this.sessionFacade.retryCareerCompletion();
      return;
    }
    if (!this.canStartGame()) {
      this.refresh();
      return;
    }
    this.sessionFacade.refreshStoredSummaries();
    if (this.hasResumableMatch() || this.hasEditionIncompatibleSave() || this.unsupportedSaveVersion() !== null) {
      this.showReplaceSaveConfirm = true;
      this.refresh();
      return;
    }
    this.startGame();
  }

  confirmReplaceAndStartGame(): void {
    this.showReplaceSaveConfirm = false;
    this.startGame({ allowOverwriteUnsupported: true });
  }

  cancelReplaceSaveConfirm(): void {
    this.showReplaceSaveConfirm = false;
    this.refresh();
  }

  requestDiscardSavedMatch(): void {
    this.showSettings = false;
    this.pendingConfirmAction = 'discard-save';
    this.refresh();
  }

  requestRestartMatch(): void {
    this.showSettings = false;
    this.pendingConfirmAction = 'restart-match';
    this.refresh();
  }

  requestSaveAndExitMatch(): void {
    this.showSettings = false;
    this.showRules = false;
    this.pendingConfirmAction = 'save-and-exit';
    this.refresh();
  }

  confirmPendingSessionAction(): void {
    const action = this.pendingConfirmAction;
    this.pendingConfirmAction = null;
    if (action === 'discard-save') {
      this.discardSavedMatch();
    } else if (action === 'restart-match') {
      this.restart();
    } else if (action === 'save-and-exit') {
      this.backHome();
    } else {
      this.refresh();
    }
  }

  cancelPendingSessionAction(): void {
    this.pendingConfirmAction = null;
    this.refresh();
  }

  canForfeitPlayer(player: Player): boolean {
    return (
      this.screen === 'game' &&
      this.engine.phase !== 'GAME_OVER' &&
      this.engine.isPlayerActiveEligible(player)
    );
  }

  forfeitActionLabel(player: Player): string {
    if (player.type === 'computer') return 'Remove Computer';
    return player.id === this.engine.currentPlayer?.id ? 'Leave Match' : 'Remove Player';
  }

  requestPlayerForfeit(playerId: number): void {
    const player = this.engine.players.find(p => p.id === playerId);
    if (!player || !this.canForfeitPlayer(player)) return;
    this.showSettings = false;
    this.showRules = false;
    this.pendingForfeitPlayerId = playerId;
    this.safePlaySound('ui-tap');
    this.refresh();
  }

  cancelPlayerForfeit(): void {
    this.pendingForfeitPlayerId = null;
    this.refresh();
  }

  confirmPlayerForfeit(): void {
    const playerId = this.pendingForfeitPlayerId;
    this.pendingForfeitPlayerId = null;
    if (playerId === null) {
      this.refresh();
      return;
    }
    this.executeOrQueuePlayerForfeit(playerId);
  }

  /**
   * Executes an atomic mid-game forfeit immediately when idle, or queues it to the next clean
   * transaction boundary and fast-forwards in-flight animation when called during motion/rolling.
   */
  executeOrQueuePlayerForfeit(playerId: number): boolean {
    const target = this.engine.players.find(p => p.id === playerId);
    if (!target || !this.canForfeitPlayer(target)) return false;

    this.turnManager.cancelBotSchedule();
    this.botPlayer.aiDecisionService.cancelActiveSearch('PLAYER_FORFEITED');

    if (this.rolling || this.animatingMove) {
      if (!this.pendingForfeitQueue.includes(playerId)) {
        this.pendingForfeitQueue.push(playerId);
      }
      this.diceAnimation.fastForwardActiveRoll();
      this.tokenAnimation.fastForwardActiveMotion();
      this.announcement = `Removing ${target.name}...`;
      this.refresh();
      return true;
    }

    return this.applyAtomicForfeit(playerId);
  }

  private flushPendingForfeits(): boolean {
    if (this.pendingForfeitQueue.length === 0) return false;
    const queued = [...this.pendingForfeitQueue];
    this.pendingForfeitQueue = [];
    let appliedAny = false;
    for (const id of queued) {
      if (this.applyAtomicForfeit(id)) {
        appliedAny = true;
      }
    }
    return appliedAny;
  }

  private applyAtomicForfeit(playerId: number): boolean {
    if (this.screen !== 'game') return false;
    const outcome = this.engine.forfeitPlayer(playerId);
    if (!outcome.ok || !outcome.player) return false;

    this.turnManager.cancelBotSchedule();
    this.botPlayer.aiDecisionService.cancelActiveSearch('PLAYER_FORFEITED');
    this.sessionFacade.clearPendingRoll();
    this.turnSequence++;

    if (outcome.matchEnded) {
      this.validTokens = [];
      this.coordinator.cancelAll();
      this.winnerOverlayDismissed = false;
      this.announcedRankPlayerIds = new Set(this.engine.ranking);
      if (outcome.completionReason === 'abandoned') {
        this.announcement = `${outcome.player.name} left the match. Match ended by forfeit.`;
      } else {
        this.safePlaySound('victory');
        this.announcement = `${outcome.player.name} left the match. ${this.playerNameFor(this.engine.ranking[0])} wins by forfeit!`;
      }
    } else if (outcome.wasCurrentPlayer) {
      this.validTokens = [];
      this.coordinator.cancelAll();
      this.turnManager.syncActivePlayer(
        this.engine.currentPlayer.id,
        this.engine.currentPlayer.color
      );
      this.announcement = `${outcome.player.name} left the match. ${this.engine.currentPlayer.name}'s turn`;
      if (this.engine.currentPlayer.type === 'human') {
        this.safePlaySound('turn-notify');
      }
    } else if (this.engine.phase === 'SELECTING_TOKEN') {
      this.validTokens = outcome.legalMovesAfter;
      this.announcement = `${outcome.player.name} left the match. ${this.engine.currentPlayer.name}'s turn`;
    } else {
      this.validTokens = [];
      this.coordinator.cancelAll();
      this.turnManager.syncActivePlayer(
        this.engine.currentPlayer.id,
        this.engine.currentPlayer.color
      );
      this.announcement = `${outcome.player.name} left the match. ${this.engine.currentPlayer.name}'s turn`;
    }

    this.save();
    if (this.platform.isAndroidNative()) {
      void this.persistence.flushPendingWrites();
    }
    this.refresh();
    if (!outcome.matchEnded) {
      this.scheduleComputerTurn();
    }
    return true;
  }

  discardSavedMatch(): void {
    if (this.hasPendingCareerCompletion()) {
      this.sessionFacade.retryCareerCompletion();
      return;
    }
    this.cancelAllAnimations();
    this.sessionFacade.discardSession();
    this.showReplaceSaveConfirm = false;
    this.pendingConfirmAction = null;
    this.announcement = 'Saved match discarded.';
    this.refresh();
  }

  startGame(options?: { allowOverwriteUnsupported?: boolean }): void {
    if (this.hasPendingCareerCompletion()) {
      this.sessionFacade.retryCareerCompletion();
      return;
    }
    this.sessionInitiated = true;
    this.audio.warmUp();
    this.showReplaceSaveConfirm = false;
    this.pendingConfirmAction = null;
    this.winnerOverlayDismissed = false;
    if (this.gameMode === 'advantage' && this.advantagePreset === 'custom') {
      if (!isValidCustomSixPercent(this.customBlueSix) || !isValidCustomSixPercent(this.customRedSix)) {
        this.customProbabilityError =
          'Custom six probabilities must be valid numbers between 1% and 99%.';
        this.refresh();
        return;
      }
    }
    if (!this.canStartGame()) {
      this.refresh();
      return;
    }

    this.cancelAllAnimations();
    this.applyDicePreset();

    const descriptors: PlayerDescriptor[] = this.setupColors.map((color, i) => {
      const rawName =
        typeof this.playerNames[i] === 'string' ? this.playerNames[i].trim().slice(0, 40) : '';
      const fallbackName = `${color.charAt(0).toUpperCase()}${color.slice(1)} Player`;
      return {
        id: i + 1,
        name: rawName || fallbackName,
        color,
        type: this.types[i],
        ...(this.playerCount > 4 && this.types[i] === 'computer' && this.seatDifficulties[i]
          ? { difficulty: this.seatDifficulties[i] } : {})
      };
    });

    const resolvedBoard = this.resolvedBoard;
    const matchConfig: MatchConfiguration = {
      ...(resolvedBoard.playerCount > 4 || this.career.supported
        ? { boardId: resolvedBoard.boardId, boardVersion: resolvedBoard.boardVersion } : {}),
      ...(this.profileIds.some(Boolean) ? { profileIds: descriptors.map((p, i) =>
        p.type === 'human' ? this.profileIds[i] ?? null : null) } : {}),
      players: descriptors,
      gameMode: this.gameMode,
      advantagePreset: this.advantagePreset,
      difficulty: this.difficulty,
      maxConsecutiveSixes: this.maxConsecutiveSixes,
      extraTurnOnCapture: true,
      customProbabilities: {
        blueGreenSixPercent: this.customBlueSix,
        redYellowSixPercent: this.customRedSix
      }
    };

    const saveRes = this.sessionFacade.createAndStartSession(matchConfig, options);
    if (!saveRes.ok && saveRes.detail === 'CAREER_CHECKPOINT_PENDING') return;
    if (!saveRes.ok && (saveRes.detail === 'UNSUPPORTED_FUTURE_VERSION_PRESENT' || saveRes.detail === 'EDITION_INCOMPATIBLE')) {
      this.showReplaceSaveConfirm = true;
      this.refresh();
      return;
    }

    this.screen = 'game';
    this.validTokens = [];
    this.announcedRankPlayerIds.clear();
    this.diceDisplayByPlayer.clear();
    this.diceAnimation.reset();
    this.turnSequence++;
    this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
    this.announcement = `${this.engine.currentPlayer.name}'s turn`;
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
      !this.engine.isPlayerActiveEligible(activePlayer) ||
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
    const reducedMotion = this.isReducedMotion();
    if (!reducedMotion) this.diceAnimation.prepareRoll(playerIdAtStart);

    const pending = this.sessionStore.pendingRoll();
    const previousDice = this.engine.dice;
    const result = pending?.playerId === playerIdAtStart ? pending.dice
      : (this.engine.boardId === 'classic-square' ? this.diceService.roll(activePlayer.color)
        : this.diceService.roll(activePlayer.color, undefined, this.engine.boardId)) as ValidDiceValue;
    this.engine.dice = result;

    const checkpoint = this.sessionFacade.recordPendingRoll(
      { playerId: activePlayer.id, dice: result },
      this.diceDisplayByPlayer
    );
    this.coordinator.markDiceRolling(epoch);
    this.refresh();

    if (this.platform.isAndroidNative()) {
      const saved = await this.persistence.flushPendingWrites();
      if (
        !this.coordinator.isEpochValid(epoch) ||
        this.turnSequence !== turnAtStart ||
        this.screen !== 'game'
      ) {
        return;
      }
      if (!checkpoint.ok || !saved) {
        this.coordinator.cancelAll();
        this.engine.dice = previousDice;
        this.engine.phase = 'WAITING_FOR_ROLL';
        this.rolling = false;
        this.announcement = this.storageUnavailableMessage();
        this.flushPendingForfeits();
        this.backNavigation.flushQueuedBackRequestIfIdle();
        this.refresh();
        return;
      }
    }

    try {
      await this.diceAnimation.animateRoll(
        activePlayer.id,
        result,
        this.audio,
        reducedMotion || document.hidden || !this.androidLifecycle.isActive()
      );
    } catch (error) {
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

    if (this.pendingForfeitQueue.includes(playerIdAtStart)) {
      this.sessionFacade.clearPendingRoll();
      this.coordinator.cancelAll();
      this.flushPendingForfeits();
      this.backNavigation.flushQueuedBackRequestIfIdle();
      return;
    }

    await this.resolveRoll(result, epoch);
    this.flushPendingForfeits();
    this.backNavigation.flushQueuedBackRequestIfIdle();
    this.refresh();
  }

  resolveRoll(result: number, epoch?: number): Promise<void> | void {
    this.sessionFacade.clearPendingRoll();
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
        this.turnManager.syncActivePlayer(
          this.engine.currentPlayer.id,
          this.engine.currentPlayer.color
        );
        if (this.engine.currentPlayer.type === 'human' && this.engine.currentPlayer.id !== rollingPlayer?.id) {
          this.safePlaySound('turn-notify');
        }
      }
      this.save();
      this.refresh();
      this.scheduleComputerTurn();
      return;
    }

    if (evaluation === 'NO_LEGAL_MOVES') {
      this.validTokens = [];
      this.turnManager.cancelBotSchedule();
      this.botPlayer.aiDecisionService.cancelActiveSearch('NO_LEGAL_MOVES');
      this.coordinator.completeTurn(epoch);
      if ((this.engine.phase as string) === 'GAME_OVER') {
        this.winnerOverlayDismissed = false;
        this.announcement = `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
      } else {
        if (this.engine.currentPlayer) {
          this.turnManager.syncActivePlayer(
            this.engine.currentPlayer.id,
            this.engine.currentPlayer.color
          );
          if (this.engine.currentPlayer.type === 'human') {
            this.safePlaySound('turn-notify');
          }
        }
        this.announcement = 'No valid move. Turn passed.';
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
    if (this.engine.currentPlayer.type === 'computer') {
      this.announcement = `${this.engine.currentPlayer.name} rolled ${result} — Computer is thinking...`;
    } else {
      const count = this.validTokens.length;
      this.announcement = `Rolled ${result}. ${count} legal token${count > 1 ? 's' : ''} available — choose a highlighted token`;
    }
    this.save();
    const automaticMove = this.moveSingleHumanToken();
    if (automaticMove) return automaticMove;
    this.backNavigation.flushQueuedBackRequestIfIdle();
    this.refresh();
    this.scheduleComputerTurn();
  }

  private moveSingleHumanToken(): Promise<void> | undefined {
    const token = this.engine.automaticToken();
    if (token === undefined || this.sessionStore.multiTabConflict()) return undefined;
    this.validTokens = [];
    return this.selectToken(token, 'human', true);
  }

  async selectToken(token: number, origin: ActionOrigin = 'human', automatic = false): Promise<void> {
    if (
      this.screen !== 'game' ||
      this.sessionStore.multiTabConflict() !== null ||
      this.rolling ||
      this.animatingMove ||
      this.engine.phase !== 'SELECTING_TOKEN'
    ) {
      return;
    }
    const player = this.engine.currentPlayer;
    if (
      !this.engine.isPlayerActiveEligible(player) ||
      player.type !== origin
    ) {
      return;
    }
    const dice = this.engine.dice;
    if (
      !isValidDiceValue(dice) ||
      !isValidTokenIndex(token) ||
      (automatic ? this.engine.automaticToken() !== token : !this.validTokens.includes(token)) ||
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

    const previewedCaptures = this.engine.previewCaptures(token, dice, player);

    const startDisplayCoord: [number, number] = isHomeRelease
      ? this.getYardSlotDisplayCoord(player.color, token)
      : this.toDisplayCoord(this.engine.getCoordinate(player.color, initialPosition)!);

    const engineSteps = this.engine.getStepCoordinates(player.color, initialPosition, dice);
    const stepDisplayCoords = engineSteps.map(([r, c]) => this.toDisplayCoord([r, c]));
    const radial = this.engine.boardId !== 'classic-square';
    const atStep = (row: number, col: number) => stepDisplayCoords.findIndex(([r, c]) => r === row && c === col);

    this.engine.phase = 'MOVING';
    this.animatingMove = true;
    this.validTokens = [];
    this.announcement = automatic ? `${player.name} moves the single active token automatically.`
      : `${player.name} moving token ${token + 1}...`;
    this.coordinator.markTokenMoving(epoch);
    this.refresh();

    try {
      const targetPos = isHomeRelease ? 0 : initialPosition + dice;
      const nextFinishedCount =
        targetPos === this.engine.route.finish ? player.finished + 1 : player.finished;
      await this.tokenAnimation.animateTokenHops({
        playerId: player.id,
        tokenIndex: token,
        color: player.color,
        startDisplayCoord,
        stepDisplayCoords,
        isHomeRelease,
        finishedCount: nextFinishedCount,
        isSafeStarCell: radial ? (row, col) => {
          const cell = engineSteps[atStep(row, col)];
          return !!cell && !!radialCell(this.engine.boardDefinition, ...cell)?.isStar;
        } : isDisplayStarCell,
        isHomeLaneCell: radial ? (row, col) => {
          const step = atStep(row, col);
          return step >= 0 && !isHomeRelease && initialPosition + step + 1 >= this.engine.route.homeStart;
        } : isDisplayHomeLaneCell,
        isFinalHomeCell: radial ? (row, col) => !isHomeRelease && atStep(row, col) >= 0 &&
          initialPosition + atStep(row, col) + 1 === this.engine.route.finish : isDisplayCenterCell,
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
      console.warn(
        'Token hop animation failed; completing selected legal move deterministically.',
        error
      );
      this.tokenAnimation.cancel();
      this.visualEffects.clearAll();
    }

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

    this.engine.phase = 'SELECTING_TOKEN';
    const outcome = this.engine.move(token, dice, automatic ? 'automatic' : origin);
    this.engine.resolveTurn(dice, outcome.captures, outcome.finished);

    if (outcome.captures > 0 && previewedCaptures.length > 0) {
      try {
        this.save();
        await this.tokenAnimation.animateCaptures({
          captures: previewedCaptures.map(c => ({
            playerId: c.playerId,
            tokenIndex: c.tokenIndex,
            color: c.color,
            reversePath: this.engine.getReverseTrack(c.color, c.position).map(coord => this.toDisplayCoord(coord)),
            fromDisplayCoord: this.toDisplayCoord(c.coordinate),
            toYardDisplayCoord: this.getYardSlotDisplayCoord(c.color, c.tokenIndex)
          })),
          attackerColor: player.color,
          effects: this.visualEffects,
          audio: this.audio,
          checkpoint: this.platform.isAndroidNative() ? this.persistence.flushPendingWrites() : undefined,
          shouldSettle: () => !this.androidLifecycle.isActive() || document.hidden,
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
        console.warn(
          'Capture animation failed; preserving committed capture and snapping visuals.',
          error
        );
        this.tokenAnimation.cancel();
        this.visualEffects.clearAll();
      }
    }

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
    const phaseAfterTurn = this.engine.phase as string;
    const justCompletedPlayerRank =
      player.finished >= 4 &&
      this.engine.ranking.includes(player.id) &&
      !this.announcedRankPlayerIds.has(player.id);

    if (justCompletedPlayerRank) {
      this.announcedRankPlayerIds.add(player.id);
      this.triggerPlayerRankCelebration(player, phaseAfterTurn === 'GAME_OVER');
    }

    const queuedForfeitsApplied = this.flushPendingForfeits();
    if (queuedForfeitsApplied) {
      this.backNavigation.flushQueuedBackRequestIfIdle();
      return;
    }

    if (phaseAfterTurn === 'GAME_OVER') {
      this.turnManager.cancelBotSchedule();
      this.winnerOverlayDismissed = false;
      this.announcedRankPlayerIds = new Set(this.engine.ranking);
      this.safePlaySound('victory');
      this.announcement = `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
    } else if (justCompletedPlayerRank) {
      const rankNum = this.engine.ranking.indexOf(player.id) + 1;
      this.announcement =
        rankNum === 1
          ? `${player.name} finishes 1st Place! ${this.engine.currentPlayer.name}'s turn`
          : `${player.name} finishes #${rankNum}! ${this.engine.currentPlayer.name}'s turn`;
      if (this.engine.currentPlayer.type === 'human') {
        this.safePlaySound('turn-notify');
      }
    } else if (this.engine.currentPlayer.id === previousPlayerId) {
      this.safePlaySound('extra-turn');
      this.announcement = outcome.captures
        ? `Captured ${outcome.captures} token${outcome.captures > 1 ? 's' : ''}! Bonus roll for ${player.name}`
        : outcome.finished
          ? `Token reached home! — bonus roll for ${player.name}`
          : `Rolled a 6! Bonus roll for ${player.name}`;
    } else {
      if (this.engine.currentPlayer.type === 'human') {
        this.safePlaySound('turn-notify');
      }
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
    if (outcome.captures === 0) this.save();
    this.backNavigation.flushQueuedBackRequestIfIdle();
    this.refresh();
    this.scheduleComputerTurn();
  }

  scheduleComputerTurn(): void {
    if (this.screen !== 'game' || this.engine.phase === 'GAME_OVER') {
      this.turnManager.cancelBotSchedule();
      return;
    }
    const activePlayer = this.engine.currentPlayer;
    if (
      !this.engine.isPlayerActiveEligible(activePlayer) ||
      activePlayer.type !== 'computer'
    ) {
      return;
    }

    if (this.engine.phase === 'WAITING_FOR_ROLL') {
      const context: BotScheduleContext = {
        sessionEpoch: this.coordinator.currentEpoch(),
        turnId: this.turnSequence,
        expectedPlayerId: activePlayer.id,
        expectedPhase: 'WAITING_FOR_ROLL',
        sessionId: this.sessionStore.sessionId(),
        expectedRevision: this.sessionStore.revision()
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
        expectedPhase: 'SELECTING_TOKEN',
        sessionId: this.sessionStore.sessionId(),
        expectedRevision: this.sessionStore.revision()
      };
      this.turnManager.scheduleBotAction(
        () => {
          const decisionContext = this.botPlayer.aiDecisionService.createDecisionContext(
            this.engine,
            this.sessionStore.configuration()?.players[this.engine.currentPlayerIndex]?.difficulty ?? this.difficulty,
            {
              diceConfig: this.diceService.config,
              sessionId: context.sessionId ?? 'local-session',
              turnId: context.turnId,
              expectedRevision: context.expectedRevision ?? 0,
              sessionEpoch: context.sessionEpoch
            }
          );
          if (!decisionContext || !this.isBotContextValid(context)) {
            return;
          }
          const decision = this.botPlayer.aiDecisionService.decideSync(decisionContext);
          if (
            this.isBotContextValid(context) &&
            this.botPlayer.aiDecisionService.validateDecisionForLiveSession(
              decision,
              decisionContext,
              {
                engine: this.engine,
                sessionId: this.sessionStore.sessionId(),
                revision: this.sessionStore.revision(),
                turnId: this.turnSequence,
                sessionEpoch: this.coordinator.currentEpoch()
              }
            )
          ) {
            void this.selectToken(decision.tokenIndex, 'computer');
          }
        },
        'select',
        context,
        ctx => this.isBotContextValid(ctx)
      );
    }
  }

  private isBotContextValid(ctx: BotScheduleContext): boolean {
    const activePlayer = this.engine.currentPlayer;
    const sessionMatches =
      ctx.sessionId === undefined || this.sessionStore.sessionId() === ctx.sessionId;
    const revisionMatches =
      ctx.expectedRevision === undefined ||
      this.sessionStore.revision() === ctx.expectedRevision;
    return (
      this.screen === 'game' &&
      !this.rolling &&
      !this.animatingMove &&
      sessionMatches &&
      revisionMatches &&
      this.coordinator.isEpochValid(ctx.sessionEpoch) &&
      this.turnSequence === ctx.turnId &&
      this.engine.isPlayerActiveEligible(activePlayer) &&
      activePlayer.id === ctx.expectedPlayerId &&
      activePlayer.type === 'computer' &&
      this.engine.phase === ctx.expectedPhase
    );
  }

  save(): void {
    const res = this.sessionFacade.saveCheckpoint(this.diceDisplayByPlayer, {
      syncRuleOverrides: {
        difficulty: this.difficulty,
        maxConsecutiveSixes: this.maxConsecutiveSixes
      }
    });
    if (!res.ok && res.reason === 'STORAGE_FAILED') {
      this.announcement = this.storageUnavailableMessage();
      this.refresh();
    }
  }

  restart(): void {
    if (this.hasPendingCareerCompletion()) {
      this.sessionFacade.retryCareerCompletion();
      return;
    }
    this.cancelAllAnimations();
    this.sessionFacade.discardSession();
    this.sessionFacade.enterConfiguring();
    this.winnerOverlayDismissed = false;
    this.pendingConfirmAction = null;
    this.screen = 'setup';
    this.refresh();
  }

  replayMatch(): void {
    if (this.hasPendingCareerCompletion()) {
      this.sessionFacade.retryCareerCompletion();
      return;
    }
    this.sessionInitiated = true;
    this.audio.warmUp();
    this.winnerOverlayDismissed = false;
    this.cancelAllAnimations();
    const replayed = this.sessionFacade.replaySession();
    if (!replayed.started || !replayed.configuration) {
      this.startGame();
      return;
    }

    this.syncComponentFieldsFromConfiguration(replayed.configuration);
    this.screen = 'game';
    this.validTokens = [];
    this.announcedRankPlayerIds.clear();
    this.diceDisplayByPlayer.clear();
    this.diceAnimation.reset();
    this.turnSequence++;
    this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
    this.announcement = `${this.engine.currentPlayer.name}'s turn`;
    this.scheduleComputerTurn();
    this.refresh();
  }

  backHome(): void {
    const wasInGame = this.screen === 'game';
    this.cancelAllAnimations();
    this.showReplaceSaveConfirm = false;
    this.pendingConfirmAction = null;
    this.showSettings = false;
    this.showRules = false;
    this.winnerOverlayDismissed = false;

    if (wasInGame) {
      const pauseRes = this.sessionFacade.pauseSession(this.diceDisplayByPlayer, {
        difficulty: this.difficulty,
        maxConsecutiveSixes: this.maxConsecutiveSixes
      });
      if (!pauseRes.ok) {
        if (pauseRes.reason === 'CONFLICT_DETECTED') {
          this.announcement =
            'Match was modified in another tab; local exit paused without overwriting newer save.';
        } else {
          this.announcement = this.storageUnavailableMessage();
        }
      } else if (this.platform.isAndroidNative() && this.persistence.hasPendingNativeWrites()) {
        this.announcement = 'Saving game?';
        const turn = this.turnSequence;
        void this.persistence.flushPendingWrites().then(saved => {
          if (this.screen !== 'home' || this.turnSequence !== turn) return;
          this.sessionFacade.refreshStoredSummaries();
          this.announcement = saved ? 'Game saved.' : this.storageUnavailableMessage();
          this.refresh();
        });
      } else if (!pauseRes.durable) {
        this.announcement = this.storageUnavailableMessage();
      } else {
        this.announcement = 'Game saved.';
      }
    } else {
      this.sessionFacade.refreshStoredSummaries();
    }

    this.screen = 'home';
    this.refresh();
  }

  onMaxConsecutiveSixesSettingChange(limit: number): void {
    this.maxConsecutiveSixes = limit;
    this.preferences.updateDefaultMaxConsecutiveSixes(limit);
    if (this.screen === 'game' && this.sessionStore.lifecycle() === 'ACTIVE') {
      this.sessionFacade.updateActiveMatchConsecutiveSixes(limit, this.diceDisplayByPlayer);
    }
    this.refresh();
  }

  onDifficultySettingChange(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.preferences.updateDefaultDifficulty(difficulty);
    if (this.screen === 'game' && this.sessionStore.lifecycle() === 'ACTIVE') {
      this.sessionFacade.updateActiveMatchDifficulty(difficulty, this.diceDisplayByPlayer);
    }
    this.refresh();
  }

  onVisualQualityChange(mode: VisualQualityMode): void {
    this.preferences.updateVisualQuality(mode);
    this.animationQuality.setMode(mode);
    this.refresh();
  }

  onAnimationSpeedChange(speed: AnimationSpeed): void {
    this.preferences.updateAnimationSpeed(speed);
    this.refresh();
  }

  onAudioVolumeChange(percentRaw: string): void {
    const pct = Number(percentRaw);
    if (!Number.isFinite(pct)) return;
    const vol = Math.min(1, Math.max(0, pct / 100));
    this.preferences.updateVolume(vol);
    this.audio.volume = vol;
    this.refresh();
  }

  onGameplayGainChange(percentRaw: string): void {
    const pct = Number(percentRaw);
    if (!Number.isFinite(pct)) return;
    const gain = Math.min(3, Math.max(0, pct / 100));
    this.preferences.updateGameplayGain(gain);
    this.audio.gameplayGain = gain;
    this.refresh();
  }

  onMusicVolumeChange(percentRaw: string): void {
    const pct = Number(percentRaw);
    if (!Number.isFinite(pct)) return;
    const vol = Math.min(1, Math.max(0, pct / 100));
    this.preferences.updateMusicVolume(vol);
    this.audio.musicVolume = vol;
    this.refresh();
  }

  restoreAudioDefaults(): void {
    const prefs = this.preferences.restoreAudioDefaults();
    this.audio.restoreDefaults();
    this.audio.muted = prefs.muted;
    this.audio.warmUp();
    this.safePlaySound('ui-tap');
    this.refresh();
  }

  resolveMultiTabSync(): void {
    this.cancelAllAnimations();
    const res = this.sessionFacade.restoreSessionFromStorage();
    if (res.status === 'SUCCESS') {
      this.enterHydratedSession(res.snapshot, res.durable);
    } else {
      this.sessionStore.setMultiTabConflict(null);
      this.screen = 'home';
      this.refresh();
    }
  }

  resolveMultiTabTakeover(): void {
    this.sessionFacade.takeOverSession(this.diceDisplayByPlayer);
    this.refresh();
  }

  toggleFullscreen(): void {
    if (this.platform.isAndroidNative()) {
      void this.systemUi.toggleImmersiveMode(true).then(immersive => {
        this.isFullscreen = immersive;
        this.refresh();
      });
      return;
    }
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen?.()
        .then(() => {
          this.isFullscreen = true;
          this.refresh();
        })
        .catch(() => {});
    } else {
      document
        .exitFullscreen?.()
        .then(() => {
          this.isFullscreen = false;
          this.refresh();
        })
        .catch(() => {});
    }
  }

  diceDots(value: number): number[] {
    return [...(PIP_PATTERNS[value] ?? PIP_PATTERNS[1])];
  }

  playerNameFor(id: number): string {
    return this.engine.players.find(player => player.id === id)?.name ?? 'Player';
  }

  get diceResults(): Record<number, number> {
    return Object.fromEntries(this.diceDisplayByPlayer);
  }

  toggleTheme(): void {
    this.preferences.toggleTheme();
    void this.systemUi.syncSystemBars(this.isActiveSurfaceDark());
    this.refresh();
  }

  toggleSound(): void {
    const nextMuted = this.preferences.toggleMuted();
    this.audio.muted = nextMuted;
    if (!nextMuted) {
      this.audio.warmUp();
    }
    this.refresh();
  }

  toggleHaptics(): void {
    const nextEnabled = this.preferences.toggleHaptics();
    this.audio.hapticsEnabled = nextEnabled;
    if (nextEnabled) {
      this.haptics.triggerPrimaryTap();
    }
    this.refresh();
  }

  onSelectValue(event: Event): string {
    return (event.target as HTMLSelectElement | HTMLInputElement).value;
  }

  onCustomBlueInput(raw: string): void {
    this.customBlueSix = Number(raw);
    this.applyDicePreset();
    this.refresh();
  }

  onCustomRedInput(raw: string): void {
    this.customRedSix = Number(raw);
    this.applyDicePreset();
    this.refresh();
  }

  onPlayerNameInput(index: number, value: string): void {
    this.playerNames[index] = value;
  }

  onPlayerColorChange(index: number, value: string): void {
    const nextColor = value as PlayerColor;
    const previousColor = this.selectedColors[index];
    this.selectedColors[index] = nextColor;
    if (this.playerNames[index] === defaultPlayerNameForColor(previousColor)) {
      this.playerNames[index] = defaultPlayerNameForColor(nextColor);
    }
    this.refresh();
  }

  onPlayerTypeChange(index: number, value: string): void {
    this.types[index] = value as PlayerType;
    if (this.types[index] === 'computer') {
      this.profileIds[index] = null;
    } else {
      this.seatDifficulties[index] = undefined;
    }
    this.refresh();
  }

  private enterHydratedSession(snapshot: PersistedGameV2, durable: boolean): void {
    this.audio.withAudioSuppressed(() => {
      this.syncComponentFieldsFromConfiguration(snapshot.configuration);
      this.winnerOverlayDismissed = false;
      this.announcedRankPlayerIds = new Set(snapshot.engine.ranking);
      this.validTokens =
        snapshot.engine.phase === 'SELECTING_TOKEN' && snapshot.engine.dice !== null
          ? this.engine.legalMoves(snapshot.engine.dice)
          : [];
      this.screen = 'game';

      this.diceDisplayByPlayer.clear();
      for (const [id, value] of snapshot.presentation.diceDisplayByPlayer) {
        this.diceDisplayByPlayer.set(id, value);
      }
      this.diceAnimation.setInitialFaces(snapshot.presentation.diceDisplayByPlayer);

      const pendingRoll = snapshot.engine.pendingRoll;
      if (pendingRoll && (durable || !this.platform.isAndroidNative())) {
        this.displayDice = pendingRoll.dice;
        this.diceDisplayByPlayer.set(pendingRoll.playerId, pendingRoll.dice);
        this.diceAnimation.settleFaceImmediately(pendingRoll.playerId, pendingRoll.dice);
        this.resolveRoll(pendingRoll.dice);
        return;
      }

      if (this.engine.phase === 'SELECTING_TOKEN') {
        this.displayDice = this.engine.dice ?? 1;
        this.coordinator.restoreWaitingForTokenSelection();
        this.announcement = `Rolled ${this.engine.dice}. Choose a highlighted token`;
      } else if (this.engine.phase === 'GAME_OVER') {
        this.coordinator.cancelAll();
        const allForfeited = this.engine.players.every(p => p.status === 'forfeited');
        this.announcement = allForfeited
          ? 'Match ended by forfeit.'
          : `${this.playerNameFor(this.engine.ranking[0])} wins the match!`;
      } else {
        this.coordinator.cancelAll();
        this.announcement = `${this.engine.currentPlayer.name}'s turn`;
      }

      this.turnSequence++;
      this.turnManager.syncActivePlayer(this.engine.currentPlayer.id, this.engine.currentPlayer.color);
      if (this.moveSingleHumanToken()) return;
      this.refresh();
      this.scheduleComputerTurn();
    });
  }

  private syncComponentFieldsFromConfiguration(cfg: MatchConfiguration): void {
    this.playerCount = cfg.players.length;
    this.gameMode = cfg.gameMode;
    this.profileIds = cfg.players.map((_, idx) => cfg.profileIds?.[idx] ?? null);
    this.advantagePreset = cfg.advantagePreset;
    this.difficulty = cfg.difficulty;
    this.seatDifficulties = cfg.players.map(player => player.difficulty);
    this.maxConsecutiveSixes = cfg.maxConsecutiveSixes;
    if (cfg.customProbabilities) {
      this.customBlueSix = cfg.customProbabilities.blueGreenSixPercent;
      this.customRedSix = cfg.customProbabilities.redYellowSixPercent;
    }

    this.selectedColors = cfg.players.map(p => p.color);
    this.playerNames = cfg.players.map(p => p.name);
    this.types = cfg.players.map(p => p.type);
    if (cfg.players.every(p => p.type === 'human')) {
      this.setupEntryMode = 'friends';
    } else if (
      cfg.players[0]?.type === 'human' &&
      cfg.players.slice(1).every(p => p.type === 'computer')
    ) {
      this.setupEntryMode = 'computer';
    } else {
      this.setupEntryMode = 'offline';
    }
  }

  private registerLifecycleListeners(): void {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this.visibilityListener = () => {
        if (document.visibilityState === 'hidden') {
          this.handleBackgroundCheckpoint();
        } else if (document.visibilityState === 'visible') {
          this.handleForegroundResume();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this.pageHideListener = () => {
        this.handleBackgroundCheckpoint();
      };
      this.pageShowListener = () => {
        this.handleForegroundResume();
      };
      window.addEventListener('pagehide', this.pageHideListener);
      window.addEventListener('pageshow', this.pageShowListener);
    }
  }

  private unregisterLifecycleListeners(): void {
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    if (typeof window !== 'undefined') {
      if (this.pageHideListener) {
        window.removeEventListener('pagehide', this.pageHideListener);
        this.pageHideListener = null;
      }
      if (this.pageShowListener) {
        window.removeEventListener('pageshow', this.pageShowListener);
        this.pageShowListener = null;
      }
    }
  }

  private handleBackgroundCheckpoint(): void {
    if (this.screen !== 'game') return;
    this.turnManager.cancelBotSchedule();
    this.botPlayer.aiDecisionService.cancelActiveSearch('TAB_HIDDEN');
    this.coordinator.handleVisibilityHidden();
    if (!this.rolling && !this.animatingMove && this.sessionStore.multiTabConflict() === null) {
      this.save();
    }
  }

  private handleForegroundResume(): void {
    this.coordinator.handleVisibilityVisible();
    this.sessionFacade.handleExternalStorageCheck();
    if (
      this.screen === 'game' &&
      !this.rolling &&
      !this.animatingMove &&
      this.engine.phase !== 'GAME_OVER' &&
      this.sessionStore.multiTabConflict() === null
    ) {
      this.diceAnimation.setInitialFaces([...this.diceDisplayByPlayer.entries()]);
      if (this.engine.currentPlayer) {
        this.turnManager.syncActivePlayer(
          this.engine.currentPlayer.id,
          this.engine.currentPlayer.color
        );
      }
      this.scheduleComputerTurn();
    }
    this.refresh();
  }

  private cancelAllAnimations(): void {
    this.turnSequence++;
    this.pendingForfeitQueue = [];
    this.pendingForfeitPlayerId = null;
    this.dismissRankBanner();
    this.turnManager.cancelBotSchedule();
    this.botPlayer.aiDecisionService.cancelActiveSearch('ANIMATIONS_CANCELLED');
    this.coordinator.cancelAll();
    this.rolling = false;
    this.animatingMove = false;
    this.movingToken = null;
    this.diceService.releaseLock();
  }

  private triggerPlayerRankCelebration(player: Player, isMatchGameOver: boolean): void {
    const descriptor = resolvePlayerRankDescriptor(
      player,
      this.engine.ranking,
      isMatchGameOver,
      this.engine.players.length
    );
    if (!descriptor) return;

    if (!isMatchGameOver) {
      this.safePlaySound(descriptor.rank === 1 ? 'victory' : 'home');
      const snap = this.animationSpeedService.captureSnapshot(this.isReducedMotion());
      const durationMs = Math.max(
        180,
        snap.celebration.playerRankMs * Math.max(0.05, this.tokenAnimation.timeScale)
      );
      this.rankBannerHandle?.cancel();
      const id = ++this.rankBannerId;
      this.activeRankBanner.set({
        id,
        playerId: player.id,
        playerName: player.name,
        color: player.color,
        descriptor
      });
      this.rankBannerHandle = this.scheduler.scheduleDelayed(
        durationMs,
        () => {
          this.rankBannerHandle = null;
          if (this.activeRankBanner()?.id === id) {
            this.activeRankBanner.set(null);
            this.refresh();
          }
        },
        `rank-banner-${id}`
      );
    }
  }

  private safePlaySound(sound: Parameters<GameAudioService['play']>[0]): void {
    try {
      this.audio.play(sound);
    } catch (error) {
      console.warn('Audio playback error ignored to preserve turn integrity.', error);
    }
  }

  private isReducedMotion(): boolean {
    return this.animationQuality.refreshOsReducedMotion() || this.animationQuality.isReducedMotion();
  }

  private toDisplayCoord([engineRow, engineCol]: [number, number]): [number, number] {
    if (this.engine.boardId !== 'classic-square') {
      return pointToOverlayCoord(radialCell(this.engine.boardDefinition, engineRow, engineCol)!.point);
    }
    return projectToDisplayCoord(this.engine.players[0]?.color ?? 'red', engineRow, engineCol);
  }

  private getYardSlotDisplayCoord(color: PlayerColor, slotIndex: number): [number, number] {
    if (this.engine.boardId !== 'classic-square') {
      return pointToOverlayCoord(this.engine.boardDefinition.seats.find(seat => seat.color === color)!.yardSlots[slotIndex]);
    }
    return getPlayerYardSlotDisplayCoord(this.engine.players[0]?.color ?? 'red', color, slotIndex);
  }

  private refresh(): void {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark-theme', this.darkTheme);
    }
    void this.systemUi.syncSystemBars(this.isActiveSurfaceDark());
    this.revision.update(value => value + 1);
  }

  private isActiveSurfaceDark(): boolean {
    return this.screen === 'game' ? true : this.darkTheme;
  }

  private async finishInitialNativePresentation(): Promise<void> {
    await this.systemUi.syncSystemBars(this.isActiveSurfaceDark());
    await this.systemUi.hideSplashScreenOnce();
  }

  private registerNativePlatformBridges(): void {
    this.androidLifecycle.registerSessionCallbacks({
      onBackground: async () => {
        this.handleBackgroundCheckpoint();
        await this.persistence.flushPendingWrites();
      },
      onForeground: () => {
        this.handleForegroundResume();
      }
    });

    this.backNavigation.registerTarget({
      hasOpenInfoOrSettingsModal: () => this.showRules || this.showSettings,
      closeInfoOrSettingsModal: () => this.closeModal(),
      hasOpenConfirmationDialog: () =>
        this.showReplaceSaveConfirm ||
        this.pendingConfirmAction !== null ||
        this.pendingForfeitPlayerId !== null,
      cancelConfirmationDialog: () => {
        if (this.showReplaceSaveConfirm) {
          this.cancelReplaceSaveConfirm();
        } else if (this.pendingForfeitPlayerId !== null) {
          this.cancelPlayerForfeit();
        } else {
          this.cancelPendingSessionAction();
        }
      },
      getCurrentScreen: () => this.screen === 'career' ? 'setup' : this.screen,
      isMatchCompleted: () => (this.engine.phase as string) === 'GAME_OVER',
      isAnimationInFlight: () => this.rolling || this.animatingMove,
      openSaveAndExitConfirmation: () => this.requestSaveAndExitMatch(),
      returnToHome: () => this.backHome()
    });
  }
}
