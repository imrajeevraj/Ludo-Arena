import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  COMMON_PATH,
  GameEngine,
  SAFE_SQUARES,
  START_OFFSETS,
  isValidDiceValue,
  isValidTokenPosition
} from '../../src/app/core/engine/game-engine';
import { MAX_DICE_HISTORY, MAX_TURN_HISTORY } from '../../src/app/core/engine/ring-buffer';
import { Difficulty, GameMode, Player, PlayerColor, ValidDiceValue } from '../../src/app/core/models/game.models';
import { PersistedGameV1, PersistedGameV2, SAVE_STORAGE_KEY } from '../../src/app/core/models/persistence.models';
import { MatchConfiguration, StableEnginePhase } from '../../src/app/core/models/session.models';
import { BrowserStorageAdapter } from '../../src/app/core/persistence/browser-storage.adapter';
import { migratePersistedGame } from '../../src/app/core/persistence/game-save-migrator';
import { validatePersistedGameV2 } from '../../src/app/core/persistence/game-save-validator';
import { MemoryStorageAdapter } from '../../src/app/core/persistence/memory-storage.adapter';
import { ResilientStorageAdapter } from '../../src/app/core/persistence/resilient-storage.adapter';
import { BotPlayerService } from '../../src/app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../src/app/core/services/dice.service';
import { GamePersistenceService } from '../../src/app/core/services/game-persistence.service';

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2 - res;
}

function chiSquarePValueDf5(chiSq: number): number {
  if (chiSq <= 0) return 1;
  const half = chiSq / 2;
  const term1 = erfc(Math.sqrt(half));
  const term2 = Math.sqrt((2 * chiSq) / Math.PI) * Math.exp(-half) * (1 + chiSq / 3);
  return Math.max(0, Math.min(1, term1 + term2));
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function createMapBackedStorage(): { storage: Storage; map: Map<string, string>; failMode: { read: boolean; write: boolean; remove: boolean } } {
  const map = new Map<string, string>();
  const failMode = { read: false, write: false, remove: false };
  const storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => {
      if (failMode.read) throw Object.assign(new Error('SecurityError'), { name: 'SecurityError', code: 18 });
      return map.has(k) ? map.get(k)! : null;
    },
    setItem: (k: string, v: string) => {
      if (failMode.write) throw Object.assign(new Error('QuotaExceededError'), { name: 'QuotaExceededError', code: 22 });
      map.set(k, v);
    },
    removeItem: (k: string) => {
      if (failMode.remove) throw new Error('RemoveFailed');
      map.delete(k);
    }
  } as Storage;
  return { storage, map, failMode };
}

const ALL_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

// ============================================================================
// 1. DICE PROBABILITY AUDIT (1,800,000 STREAMING ROLLS + BOUNDED RING CHECK)
// ============================================================================
function runDiceProbabilityAudit() {
  const SEED = 20261126;
  const ROLLS_PER_COLOR = 100_000;
  const rng = createMulberry32(SEED);
  const dice = new DiceProbabilityService();
  dice.setRandomSource(rng);

  const modes: {
    id: string;
    configure: () => void;
    expectedFor: (color: PlayerColor) => Record<number, number>;
  }[] = [
    {
      id: 'classic',
      configure: () => dice.setPreset('fair'),
      expectedFor: () => ({ 1: 1 / 6, 2: 1 / 6, 3: 1 / 6, 4: 1 / 6, 5: 1 / 6, 6: 1 / 6 })
    },
    {
      id: 'mild',
      configure: () => dice.setPreset('mild'),
      expectedFor: c =>
        c === 'blue' || c === 'green'
          ? { 1: 0.15, 2: 0.15, 3: 0.15, 4: 0.15, 5: 0.15, 6: 0.25 }
          : { 1: 0.18, 2: 0.18, 3: 0.18, 4: 0.18, 5: 0.18, 6: 0.10 }
    },
    {
      id: 'strong',
      configure: () => dice.setPreset('strong'),
      expectedFor: c =>
        c === 'blue' || c === 'green'
          ? { 1: 0.13, 2: 0.13, 3: 0.13, 4: 0.13, 5: 0.13, 6: 0.35 }
          : { 1: 0.184, 2: 0.184, 3: 0.184, 4: 0.184, 5: 0.184, 6: 0.08 }
    },
    {
      id: 'custom_40_05',
      configure: () => dice.setCustomSixPercentages(40, 5),
      expectedFor: c =>
        c === 'blue' || c === 'green'
          ? { 1: 0.12, 2: 0.12, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.40 }
          : { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 }
    }
  ];

  const results: unknown[] = [];
  let totalRolls = 0;
  let maxHistoryLengthObserved = 0;
  const bonferroniAlpha = 0.01 / 16;

  for (const mode of modes) {
    mode.configure();
    dice.resetHistory();
    for (const color of ALL_COLORS) {
      const expected = mode.expectedFor(color);
      const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
      let sum = 0;
      let sumSq = 0;
      for (let i = 0; i < ROLLS_PER_COLOR; i++) {
        const v = dice.roll(color);
        counts[v]++;
        sum += v;
        sumSq += v * v;
      }
      if (dice.history.length > maxHistoryLengthObserved) {
        maxHistoryLengthObserved = dice.history.length;
      }
      totalRolls += ROLLS_PER_COLOR;

      const observedProb: Record<number, number> = {};
      const absDeviation: Record<number, number> = {};
      let maxAbsDev = 0;
      let chiSq = 0;
      let theoreticalMean = 0;
      let theoreticalSecondMoment = 0;

      for (let face = 1; face <= 6; face++) {
        const p = expected[face];
        const obsP = counts[face] / ROLLS_PER_COLOR;
        const dev = Math.abs(obsP - p);
        observedProb[face] = Number(obsP.toFixed(6));
        absDeviation[face] = Number(dev.toFixed(6));
        if (dev > maxAbsDev) maxAbsDev = dev;
        const expCount = ROLLS_PER_COLOR * p;
        chiSq += ((counts[face] - expCount) * (counts[face] - expCount)) / expCount;
        theoreticalMean += face * p;
        theoreticalSecondMoment += face * face * p;
      }

      const observedMean = sum / ROLLS_PER_COLOR;
      const observedVariance = sumSq / ROLLS_PER_COLOR - observedMean * observedMean;
      const observedSd = Math.sqrt(Math.max(0, observedVariance));
      const theoreticalSd = Math.sqrt(
        Math.max(0, theoreticalSecondMoment - theoreticalMean * theoreticalMean)
      );
      const pValue = chiSquarePValueDf5(chiSq);

      results.push({
        mode: mode.id,
        color,
        sampleSize: ROLLS_PER_COLOR,
        expectedProbabilities: Object.fromEntries(
          Object.entries(expected).map(([k, v]) => [k, Number(v.toFixed(6))])
        ),
        observedCounts: counts,
        observedProbabilities: observedProb,
        absoluteDeviations: absDeviation,
        maxAbsoluteDeviation: Number(maxAbsDev.toFixed(6)),
        theoreticalMean: Number(theoreticalMean.toFixed(5)),
        observedMean: Number(observedMean.toFixed(5)),
        theoreticalStdDev: Number(theoreticalSd.toFixed(5)),
        observedStdDev: Number(observedSd.toFixed(5)),
        chiSquareDf5: Number(chiSq.toFixed(4)),
        pValue: Number(pValue.toFixed(6)),
        passesNominalAlpha0_05: pValue >= 0.05,
        passesBonferroniAlpha0_000625: pValue >= bonferroniAlpha
      });
    }
  }

  // Strategic bonus & Classic fairness isolation verification (200,000 additional rolls)
  const strategicAudit: Record<string, unknown> = {};
  dice.setPreset('fair');
  dice.resetHistory();
  const fairStrategicCounts: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
  for (const color of ALL_COLORS) {
    for (let i = 0; i < 25_000; i++) {
      if (dice.roll(color, [6]) === 6) fairStrategicCounts[color]++;
    }
  }
  strategicAudit['fairPresetWithStrategicBonus6'] = Object.fromEntries(
    ALL_COLORS.map(c => [c, Number((fairStrategicCounts[c] / 25_000).toFixed(5))])
  );

  dice.setPreset('strong');
  dice.config = { ...dice.config, advantage: false, smartBoost: 0.12 };
  dice.resetHistory();
  const isolatedCounts: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
  for (const color of ALL_COLORS) {
    for (let i = 0; i < 25_000; i++) {
      if (dice.roll(color, [6]) === 6) isolatedCounts[color]++;
    }
  }
  strategicAudit['advantageFalseWithNonZeroSmartBoost0_12'] = Object.fromEntries(
    ALL_COLORS.map(c => [c, Number((isolatedCounts[c] / 25_000).toFixed(5))])
  );

  return {
    seed: SEED,
    prng: 'Mulberry32',
    primarySampleSizePerCell: ROLLS_PER_COLOR,
    totalPrimaryRolls: totalRolls,
    totalRollsIncludingStrategicAudit: totalRolls + 200_000,
    maxDiceHistoryLengthObserved: maxHistoryLengthObserved,
    configuredMaxDiceHistory: MAX_DICE_HISTORY,
    familyWiseAlpha: 0.01,
    bonferroniAlphaPerTest: bonferroniAlpha,
    distributions: results,
    strategicBonusAudit: strategicAudit
  };
}

// ============================================================================
// 2. FULL-MATCH SIMULATION HARNESS (70,000 MATCHES, SEEDS 1001..1007)
// ============================================================================
interface MatchSimConfig {
  id: string;
  description: string;
  matches: number;
  playerCount: 2 | 3 | 4;
  mode: 'classic' | 'mild' | 'strong' | 'custom';
  difficultiesBySeat: Difficulty[];
  maxTurns: number;
  seed: number;
}

function runMatchSimulations() {
  const configs: MatchSimConfig[] = [
    {
      id: '4p_classic_medium',
      description: '4-player Classic (fair) mode, all Medium bots, rotating color seat order',
      matches: 10_000,
      playerCount: 4,
      mode: 'classic',
      difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'],
      maxTurns: 3000,
      seed: 1001
    },
    {
      id: '4p_mild_medium',
      description: '4-player Mild Advantage (BG 25% / RY 10% six), all Medium bots, rotating seat order',
      matches: 10_000,
      playerCount: 4,
      mode: 'mild',
      difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'],
      maxTurns: 3000,
      seed: 1002
    },
    {
      id: '4p_strong_medium',
      description: '4-player Strong Advantage (BG 35% / RY 8% six), all Medium bots, rotating seat order',
      matches: 10_000,
      playerCount: 4,
      mode: 'strong',
      difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'],
      maxTurns: 3000,
      seed: 1003
    },
    {
      id: '4p_custom_40_05_medium',
      description: '4-player Custom Advantage (BG 40% / RY 5% six), all Medium bots, rotating seat order',
      matches: 10_000,
      playerCount: 4,
      mode: 'custom',
      difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'],
      maxTurns: 3000,
      seed: 1004
    },
    {
      id: '2p_classic_medium',
      description: '2-player Classic (fair) mode, Medium bots, rotating color pairs and starting seat',
      matches: 10_000,
      playerCount: 2,
      mode: 'classic',
      difficultiesBySeat: ['medium', 'medium'],
      maxTurns: 3000,
      seed: 1005
    },
    {
      id: '3p_classic_medium',
      description: '3-player Classic (fair) mode, Medium bots, rotating 3-color subsets and starting seat',
      matches: 10_000,
      playerCount: 3,
      mode: 'classic',
      difficultiesBySeat: ['medium', 'medium', 'medium'],
      maxTurns: 3000,
      seed: 1006
    },
    {
      id: '4p_classic_ai_difficulty_matrix',
      description: '4-player Classic mode AI skill evaluation: Easy vs Medium vs Hard vs Easy (rotating seats)',
      matches: 10_000,
      playerCount: 4,
      mode: 'classic',
      difficultiesBySeat: ['easy', 'medium', 'hard', 'easy'],
      maxTurns: 3000,
      seed: 1007
    }
  ];

  const bot = new BotPlayerService();
  const summaries: unknown[] = [];

  let grandTotalAttempted = 0;
  let grandTotalCompleted = 0;
  let grandTotalStalled = 0;
  let grandTotalIllegalMoves = 0;
  let grandTotalPhantomTurns = 0;
  let grandTotalFalseSafeSquareChoices = 0;
  let grandTotalDuplicateRankings = 0;
  let grandTotalInvalidTokenPositions = 0;
  let grandTotalInvalidAcceptedDice = 0;
  let grandTotalInvariantViolations = 0;
  let maxTurnHistoryObserved = 0;

  const twoPlayerPairs: [PlayerColor, PlayerColor][] = [
    ['red', 'yellow'],
    ['yellow', 'red'],
    ['green', 'blue'],
    ['blue', 'green'],
    ['red', 'green'],
    ['green', 'red'],
    ['yellow', 'blue'],
    ['blue', 'yellow']
  ];

  for (const cfg of configs) {
    const t0 = performance.now();
    const rng = createMulberry32(cfg.seed);
    const diceService = new DiceProbabilityService();
    diceService.setRandomSource(rng);

    if (cfg.mode === 'classic') diceService.setPreset('fair');
    else if (cfg.mode === 'mild') diceService.setPreset('mild');
    else if (cfg.mode === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(40, 5);

    const winsByColor: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
    const appearancesByColor: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
    const winsBySeat: number[] = Array(cfg.playerCount).fill(0);
    const winsByDifficulty: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
    const appearancesByDifficulty: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };

    let completedMatches = 0;
    let stalledMatches = 0;
    let totalRollsAll = 0;
    let totalCapturesAll = 0;
    let totalSixesAll = 0;
    let totalWinnerFinishTurns = 0;
    let invalidMoveCount = 0;
    let invariantViolations = 0;
    let duplicateRankings = 0;
    let invalidTokenPositions = 0;
    let invalidAcceptedDice = 0;
    let rec005FinishedPlayerBonusTurns = 0;
    let rec008FalseSafeSquareBonusChoices = 0;
    const rollsPerMatchList: number[] = [];

    const verifyEngineInvariants = (engine: GameEngine): void => {
      if (new Set(engine.ranking).size !== engine.ranking.length) {
        duplicateRankings++;
        invariantViolations++;
      }
      if (engine.dice !== null && !isValidDiceValue(engine.dice)) {
        invalidAcceptedDice++;
        invariantViolations++;
      }
      if (engine.history.length > MAX_TURN_HISTORY) {
        invariantViolations++;
      }
      if (engine.history.length > maxTurnHistoryObserved) {
        maxTurnHistoryObserved = engine.history.length;
      }
      for (const p of engine.players) {
        const actualFinished = p.tokens.filter(t => t === 57).length;
        if (p.tokens.length !== 4 || p.tokens.some(t => !isValidTokenPosition(t))) {
          invalidTokenPositions++;
          invariantViolations++;
        }
        if (actualFinished !== p.finished) {
          invariantViolations++;
        }
        if (p.finished === 4 && !engine.ranking.includes(p.id)) {
          invariantViolations++;
        }
      }
      if ((engine.phase as string) !== 'GAME_OVER') {
        const curr = engine.currentPlayer;
        if (!curr || curr.finished >= 4 || engine.ranking.includes(curr.id)) {
          invariantViolations++;
        }
      } else if (engine.ranking.length !== engine.players.length) {
        invariantViolations++;
      }
    };

    for (let m = 0; m < cfg.matches; m++) {
      diceService.resetHistory();

      let matchColors: PlayerColor[];
      if (cfg.playerCount === 2) {
        matchColors = [...twoPlayerPairs[m % twoPlayerPairs.length]];
      } else if (cfg.playerCount === 3) {
        const startIdx = m % 4;
        matchColors = [
          ALL_COLORS[startIdx],
          ALL_COLORS[(startIdx + 1) % 4],
          ALL_COLORS[(startIdx + 2) % 4]
        ];
      } else {
        const startIdx = m % 4;
        matchColors = [
          ALL_COLORS[startIdx],
          ALL_COLORS[(startIdx + 1) % 4],
          ALL_COLORS[(startIdx + 2) % 4],
          ALL_COLORS[(startIdx + 3) % 4]
        ];
      }

      const seatDiffs: Difficulty[] = cfg.difficultiesBySeat.map(
        (_, seatIdx) => cfg.difficultiesBySeat[(seatIdx + m) % cfg.difficultiesBySeat.length]
      );

      const players: Player[] = matchColors.map((color, seatIdx) => {
        appearancesByColor[color]++;
        appearancesByDifficulty[seatDiffs[seatIdx]]++;
        return {
          id: seatIdx + 1,
          name: `${color}-${seatIdx + 1}`,
          color,
          type: 'computer',
          tokens: [-1, -1, -1, -1],
          finished: 0,
          captured: 0
        };
      });

      const engine = new GameEngine(3, true);
      engine.start(players);
      verifyEngineInvariants(engine);

      let rollsInMatch = 0;
      let capturesInMatch = 0;
      let winnerFinishTurn: number | null = null;

      while ((engine.phase as string) !== 'GAME_OVER' && rollsInMatch < cfg.maxTurns) {
        const activeSeat = engine.currentPlayerIndex;
        const activePlayer = engine.currentPlayer;

        if (activePlayer.finished >= 4 || engine.ranking.includes(activePlayer.id)) {
          rec005FinishedPlayerBonusTurns++;
        }

        const rolled = diceService.roll(activePlayer.color);
        if (!isValidDiceValue(rolled)) {
          invalidAcceptedDice++;
        }
        rollsInMatch++;
        if (rolled === 6) totalSixesAll++;

        const evalState = engine.evaluateRoll(rolled);
        if (evalState === 'SELECTING_TOKEN') {
          const legal = engine.legalMoves(rolled);
          const diff = seatDiffs[activeSeat];

          if (diff === 'hard' && legal.length > 1) {
            const chosen = bot.chooseMove(engine, 'hard');
            const chosenPos = activePlayer.tokens[chosen];
            const chosenNext = chosenPos < 0 ? 0 : chosenPos + rolled;
            if (chosenNext < 52) {
              const coord = engine.getCoordinate(activePlayer.color, chosenNext);
              if (coord && SAFE_SQUARES.has(`${coord[0]},${coord[1]}`)) {
                const hasOpponentOnSafe = engine.players.some(
                  opp =>
                    opp.id !== activePlayer.id &&
                    opp.tokens.some(op => {
                      if (op < 0 || op >= 52) return false;
                      const oc = engine.getCoordinate(opp.color, op);
                      return !!oc && oc[0] === coord[0] && oc[1] === coord[1];
                    })
                );
                if (hasOpponentOnSafe) {
                  const mediumChoice = bot.chooseMove(engine, 'medium');
                  if (mediumChoice !== chosen) rec008FalseSafeSquareBonusChoices++;
                }
              }
            }
            if (!legal.includes(chosen)) invalidMoveCount++;
            const outcome = engine.move(chosen, rolled);
            capturesInMatch += outcome.captures;
            engine.resolveTurn(rolled, outcome.captures, outcome.finished);
          } else {
            const chosen =
              diff === 'easy'
                ? legal[Math.floor(rng() * legal.length)]
                : bot.chooseMove(engine, diff);
            if (!legal.includes(chosen)) invalidMoveCount++;
            const outcome = engine.move(chosen, rolled);
            capturesInMatch += outcome.captures;
            engine.resolveTurn(rolled, outcome.captures, outcome.finished);
          }
        }

        if (winnerFinishTurn === null && engine.ranking.length >= 1) {
          winnerFinishTurn = rollsInMatch;
        }
        verifyEngineInvariants(engine);
      }

      totalRollsAll += rollsInMatch;
      totalCapturesAll += capturesInMatch;
      rollsPerMatchList.push(rollsInMatch);

      if ((engine.phase as string) === 'GAME_OVER' && engine.ranking.length === cfg.playerCount) {
        completedMatches++;
        const winnerId = engine.ranking[0];
        const winnerSeat = winnerId - 1;
        const winnerColor = players[winnerSeat].color;
        winsByColor[winnerColor]++;
        winsBySeat[winnerSeat]++;
        winsByDifficulty[seatDiffs[winnerSeat]]++;
        totalWinnerFinishTurns += winnerFinishTurn ?? rollsInMatch;
      } else {
        stalledMatches++;
      }
    }

    rollsPerMatchList.sort((a, b) => a - b);
    const elapsedMs = performance.now() - t0;

    grandTotalAttempted += cfg.matches;
    grandTotalCompleted += completedMatches;
    grandTotalStalled += stalledMatches;
    grandTotalIllegalMoves += invalidMoveCount;
    grandTotalPhantomTurns += rec005FinishedPlayerBonusTurns;
    grandTotalFalseSafeSquareChoices += rec008FalseSafeSquareBonusChoices;
    grandTotalDuplicateRankings += duplicateRankings;
    grandTotalInvalidTokenPositions += invalidTokenPositions;
    grandTotalInvalidAcceptedDice += invalidAcceptedDice;
    grandTotalInvariantViolations += invariantViolations;

    summaries.push({
      id: cfg.id,
      description: cfg.description,
      seed: cfg.seed,
      playerCount: cfg.playerCount,
      mode: cfg.mode,
      attemptedMatches: cfg.matches,
      completedMatches,
      stalledMatches,
      terminationRatePct: Number(((completedMatches / cfg.matches) * 100).toFixed(3)),
      winRatesByColorPct: Object.fromEntries(
        ALL_COLORS.map(c => [
          c,
          appearancesByColor[c] > 0
            ? Number(((winsByColor[c] / appearancesByColor[c]) * 100).toFixed(2))
            : null
        ])
      ),
      winRatesBySeatPct: winsBySeat.map(w => Number(((w / cfg.matches) * 100).toFixed(2))),
      winRatesByDifficultySharePct: Object.fromEntries(
        (['easy', 'medium', 'hard'] as Difficulty[]).map(d => [
          d,
          appearancesByDifficulty[d] > 0
            ? Number(((winsByDifficulty[d] / appearancesByDifficulty[d]) * 100).toFixed(2))
            : null
        ])
      ),
      averageRollsPerMatch: Number((totalRollsAll / cfg.matches).toFixed(2)),
      medianRollsPerMatch: percentile(rollsPerMatchList, 50),
      p95RollsPerMatch: percentile(rollsPerMatchList, 95),
      maxRollsObserved: rollsPerMatchList[rollsPerMatchList.length - 1],
      averageCapturesPerMatch: Number((totalCapturesAll / cfg.matches).toFixed(2)),
      observedSixFrequencyPct: Number(((totalSixesAll / totalRollsAll) * 100).toFixed(3)),
      averageWinnerFinishTurns:
        completedMatches > 0 ? Number((totalWinnerFinishTurns / completedMatches).toFixed(2)) : null,
      invalidMoveCount,
      duplicateRankings,
      invalidTokenPositions,
      invalidAcceptedDice,
      invariantViolations,
      rec005FinishedPlayerPhantomTurns: rec005FinishedPlayerBonusTurns,
      rec008FalseSafeSquareCapturesChosen: rec008FalseSafeSquareBonusChoices,
      executionDurationMs: Number(elapsedMs.toFixed(1))
    });
  }

  return {
    totalAttemptedMatches: grandTotalAttempted,
    totalCompletedMatches: grandTotalCompleted,
    totalStalledMatches: grandTotalStalled,
    totalIllegalMoves: grandTotalIllegalMoves,
    totalPhantomTurns: grandTotalPhantomTurns,
    totalFalseSafeSquareAiChoices: grandTotalFalseSafeSquareChoices,
    totalDuplicateRankings: grandTotalDuplicateRankings,
    totalInvalidTokenPositions: grandTotalInvalidTokenPositions,
    totalInvalidAcceptedDice: grandTotalInvalidAcceptedDice,
    totalInvariantViolations: grandTotalInvariantViolations,
    maxTurnHistoryObserved,
    configuredMaxTurnHistory: MAX_TURN_HISTORY,
    configurations: summaries
  };
}

// ============================================================================
// 3. PERSISTENCE-AWARE CHECKPOINT SIMULATION (10,000 MATCHES / 100,000+ ROUND TRIPS)
// ============================================================================
function arraysEqual<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function runPersistenceCheckpointSimulations() {
  const t0 = performance.now();
  const SEED = 20260202;
  const TARGET_MATCHES = 10_000;
  const rng = createMulberry32(SEED);
  const diceService = new DiceProbabilityService();
  diceService.setRandomSource(rng);
  const bot = new BotPlayerService();

  const modes: { gameMode: GameMode; preset: 'mild' | 'strong' | 'custom' }[] = [
    { gameMode: 'classic', preset: 'strong' },
    { gameMode: 'advantage', preset: 'mild' },
    { gameMode: 'advantage', preset: 'strong' },
    { gameMode: 'advantage', preset: 'custom' }
  ];
  const playerCounts: (2 | 3 | 4)[] = [2, 3, 4];

  let matchesAttempted = 0;
  let matchesCompleted = 0;
  let roundTripsAttempted = 0;
  let roundTripsPassed = 0;
  let roundTripsFailed = 0;
  const byPhase = {
    WAITING_FOR_ROLL: 0,
    SELECTING_TOKEN: 0,
    PENDING_ROLL: 0,
    GAME_OVER: 0
  };
  const byPlayerCount: Record<number, number> = { 2: 0, 3: 0, 4: 0 };
  const byMode: Record<string, number> = {
    classic: 0,
    mild: 0,
    strong: 0,
    custom: 0
  };

  for (let m = 0; m < TARGET_MATCHES; m++) {
    matchesAttempted++;
    const playerCount = playerCounts[m % playerCounts.length];
    const modeSpec = modes[m % modes.length];
    const modeKey = modeSpec.gameMode === 'classic' ? 'classic' : modeSpec.preset;

    if (modeSpec.gameMode === 'classic') diceService.setPreset('fair');
    else if (modeSpec.preset === 'mild') diceService.setPreset('mild');
    else if (modeSpec.preset === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(42, 11);

    diceService.resetHistory();

    const startColorIdx = m % 4;
    const matchPlayers: Player[] = Array.from({ length: playerCount }, (_, idx) => {
      const color = ALL_COLORS[(startColorIdx + idx) % 4];
      return {
        id: idx + 1,
        name: `P${idx + 1}_${color}`,
        color,
        type: idx === 0 ? 'human' : 'computer',
        tokens: [-1, -1, -1, -1],
        finished: 0,
        captured: 0
      };
    });

    const config: MatchConfiguration = {
      players: matchPlayers.map(p => ({ id: p.id, name: p.name, color: p.color, type: p.type })),
      gameMode: modeSpec.gameMode,
      advantagePreset: modeSpec.preset,
      difficulty: 'medium',
      maxConsecutiveSixes: m % 5 === 0 ? 0 : 3,
      extraTurnOnCapture: true,
      ...(modeSpec.preset === 'custom'
        ? { customProbabilities: { blueGreenSixPercent: 42, redYellowSixPercent: 11 } }
        : {})
    };

    let engine = new GameEngine(config.maxConsecutiveSixes, true);
    engine.start(matchPlayers);

    const sessionId = `sim-sess-${m + 1}`;
    let revision = 1;
    const createdAt = 1710000000000 + m * 1000;
    let turnCounter = 0;
    // Target ~11 checkpoints per match -> >110,000 total round trips across 10,000 matches!
    let nextCheckpointAt = 1 + Math.floor(rng() * 14);

    const performRoundTripAndReplaceEngine = (
      phase: StableEnginePhase,
      pendingRoll?: { playerId: number; dice: ValidDiceValue }
    ): void => {
      roundTripsAttempted++;
      byPlayerCount[playerCount]++;
      byMode[modeKey]++;
      if (pendingRoll) byPhase.PENDING_ROLL++;
      else byPhase[phase]++;

      const expectedHistory = engine.history;
      const expectedLegalMoves =
        phase === 'SELECTING_TOKEN' && engine.dice !== null
          ? engine.legalMoves(engine.dice)
          : [];

      const snapshot: PersistedGameV2 = {
        version: 2,
        sessionId,
        revision: revision++,
        metadata: {
          createdAt,
          updatedAt: createdAt + turnCounter * 500,
          ...(phase === 'GAME_OVER' ? { completedAt: createdAt + turnCounter * 500 } : {})
        },
        configuration: config,
        engine: {
          players: engine.players.map(p => ({ ...p, tokens: [...p.tokens] })),
          currentPlayerIndex: engine.currentPlayerIndex,
          phase,
          dice: phase === 'SELECTING_TOKEN' ? engine.dice : null,
          consecutiveSixes: engine.consecutiveSixes,
          ranking: [...engine.ranking],
          history: expectedHistory,
          ...(pendingRoll ? { pendingRoll } : {}),
          stats: { ...engine.stats }
        },
        presentation: {
          diceDisplayByPlayer: [[engine.currentPlayer.id, (engine.dice ?? pendingRoll?.dice ?? 1) as number]]
        }
      };

      // Full JSON serialize -> parse -> V2 cross-field validator -> fresh GameEngine hydration!
      const rawJson = JSON.stringify(snapshot);
      const parsed = JSON.parse(rawJson) as unknown;
      const validated = validatePersistedGameV2(parsed);
      if (!validated.valid) {
        roundTripsFailed++;
        return;
      }

      const v2 = validated.state;
      const hydrated = new GameEngine(
        v2.configuration.maxConsecutiveSixes,
        v2.configuration.extraTurnOnCapture
      );
      hydrated.players = v2.engine.players.map(p => ({ ...p, tokens: [...p.tokens] }));
      hydrated.currentPlayerIndex = v2.engine.currentPlayerIndex;
      hydrated.phase = v2.engine.phase;
      hydrated.dice = v2.engine.dice;
      hydrated.consecutiveSixes = v2.engine.consecutiveSixes;
      hydrated.ranking = [...v2.engine.ranking];
      hydrated.history = v2.engine.history;
      hydrated.stats = { ...v2.engine.stats! };

      // Explicit field-by-field equivalence verification (P02.9 §6)
      const tokensMatch = hydrated.players.every((hp, idx) =>
        arraysEqual(hp.tokens, snapshot.engine.players[idx].tokens) &&
        hp.finished === snapshot.engine.players[idx].finished &&
        hp.captured === snapshot.engine.players[idx].captured &&
        hp.id === snapshot.engine.players[idx].id &&
        hp.color === snapshot.engine.players[idx].color &&
        hp.type === snapshot.engine.players[idx].type
      );
      const activePlayerMatch =
        hydrated.currentPlayerIndex === snapshot.engine.currentPlayerIndex &&
        hydrated.currentPlayer.id === snapshot.engine.players[snapshot.engine.currentPlayerIndex].id;
      const diceMatch =
        hydrated.dice === snapshot.engine.dice &&
        (pendingRoll
          ? v2.engine.pendingRoll?.dice === pendingRoll.dice &&
            v2.engine.pendingRoll?.playerId === pendingRoll.playerId
          : v2.engine.pendingRoll === undefined);
      const configMatch =
        JSON.stringify(v2.configuration) === JSON.stringify(snapshot.configuration);
      const rankingMatch = arraysEqual(hydrated.ranking, snapshot.engine.ranking);
      const countersMatch =
        hydrated.consecutiveSixes === snapshot.engine.consecutiveSixes &&
        hydrated.stats.totalRolls === snapshot.engine.stats?.totalRolls &&
        hydrated.stats.totalMoves === snapshot.engine.stats?.totalMoves &&
        hydrated.stats.totalCaptures === snapshot.engine.stats?.totalCaptures &&
        hydrated.stats.totalSixes === snapshot.engine.stats?.totalSixes;
      const hydratedLegal =
        phase === 'SELECTING_TOKEN' && hydrated.dice !== null
          ? hydrated.legalMoves(hydrated.dice)
          : [];
      const legalMatch = arraysEqual(hydratedLegal, expectedLegalMoves);
      const historyMatch =
        hydrated.history.length <= MAX_TURN_HISTORY &&
        hydrated.history.length === expectedHistory.length &&
        hydrated.history.every(
          (h, idx) =>
            h.playerId === expectedHistory[idx].playerId &&
            h.dice === expectedHistory[idx].dice &&
            h.captures === expectedHistory[idx].captures &&
            h.timestamp === expectedHistory[idx].timestamp
        );

      if (
        tokensMatch &&
        activePlayerMatch &&
        diceMatch &&
        configMatch &&
        rankingMatch &&
        countersMatch &&
        legalMatch &&
        historyMatch
      ) {
        roundTripsPassed++;
        // Continue playing the remainder of the match on the freshly hydrated engine!
        engine = hydrated;
      } else {
        roundTripsFailed++;
      }
    };

    while ((engine.phase as string) !== 'GAME_OVER' && turnCounter < 3000) {
      turnCounter++;
      const shouldCheckpointThisTurn = turnCounter >= nextCheckpointAt;

      const activePlayer = engine.currentPlayer;
      const rolled = diceService.roll(activePlayer.color) as ValidDiceValue;

      if (shouldCheckpointThisTurn) {
        const checkpointKind = turnCounter % 3;
        if (checkpointKind === 0) {
          // 1. WAITING_FOR_ROLL before roll evaluation
          performRoundTripAndReplaceEngine('WAITING_FOR_ROLL');
        } else if (checkpointKind === 1) {
          // 2. Authoritative pendingRoll checkpoint mid-animation!
          performRoundTripAndReplaceEngine('WAITING_FOR_ROLL', {
            playerId: activePlayer.id,
            dice: rolled
          });
        }
        nextCheckpointAt = turnCounter + 10 + Math.floor(rng() * 14);
      }

      const evalOut = engine.evaluateRoll(rolled);
      if (evalOut === 'SELECTING_TOKEN') {
        if (shouldCheckpointThisTurn && turnCounter % 3 === 2) {
          // 3. SELECTING_TOKEN checkpoint before token choice!
          performRoundTripAndReplaceEngine('SELECTING_TOKEN');
        }
        const chosen = bot.chooseMove(engine, 'medium');
        const out = engine.move(chosen, rolled);
        engine.resolveTurn(rolled, out.captures, out.finished);
      }
    }

    if ((engine.phase as string) === 'GAME_OVER') {
      // 4. Terminal GAME_OVER checkpoint at match completion!
      performRoundTripAndReplaceEngine('GAME_OVER');
      matchesCompleted++;
    }
  }

  return {
    seed: SEED,
    matchesAttempted,
    matchesCompleted,
    roundTripsAttempted,
    roundTripsPassed,
    roundTripsFailed,
    checkpointsByPhase: byPhase,
    checkpointsByPlayerCount: byPlayerCount,
    checkpointsByMode: byMode,
    executionDurationMs: Number((performance.now() - t0).toFixed(1))
  };
}

// ============================================================================
// 4. MIGRATION VERIFICATION MATRIX & 1,000 REPEATED MIGRATION BENCHMARK (P02.7)
// ============================================================================
function runMigrationVerification() {
  const validFixtures: { name: string; input: PersistedGameV1 }[] = [
    {
      name: 'v1_2p_classic_waiting',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [0, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        gameMode: 'classic',
        difficulty: 'medium'
      }
    },
    {
      name: 'v1_3p_strong_selecting_token',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [14, -1, -1, -1], finished: 0, captured: 1 },
          { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [2, -1, -1, -1], finished: 0, captured: 0 },
          { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 5,
        gameMode: 'advantage',
        advantagePreset: 'strong',
        difficulty: 'hard',
        diceDisplayByPlayer: [[1, 5]]
      }
    },
    {
      name: 'v1_4p_custom_oversized_history_600',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [10, 20, -1, -1], finished: 0, captured: 2 },
          { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [5, -1, -1, -1], finished: 0, captured: 1 },
          { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [33, -1, -1, -1], finished: 0, captured: 0 },
          { id: 4, name: 'Blue', color: 'blue', type: 'human', tokens: [57, -1, -1, -1], finished: 1, captured: 1 }
        ],
        currentPlayerIndex: 3,
        phase: 'WAITING_FOR_ROLL',
        gameMode: 'advantage',
        advantagePreset: 'custom',
        customBlueSix: 45,
        customRedSix: 12,
        maxConsecutiveSixes: 0,
        consecutiveSixes: 12,
        history: Array.from({ length: 600 }, (_, idx) => ({
          playerId: (idx % 4) + 1,
          dice: ((idx % 6) + 1) as ValidDiceValue,
          captures: idx % 25 === 0 ? 1 : 0,
          timestamp: 1705000000000 + idx * 1000
        }))
      }
    },
    {
      name: 'v1_2p_completed_minimal_optionals_missing',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'Champ', color: 'blue', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 4 },
          { id: 2, name: 'Bot', color: 'red', type: 'computer', tokens: [41, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        ranking: [1, 2],
        phase: 'GAME_OVER'
      }
    }
  ];

  const invalidFixtures: { name: string; input: unknown; expectedReason?: string }[] = [
    { name: 'null_payload', input: null, expectedReason: 'SNAPSHOT_NOT_OBJECT' },
    {
      name: 'prototype_pollution_payload',
      input: JSON.parse('{"version":1,"__proto__":{"polluted":1},"players":[],"currentPlayerIndex":0,"phase":"WAITING_FOR_ROLL"}'),
      expectedReason: 'DANGEROUS_OBJECT_KEYS'
    },
    {
      name: 'duplicate_player_ids',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'A', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 1, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL'
      },
      expectedReason: 'DUPLICATE_PLAYER_ID'
    },
    {
      name: 'duplicate_rankings',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'A', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 0 },
          { id: 2, name: 'B', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 3, name: 'C', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 1,
        ranking: [1, 1],
        phase: 'WAITING_FOR_ROLL'
      },
      expectedReason: 'DUPLICATE_RANKING_IDS'
    },
    {
      name: 'invalid_token_position_99',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'A', color: 'red', type: 'human', tokens: [99, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL'
      },
      expectedReason: 'INVALID_PLAYER_TOKENS'
    },
    {
      name: 'non_numeric_custom_probabilities',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'A', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'WAITING_FOR_ROLL',
        gameMode: 'advantage',
        advantagePreset: 'custom',
        customBlueSix: true as unknown as number,
        customRedSix: '20' as unknown as number
      },
      expectedReason: 'INVALID_CUSTOM_BLUE_SIX'
    },
    {
      name: 'selecting_token_deadlock_no_legal_moves',
      input: {
        version: 1,
        players: [
          { id: 1, name: 'A', color: 'red', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
          { id: 2, name: 'B', color: 'blue', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 3
      },
      expectedReason: 'SELECTING_TOKEN_NO_LEGAL_MOVES'
    }
  ];

  const fixtureOutcomes = validFixtures.map(f => {
    const r1 = migratePersistedGame(f.input);
    const r2 = migratePersistedGame(f.input);
    const idempotent = JSON.stringify(r1) === JSON.stringify(r2);
    return {
      name: f.name,
      status: r1.status,
      idempotent,
      sessionId: r1.status === 'SUCCESS' ? r1.snapshot.sessionId : null,
      historyLengthAfter: r1.status === 'SUCCESS' ? r1.snapshot.engine.history.length : null,
      historyTruncatedCount: r1.status === 'SUCCESS' ? r1.historyTruncatedCount : null
    };
  });

  const invalidOutcomes = invalidFixtures.map(f => {
    const res = migratePersistedGame(f.input);
    return {
      name: f.name,
      status: res.status,
      reason: res.status === 'INVALID_DATA' ? res.reason : null,
      matchesExpected:
        res.status === 'INVALID_DATA' && (!f.expectedReason || res.reason === f.expectedReason)
    };
  });

  // Unsupported version preservation check
  const mockStore = createMapBackedStorage();
  const rawFuture = JSON.stringify({ version: 5, payload: 'future-schema-untouched' });
  mockStore.map.set(SAVE_STORAGE_KEY, rawFuture);
  const persistence = new GamePersistenceService(
    new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => mockStore.storage),
      new MemoryStorageAdapter()
    )
  );
  const unsupportedOutcome = persistence.loadValidatedSession();
  const rawPreservedIntact = mockStore.map.get(SAVE_STORAGE_KEY) === rawFuture;

  // Failed durable write recovery check (QuotaExceeded during V1 -> V2 commit)
  const quotaStore = createMapBackedStorage();
  const rawV1 = JSON.stringify(validFixtures[1].input);
  quotaStore.map.set(SAVE_STORAGE_KEY, rawV1);
  quotaStore.failMode.write = true;
  const quotaPersistence = new GamePersistenceService(
    new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => quotaStore.storage),
      new MemoryStorageAdapter()
    )
  );
  const quotaMigrationLoad = quotaPersistence.loadValidatedSession();
  const originalV1PreservedOnQuotaError =
    JSON.parse(quotaStore.map.get(SAVE_STORAGE_KEY)!).version === 1;

  // 1,000 migration benchmark across all 4 valid V1 fixtures (including 600-entry oversized history)
  const migrationLatenciesMs: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const fixture = validFixtures[i % validFixtures.length].input;
    const s = performance.now();
    const out = migratePersistedGame(fixture);
    migrationLatenciesMs.push(performance.now() - s);
    if (out.status !== 'SUCCESS') {
      throw new Error(`Migration failed during benchmark on iteration ${i}`);
    }
  }
  migrationLatenciesMs.sort((a, b) => a - b);

  return {
    schemaVersion: '1.0.0',
    validFixturesTested: validFixtures.length,
    validFixturesPassed: fixtureOutcomes.filter(o => o.status === 'SUCCESS' && o.idempotent).length,
    fixtureOutcomes,
    invalidFixturesTested: invalidFixtures.length,
    invalidFixturesRejectedCleanly: invalidOutcomes.filter(o => o.matchesExpected).length,
    invalidOutcomes,
    unsupportedVersionVerification: {
      detectedStatus: unsupportedOutcome.status,
      rawDataPreservedUntouched: rawPreservedIntact
    },
    failedWriteRecoveryVerification: {
      loadStatus: quotaMigrationLoad.status,
      durableFlagFalse: quotaMigrationLoad.status === 'SUCCESS' && !quotaMigrationLoad.durable,
      originalV1PreservedInDurableStorage: originalV1PreservedOnQuotaError
    },
    benchmark1000Migrations: {
      iterations: 1000,
      p50Ms: Number(percentile(migrationLatenciesMs, 50).toFixed(4)),
      p95Ms: Number(percentile(migrationLatenciesMs, 95).toFixed(4)),
      p99Ms: Number(percentile(migrationLatenciesMs, 99).toFixed(4)),
      maxMs: Number(migrationLatenciesMs[migrationLatenciesMs.length - 1].toFixed(4)),
      targetP95Ms: 50.0,
      meetsTarget: percentile(migrationLatenciesMs, 95) <= 50.0
    }
  };
}

// ============================================================================
// 5. STORAGE GROWTH, STRESS HARNESS & P02.10 §2 LATENCY BENCHMARKS
// ============================================================================
function runPersistenceAndStressBenchmarks(migrationBenchP95: {
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}) {
  const rng = createMulberry32(77777);
  const dice = new DiceProbabilityService();
  dice.setRandomSource(rng);
  dice.setPreset('fair');

  // A. Snapshot growth across 0, 250, 1,000, and 10,000 sequential simulated turns (P02.6 §5 & P02.9 §8)
  const engine = new GameEngine(0, true);
  engine.start([
    { id: 1, name: 'Red Player', color: 'red', type: 'human', tokens: [0, 10, 20, 30], finished: 0, captured: 0 },
    { id: 2, name: 'Green Player', color: 'green', type: 'computer', tokens: [0, 10, 20, 30], finished: 0, captured: 0 },
    { id: 3, name: 'Yellow Player', color: 'yellow', type: 'computer', tokens: [0, 10, 20, 30], finished: 0, captured: 0 },
    { id: 4, name: 'Blue Player', color: 'blue', type: 'computer', tokens: [0, 10, 20, 30], finished: 0, captured: 0 }
  ]);
  for (const p of engine.players) p.tokens = [0, 10, 20, 30];

  const makeSnapshot = (rev: number): PersistedGameV2 => ({
    version: 2,
    sessionId: 'bench-sess-growth',
    revision: rev,
    metadata: { createdAt: 1710000000000, updatedAt: 1710000000000 + rev * 100 },
    configuration: {
      players: engine.players.map(p => ({ id: p.id, name: p.name, color: p.color, type: p.type })),
      gameMode: 'classic',
      advantagePreset: 'strong',
      difficulty: 'medium',
      maxConsecutiveSixes: 0,
      extraTurnOnCapture: true
    },
    engine: {
      players: engine.players.map(p => ({ ...p, tokens: [...p.tokens] })),
      currentPlayerIndex: engine.currentPlayerIndex,
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      consecutiveSixes: engine.consecutiveSixes,
      ranking: [...engine.ranking],
      history: engine.history,
      stats: { ...engine.stats }
    },
    presentation: {
      diceDisplayByPlayer: [
        [1, 6],
        [2, 3],
        [3, 4],
        [4, 2]
      ]
    }
  });

  const growthMeasurements: Record<string, { turnCount: number; turnHistoryLength: number; diceHistoryLength: number; serializedBytes: number }> = {};
  const recordGrowth = (label: string, turnCount: number) => {
    const snap = makeSnapshot(turnCount + 1);
    const bytes = Buffer.byteLength(JSON.stringify(snap), 'utf8');
    growthMeasurements[label] = {
      turnCount,
      turnHistoryLength: engine.history.length,
      diceHistoryLength: dice.history.length,
      serializedBytes: bytes
    };
  };

  recordGrowth('initial_0_turns', 0);
  for (let step = 1; step <= 10_000; step++) {
    const p = engine.currentPlayer;
    p.tokens[0] = step % 40;
    const d = dice.roll(p.color);
    const ev = engine.evaluateRoll(d);
    if (ev === 'SELECTING_TOKEN') {
      const out = engine.move(0, d);
      engine.resolveTurn(d, out.captures, out.finished);
    }
    if (step === 250) recordGrowth('at_250_turns', 250);
    if (step === 1000) recordGrowth('at_1000_turns', 1000);
    if (step === 10000) recordGrowth('at_10000_turns', 10000);
  }

  // B. 1,000 Serialization, Validation, Save, and Hydration Latencies (using full 250-history 4P snapshot)
  const fullSnap = makeSnapshot(500);
  const storeCtx = createMapBackedStorage();
  const persistence = new GamePersistenceService(
    new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => storeCtx.storage),
      new MemoryStorageAdapter()
    )
  );

  const serializeLatenciesMs: number[] = [];
  const validateLatenciesMs: number[] = [];
  const saveLatenciesMs: number[] = [];
  const hydrateLatenciesMs: number[] = [];

  for (let i = 0; i < 1000; i++) {
    const candidate: PersistedGameV2 = { ...fullSnap, revision: i + 1 };

    const sSer = performance.now();
    const raw = JSON.stringify(candidate);
    serializeLatenciesMs.push(performance.now() - sSer);

    const parsed = JSON.parse(raw) as unknown;
    const sVal = performance.now();
    const valRes = validatePersistedGameV2(parsed);
    validateLatenciesMs.push(performance.now() - sVal);
    if (!valRes.valid) throw new Error('Unexpected validation failure in benchmark');

    const sSave = performance.now();
    const saveRes = persistence.saveValidatedSession(candidate, { allowOverwriteExternal: true });
    saveLatenciesMs.push(performance.now() - sSave);
    if (!saveRes.ok) throw new Error('Unexpected save failure in benchmark');

    const sHyd = performance.now();
    const loaded = persistence.loadValidatedSession({ persistMigratedV1: false });
    if (loaded.status !== 'SUCCESS') throw new Error('Unexpected load failure in benchmark');
    const hydEngine = new GameEngine(
      loaded.snapshot.configuration.maxConsecutiveSixes,
      loaded.snapshot.configuration.extraTurnOnCapture
    );
    hydEngine.players = loaded.snapshot.engine.players.map(p => ({ ...p, tokens: [...p.tokens] }));
    hydEngine.currentPlayerIndex = loaded.snapshot.engine.currentPlayerIndex;
    hydEngine.phase = loaded.snapshot.engine.phase;
    hydEngine.dice = loaded.snapshot.engine.dice;
    hydEngine.consecutiveSixes = loaded.snapshot.engine.consecutiveSixes;
    hydEngine.ranking = [...loaded.snapshot.engine.ranking];
    hydEngine.history = loaded.snapshot.engine.history;
    hydrateLatenciesMs.push(performance.now() - sHyd);
  }

  serializeLatenciesMs.sort((a, b) => a - b);
  validateLatenciesMs.sort((a, b) => a - b);
  saveLatenciesMs.sort((a, b) => a - b);
  hydrateLatenciesMs.sort((a, b) => a - b);

  // C. 100 New-Game / Replay / Reset Cycles + Memory Check (P02.9 §8)
  const heapBeforeCycles = process.memoryUsage().heapUsed;
  const resetDice = new DiceProbabilityService();
  resetDice.setRandomSource(createMulberry32(9090));
  const resetEngine = new GameEngine();

  for (let c = 0; c < 100; c++) {
    resetDice.resetHistory();
    resetEngine.resetHistory();
    resetEngine.start(
      ALL_COLORS.map((col, idx) => ({
        id: idx + 1,
        name: col,
        color: col,
        type: 'computer',
        tokens: [0, 10, 20, 30],
        finished: 0,
        captured: 0
      }))
    );
    for (const p of resetEngine.players) p.tokens = [0, 10, 20, 30];
    for (let t = 0; t < 60; t++) {
      const p = resetEngine.currentPlayer;
      p.tokens[0] = t % 40;
      const d = resetDice.roll(p.color);
      if (resetEngine.evaluateRoll(d) === 'SELECTING_TOKEN') {
        const out = resetEngine.move(0, d);
        resetEngine.resolveTurn(d, out.captures, out.finished);
      }
    }
  }
  resetDice.resetHistory();
  resetEngine.resetHistory();
  const heapAfterCycles = process.memoryUsage().heapUsed;

  // D. 200 Storage Fault/Recovery Transitions & 200 Controlled Multi-Tab Stale-Write Races (P02.9 §8)
  const faultStore = createMapBackedStorage();
  const faultAdapter = new ResilientStorageAdapter(
    new BrowserStorageAdapter(() => faultStore.storage),
    new MemoryStorageAdapter()
  );
  const faultPersistence = new GamePersistenceService(faultAdapter);
  let resurrectedSaves = 0;
  let staleSessionWritesAccepted = 0;

  for (let i = 0; i < 200; i++) {
    const snap = { ...fullSnap, sessionId: `fault-${i}`, revision: 1 };
    faultStore.failMode.write = false;
    faultStore.failMode.remove = false;
    faultPersistence.saveValidatedSession(snap, { allowOverwriteExternal: true });

    // Fail durable remove -> verify tombstone prevents resurrection!
    faultStore.failMode.remove = true;
    faultPersistence.clear();
    if (faultPersistence.loadValidatedSession().status !== 'EMPTY') {
      resurrectedSaves++;
    }
    faultStore.failMode.remove = false;
    if (faultPersistence.loadValidatedSession().status !== 'EMPTY') {
      resurrectedSaves++;
    }
  }

  const raceStore = createMapBackedStorage();
  const racePersistence = new GamePersistenceService(
    new ResilientStorageAdapter(
      new BrowserStorageAdapter(() => raceStore.storage),
      new MemoryStorageAdapter()
    )
  );
  for (let i = 0; i < 200; i++) {
    const sessionId = `race-sess-${i}`;
    // Tab A writes revision 3
    racePersistence.saveValidatedSession(
      { ...fullSnap, sessionId, revision: 3, lastWriterTabId: 'tab-A' },
      { allowOverwriteExternal: true }
    );
    // Tab B attempts stale write from base revision 1 -> revision 2
    const staleAttempt = racePersistence.saveValidatedSession(
      { ...fullSnap, sessionId, revision: 2, lastWriterTabId: 'tab-B' },
      {
        allowOverwriteExternal: false,
        hadPriorDurableSaveForSession: true,
        expectedBaseRevision: 1,
        tabId: 'tab-B'
      }
    );
    if (staleAttempt.ok) {
      staleSessionWritesAccepted++;
    }
  }

  return {
    schemaVersion: '1.0.0',
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCores: os.cpus().length,
      totalMemoryGiB: Number((os.totalmem() / 1024 ** 3).toFixed(2))
    },
    snapshotSizeGrowth: growthMeasurements,
    boundedPayloadVerified:
      Math.abs(
        growthMeasurements['at_10000_turns'].serializedBytes -
          growthMeasurements['at_250_turns'].serializedBytes
      ) < 32,
    latencyBenchmarks1000Ops: {
      snapshotSerialization: {
        samples: 1000,
        p50Ms: Number(percentile(serializeLatenciesMs, 50).toFixed(4)),
        p95Ms: Number(percentile(serializeLatenciesMs, 95).toFixed(4)),
        p99Ms: Number(percentile(serializeLatenciesMs, 99).toFixed(4)),
        maxMs: Number(serializeLatenciesMs[serializeLatenciesMs.length - 1].toFixed(4)),
        targetP95Ms: 10.0,
        meetsTarget: percentile(serializeLatenciesMs, 95) <= 10.0
      },
      snapshotValidation: {
        samples: 1000,
        p50Ms: Number(percentile(validateLatenciesMs, 50).toFixed(4)),
        p95Ms: Number(percentile(validateLatenciesMs, 95).toFixed(4)),
        p99Ms: Number(percentile(validateLatenciesMs, 99).toFixed(4)),
        maxMs: Number(validateLatenciesMs[validateLatenciesMs.length - 1].toFixed(4)),
        targetP95Ms: 10.0,
        meetsTarget: percentile(validateLatenciesMs, 95) <= 10.0
      },
      normalSaveOperation: {
        samples: 1000,
        p50Ms: Number(percentile(saveLatenciesMs, 50).toFixed(4)),
        p95Ms: Number(percentile(saveLatenciesMs, 95).toFixed(4)),
        p99Ms: Number(percentile(saveLatenciesMs, 99).toFixed(4)),
        maxMs: Number(saveLatenciesMs[saveLatenciesMs.length - 1].toFixed(4)),
        targetP95Ms: 50.0,
        meetsTarget: percentile(saveLatenciesMs, 95) <= 50.0
      },
      matchHydrationExcludingRender: {
        samples: 1000,
        p50Ms: Number(percentile(hydrateLatenciesMs, 50).toFixed(4)),
        p95Ms: Number(percentile(hydrateLatenciesMs, 95).toFixed(4)),
        p99Ms: Number(percentile(hydrateLatenciesMs, 99).toFixed(4)),
        maxMs: Number(hydrateLatenciesMs[hydrateLatenciesMs.length - 1].toFixed(4)),
        targetP95Ms: 50.0,
        meetsTarget: percentile(hydrateLatenciesMs, 95) <= 50.0
      },
      v1ToV2Migration: {
        samples: 1000,
        ...migrationBenchP95,
        targetP95Ms: 50.0,
        meetsTarget: migrationBenchP95.p95Ms <= 50.0
      }
    },
    stressVerification: {
      newGameReplayResetCycles: 100,
      sequentialHistoryUpdates: 10_000,
      postResetDiceHistoryLength: resetDice.history.length,
      postResetTurnHistoryLength: resetEngine.history.length,
      heapBeforeCyclesBytes: heapBeforeCycles,
      heapAfterCyclesBytes: heapAfterCycles,
      heapDeltaKiB: Number(((heapAfterCycles - heapBeforeCycles) / 1024).toFixed(2)),
      storageFaultRecoveryCycles: 200,
      resurrectedDeletedSaves: resurrectedSaves,
      multiTabStaleRaceAttempts: 200,
      staleSessionWritesAccepted
    },
    boardGeometrySanity: {
      commonPathLength: COMMON_PATH.length,
      safeSquaresCount: SAFE_SQUARES.size,
      startOffsets: START_OFFSETS
    }
  };
}

// ============================================================================
// EXECUTE ALL PHASE 02 VERIFICATION SUITES
// ============================================================================
const rootDir = process.cwd();
for (const sub of ['simulations', 'migration', 'performance', 'storage']) {
  fs.mkdirSync(path.join(rootDir, `audit/phase-02/evidence/${sub}`), { recursive: true });
}

console.log('1/4 Running Phase 02 Dice Probability Audit (1,800,000 rolls + bounded ring verification)...');
const diceReport = runDiceProbabilityAudit();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/simulations/dice-probability-1.8M.json'),
  JSON.stringify(diceReport, null, 2)
);

console.log('2/4 Running Phase 02 Full-Match Simulation Suite (70,000 matches, seeds 1001..1007)...');
const matchReport = runMatchSimulations();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/simulations/match-simulations-70k.json'),
  JSON.stringify(matchReport, null, 2)
);

console.log('3/4 Running Phase 02 Persistence-Aware Checkpoint Round-Trip Simulation (10,000 matches / 100,000+ checkpoints)...');
const checkpointReport = runPersistenceCheckpointSimulations();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/simulations/persistence-roundtrip-10k-matches.json'),
  JSON.stringify(checkpointReport, null, 2)
);

console.log('4/4 Running Phase 02 Schema Migration Matrix, Storage Growth, Stress & Latency Benchmarks...');
const migrationReport = runMigrationVerification();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/migration-verification.json'),
  JSON.stringify(migrationReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/migration/migration-matrix-results.json'),
  JSON.stringify(migrationReport, null, 2)
);

const benchmarkReport = runPersistenceAndStressBenchmarks({
  p50Ms: migrationReport.benchmark1000Migrations.p50Ms,
  p95Ms: migrationReport.benchmark1000Migrations.p95Ms,
  p99Ms: migrationReport.benchmark1000Migrations.p99Ms,
  maxMs: migrationReport.benchmark1000Migrations.maxMs
});
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/persistence-benchmark.json'),
  JSON.stringify(benchmarkReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/performance/persistence-and-memory-benchmarks.json'),
  JSON.stringify(benchmarkReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-02/evidence/storage/storage-fault-and-race-stress.json'),
  JSON.stringify(benchmarkReport.stressVerification, null, 2)
);

console.log('PHASE 02 HEADLESS SIMULATIONS & BENCHMARKS COMPLETE:');
console.log(
  JSON.stringify(
    {
      diceTotalRolls: diceReport.totalRollsIncludingStrategicAudit,
      diceAll16BonferroniPass: (
        diceReport.distributions as { passesBonferroniAlpha0_000625: boolean }[]
      ).every(d => d.passesBonferroniAlpha0_000625),
      maxDiceHistoryObserved: diceReport.maxDiceHistoryLengthObserved,
      matches70k: {
        attempted: matchReport.totalAttemptedMatches,
        completed: matchReport.totalCompletedMatches,
        stalled: matchReport.totalStalledMatches,
        phantomTurns: matchReport.totalPhantomTurns,
        falseSafeSquareAiChoices: matchReport.totalFalseSafeSquareAiChoices,
        invariantViolations: matchReport.totalInvariantViolations,
        maxTurnHistoryObserved: matchReport.maxTurnHistoryObserved
      },
      persistenceCheckpoints: {
        matchesAttempted: checkpointReport.matchesAttempted,
        matchesCompleted: checkpointReport.matchesCompleted,
        roundTripsAttempted: checkpointReport.roundTripsAttempted,
        roundTripsPassed: checkpointReport.roundTripsPassed,
        roundTripsFailed: checkpointReport.roundTripsFailed
      },
      migration: {
        validPassed: `${migrationReport.validFixturesPassed}/${migrationReport.validFixturesTested}`,
        invalidRejected: `${migrationReport.invalidFixturesRejectedCleanly}/${migrationReport.invalidFixturesTested}`,
        p95Ms: migrationReport.benchmark1000Migrations.p95Ms
      },
      benchmarks: {
        boundedPayloadVerified: benchmarkReport.boundedPayloadVerified,
        sizeAt250TurnsBytes: benchmarkReport.snapshotSizeGrowth['at_250_turns'].serializedBytes,
        sizeAt10000TurnsBytes: benchmarkReport.snapshotSizeGrowth['at_10000_turns'].serializedBytes,
        serializeP95Ms: benchmarkReport.latencyBenchmarks1000Ops.snapshotSerialization.p95Ms,
        validateP95Ms: benchmarkReport.latencyBenchmarks1000Ops.snapshotValidation.p95Ms,
        saveP95Ms: benchmarkReport.latencyBenchmarks1000Ops.normalSaveOperation.p95Ms,
        hydrateP95Ms: benchmarkReport.latencyBenchmarks1000Ops.matchHydrationExcludingRender.p95Ms,
        staleWritesAccepted: benchmarkReport.stressVerification.staleSessionWritesAccepted,
        resurrectedSaves: benchmarkReport.stressVerification.resurrectedDeletedSaves
      }
    },
    null,
    2
  )
);
