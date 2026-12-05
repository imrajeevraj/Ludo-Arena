import { COMMON_PATH, GameEngine, SAFE_SQUARES, START_OFFSETS } from '../../src/app/core/engine/game-engine';
import { Difficulty, Player, PlayerColor } from '../../src/app/core/models/game.models';
import { BotPlayerService } from '../../src/app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../src/app/core/services/dice.service';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';

// Deterministic Mulberry32 PRNG returning values in [0, 1)
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Complementary error function erfc(x) (Abramowitz & Stegun 7.1.26, max error 1.5e-7)
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2 - res;
}

// Exact upper-tail p-value for Chi-Square with df = 5:
// P(X_5^2 >= x) = erfc(sqrt(x/2)) + sqrt(2x/pi) * exp(-x/2) * (1 + x/3)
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

const ALL_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

// ============================================================================
// 1. BOARD GEOMETRY VERIFICATION (P00.5)
// ============================================================================
function verifyBoardGeometry() {
  const uniqueCommon = new Set(COMMON_PATH.map(([r, c]) => `${r},${c}`));
  const stepDistances: number[] = [];
  let nonAdjacentSteps = 0;
  for (let i = 0; i < COMMON_PATH.length; i++) {
    const [r1, c1] = COMMON_PATH[i];
    const [r2, c2] = COMMON_PATH[(i + 1) % COMMON_PATH.length];
    const manhattan = Math.abs(r1 - r2) + Math.abs(c1 - c2);
    const chebyshev = Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
    stepDistances.push(manhattan);
    // Corner transitions in Ludo cross diagonally between arms (e.g. [6,5] -> [5,6] has chebyshev=1, manhattan=2)
    if (chebyshev !== 1) nonAdjacentSteps++;
  }

  const engine = new GameEngine();
  const colorGeometry: Record<string, unknown> = {};
  for (const color of ALL_COLORS) {
    const startCoord = engine.getCoordinate(color, 0);
    const preHomeCoord = engine.getCoordinate(color, 50);
    const homeEntryCoord = engine.getCoordinate(color, 51);
    const homeLaneStart = engine.getCoordinate(color, 52);
    const finishedCoord = engine.getCoordinate(color, 57);
    // Check transition from pos 50 -> 51 -> 52
    const d50_51 =
      preHomeCoord && homeEntryCoord
        ? Math.max(Math.abs(preHomeCoord[0] - homeEntryCoord[0]), Math.abs(preHomeCoord[1] - homeEntryCoord[1]))
        : -1;
    const d51_52 =
      homeEntryCoord && homeLaneStart
        ? Math.abs(homeEntryCoord[0] - homeLaneStart[0]) + Math.abs(homeEntryCoord[1] - homeLaneStart[1])
        : -1;
    colorGeometry[color] = {
      startOffset: START_OFFSETS[color],
      startCoord,
      preHomeCoordPos50: preHomeCoord,
      lastCommonPos51: homeEntryCoord,
      firstHomeLanePos52: homeLaneStart,
      finishedPos57: finishedCoord,
      step50To51Chebyshev: d50_51,
      step51To52Manhattan: d51_52
    };
  }

  // Check all 4 board orientations in LudoBoardComponent / App.toDisplayCoord
  const toDisplay = (anchor: PlayerColor, [r, c]: [number, number]): [number, number] => {
    switch (anchor) {
      case 'red':
        return [14 - c, r];
      case 'green':
        return [14 - r, 14 - c];
      case 'yellow':
        return [c, 14 - r];
      case 'blue':
        return [r, c];
    }
  };

  const orientationChecks: Record<string, unknown> = {};
  for (const anchor of ALL_COLORS) {
    const anchorStartDisplay = toDisplay(anchor, engine.getCoordinate(anchor, 0)!);
    const anchorHome52Display = toDisplay(anchor, engine.getCoordinate(anchor, 52)!);
    const starDisplayCoords = ['2,6', '6,12', '12,8', '8,2'].map(s => {
      const [r, c] = s.split(',').map(Number);
      return toDisplay(anchor, [r, c]).join(',');
    });
    orientationChecks[anchor] = {
      anchorStartAtBottomLeft_13_6: anchorStartDisplay[0] === 13 && anchorStartDisplay[1] === 6,
      anchorStartDisplay,
      anchorHomeLaneAtBottom_13_7: anchorHome52Display[0] === 13 && anchorHome52Display[1] === 7,
      starSquaresInvariant:
        new Set(starDisplayCoords).size === 4 &&
        starDisplayCoords.every(coord => ['8,2', '2,6', '6,12', '12,8'].includes(coord))
    };
  }

  return {
    commonPathLength: COMMON_PATH.length,
    uniqueCommonCoordinates: uniqueCommon.size,
    nonAdjacentSteps,
    safeSquaresCount: SAFE_SQUARES.size,
    safeSquaresList: [...SAFE_SQUARES],
    colorGeometry,
    orientationChecks
  };
}

// ============================================================================
// 2. DICE PROBABILITY & RANDOMNESS AUDIT (P00.6 — 1,600,000 + 200,000 ROLLS)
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
      configure: () =>
        dice.setCustom(
          { 1: 0.12, 2: 0.12, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.40 },
          { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 }
        ),
      expectedFor: c =>
        c === 'blue' || c === 'green'
          ? { 1: 0.12, 2: 0.12, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.40 }
          : { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 }
    }
  ];

  const results: unknown[] = [];
  let totalRolls = 0;
  const bonferroniAlpha = 0.01 / 16; // 0.000625 across 16 primary (mode x color) tests

  for (const mode of modes) {
    mode.configure();
    // Reset history periodically ONLY after recording its growth behaviour in separate test
    dice.history = [];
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
      const theoreticalSd = Math.sqrt(Math.max(0, theoreticalSecondMoment - theoreticalMean * theoreticalMean));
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

  // Strategic bonus / REC-012 & REC-013 verification (200,000 additional rolls)
  const strategicAudit: Record<string, unknown> = {};
  dice.setPreset('fair');
  dice.history = [];
  const fairStrategicCounts: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
  for (const color of ALL_COLORS) {
    for (let i = 0; i < 25_000; i++) {
      if (dice.roll(color, [6]) === 6) fairStrategicCounts[color]++;
    }
  }
  strategicAudit['fairPresetWithStrategicBonus6'] = Object.fromEntries(
    ALL_COLORS.map(c => [c, Number((fairStrategicCounts[c] / 25_000).toFixed(5))])
  );

  // Mutated config: advantage=false while smartBoost=0.12 (REC-012 proof)
  dice.setPreset('strong');
  dice.config = { ...dice.config, advantage: false }; // smartBoost remains 0.12!
  dice.history = [];
  const leakedCounts: Record<PlayerColor, number> = { red: 0, green: 0, yellow: 0, blue: 0 };
  for (const color of ALL_COLORS) {
    for (let i = 0; i < 25_000; i++) {
      if (dice.roll(color, [6]) === 6) leakedCounts[color]++;
    }
  }
  strategicAudit['advantageFalseWithNonZeroSmartBoost0_12'] = Object.fromEntries(
    ALL_COLORS.map(c => [c, Number((leakedCounts[c] / 25_000).toFixed(5))])
  );

  return {
    seed: SEED,
    prng: 'Mulberry32',
    primarySampleSizePerCell: ROLLS_PER_COLOR,
    totalPrimaryRolls: totalRolls,
    totalRollsIncludingStrategicAudit: totalRolls + 200_000,
    familyWiseAlpha: 0.01,
    bonferroniAlphaPerTest: bonferroniAlpha,
    distributions: results,
    strategicBonusAudit: strategicAudit
  };
}

// ============================================================================
// 3. HEADLESS FULL-MATCH SIMULATION HARNESS (P00.6 & P00.7 — 70,000 MATCHES)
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

  for (const cfg of configs) {
    const t0 = performance.now();
    const rng = createMulberry32(cfg.seed);
    const diceService = new DiceProbabilityService();
    diceService.setRandomSource(rng);

    if (cfg.mode === 'classic') diceService.setPreset('fair');
    else if (cfg.mode === 'mild') diceService.setPreset('mild');
    else if (cfg.mode === 'strong') diceService.setPreset('strong');
    else {
      diceService.setCustom(
        { 1: 0.12, 2: 0.12, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.40 },
        { 1: 0.19, 2: 0.19, 3: 0.19, 4: 0.19, 5: 0.19, 6: 0.05 }
      );
    }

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
    let rec005FinishedPlayerBonusTurns = 0;
    let rec008FalseSafeSquareBonusChoices = 0;
    const rollsPerMatchList: number[] = [];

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

    for (let m = 0; m < cfg.matches; m++) {
      // Clear diceService.history periodically here so 70k matches don't exhaust RAM; we benchmark unbounded growth separately
      if (m % 500 === 0) diceService.history = [];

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

      // Rotate difficulties across seats in the AI tournament so difficulty is orthogonal to seat & color!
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

      let rollsInMatch = 0;
      let capturesInMatch = 0;
      let winnerFinishTurn: number | null = null;

      while ((engine.phase as string) !== 'GAME_OVER' && rollsInMatch < cfg.maxTurns) {
        const activeSeat = engine.currentPlayerIndex;
        const activePlayer = engine.currentPlayer;

        // Detect REC-005: active player already has all 4 tokens finished!
        if (activePlayer.finished === 4) {
          rec005FinishedPlayerBonusTurns++;
        }

        const rolled = diceService.roll(activePlayer.color);
        rollsInMatch++;
        if (rolled === 6) totalSixesAll++;
        engine.dice = rolled;

        // Replicate App.resolveRoll lifecycle faithfully
        if (rolled === 6 && engine.maxConsecutiveSixes > 0 && engine.consecutiveSixes === engine.maxConsecutiveSixes - 1) {
          engine.resolveTurn(rolled, 0, false);
        } else {
          const legal = engine.legalMoves(rolled);
          if (legal.length === 0) {
            engine.resolveTurn(rolled, 0, false);
          } else {
            engine.phase = 'SELECTING_TOKEN';
            const diff = seatDiffs[activeSeat];

            // Detect REC-008 when Hard AI evaluates moves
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
              if (!legal.includes(chosen)) {
                invalidMoveCount++;
              }
              const outcome = engine.move(chosen, rolled);
              capturesInMatch += outcome.captures;
              engine.resolveTurn(rolled, outcome.captures, outcome.finished);
            } else {
              // Deterministic easy choice using seeded rng so the simulation is 100% reproducible!
              const chosen =
                diff === 'easy'
                  ? legal[Math.floor(rng() * legal.length)]
                  : bot.chooseMove(engine, diff);
              if (!legal.includes(chosen)) {
                invalidMoveCount++;
              }
              const outcome = engine.move(chosen, rolled);
              capturesInMatch += outcome.captures;
              engine.resolveTurn(rolled, outcome.captures, outcome.finished);
            }
          }
        }

        if (winnerFinishTurn === null && engine.ranking.length >= 1) {
          winnerFinishTurn = rollsInMatch;
        }

        // Verify state invariants (excluding REC-005 which we count explicitly above)
        for (const p of engine.players) {
          const actualFinished = p.tokens.filter(t => t === 57).length;
          if (
            p.tokens.length !== 4 ||
            actualFinished !== p.finished ||
            p.tokens.some(t => !Number.isInteger(t) || t < -1 || t > 57)
          ) {
            invariantViolations++;
          }
        }
      }

      totalRollsAll += rollsInMatch;
      totalCapturesAll += capturesInMatch;
      rollsPerMatchList.push(rollsInMatch);

      if ((engine.phase as string) === 'GAME_OVER' && engine.ranking.length >= 1) {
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
          appearancesByColor[c] > 0 ? Number(((winsByColor[c] / appearancesByColor[c]) * 100).toFixed(2)) : null
        ])
      ),
      winsByColor,
      appearancesByColor,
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
      invariantViolations,
      rec005FinishedPlayerPhantomTurns: rec005FinishedPlayerBonusTurns,
      rec008FalseSafeSquareCapturesChosen: rec008FalseSafeSquareBonusChoices,
      executionDurationMs: Number(elapsedMs.toFixed(1))
    });
  }

  return {
    totalSimulatedMatches: configs.reduce((acc, c) => acc + c.matches, 0),
    configurations: summaries
  };
}

// ============================================================================
// 4. PERFORMANCE, MEMORY & PERSISTENCE GROWTH BENCHMARKS (P00.9 & P00.11)
// ============================================================================
function runPerformanceAndPersistenceBenchmarks() {
  const rng = createMulberry32(99991);
  const dice = new DiceProbabilityService();
  dice.setRandomSource(rng);
  dice.setPreset('strong');

  // 4A. 10,000 rapid automated dice operations (target: < 1ms p95)
  const diceLatenciesMs: number[] = [];
  for (let i = 0; i < 10_000; i++) {
    const color = ALL_COLORS[i % 4];
    const s = performance.now();
    dice.roll(color);
    diceLatenciesMs.push(performance.now() - s);
  }
  diceLatenciesMs.sort((a, b) => a - b);

  // 4B. 10,000 legalMoves + previewCaptures evaluations (target: < 10ms p95)
  const engine = new GameEngine();
  engine.start([
    { id: 1, name: 'Red', color: 'red', type: 'human', tokens: [-1, 0, 24, 55], finished: 0, captured: 2 },
    { id: 2, name: 'Green', color: 'green', type: 'computer', tokens: [0, 12, 39, 57], finished: 1, captured: 1 },
    { id: 3, name: 'Yellow', color: 'yellow', type: 'computer', tokens: [-1, 8, 27, 51], finished: 0, captured: 0 },
    { id: 4, name: 'Blue', color: 'blue', type: 'computer', tokens: [2, 15, 44, 56], finished: 0, captured: 3 }
  ]);
  engine.players[0].tokens = [-1, 0, 24, 55];
  engine.players[1].tokens = [0, 12, 39, 57];
  engine.players[1].finished = 1;
  engine.players[2].tokens = [-1, 8, 27, 51];
  engine.players[3].tokens = [2, 15, 44, 56];

  const legalMoveLatenciesMs: number[] = [];
  for (let i = 0; i < 10_000; i++) {
    engine.currentPlayerIndex = i % 4;
    const d = (i % 6) + 1;
    const s = performance.now();
    const moves = engine.legalMoves(d);
    for (const m of moves) {
      engine.previewCaptures(m, d);
    }
    legalMoveLatenciesMs.push(performance.now() - s);
  }
  legalMoveLatenciesMs.sort((a, b) => a - b);

  // 4C. 500 match initialization + 50-turn execution + cleanup cycles & memory measurement
  const heapBefore = process.memoryUsage().heapUsed;
  const initCycleLatenciesMs: number[] = [];
  const diceUnbounded = new DiceProbabilityService();
  diceUnbounded.setRandomSource(createMulberry32(4242));

  for (let cycle = 0; cycle < 500; cycle++) {
    const s = performance.now();
    const e = new GameEngine();
    e.start(
      ALL_COLORS.map((c, idx) => ({
        id: idx + 1,
        name: c,
        color: c,
        type: 'computer',
        tokens: [-1, -1, -1, -1],
        finished: 0,
        captured: 0
      }))
    );
    for (let step = 0; step < 50; step++) {
      const r = diceUnbounded.roll(e.currentPlayer.color);
      const lm = e.legalMoves(r);
      if (lm.length) {
        e.phase = 'SELECTING_TOKEN';
        const out = e.move(lm[0], r);
        e.resolveTurn(r, out.captures, out.finished);
      } else {
        e.resolveTurn(r, 0, false);
      }
    }
    initCycleLatenciesMs.push(performance.now() - s);
  }
  initCycleLatenciesMs.sort((a, b) => a - b);
  const heapAfter = process.memoryUsage().heapUsed;

  // 4D. Save serialization size & latency across history lengths (REC-010 & P00.9 & P00.11)
  const historySizes = [0, 100, 300, 1000, 5000, 25000];
  const persistenceScaling = historySizes.map(entryCount => {
    const history = Array.from({ length: entryCount }, (_, idx) => ({
      playerId: (idx % 4) + 1,
      dice: (idx % 6) + 1,
      captures: idx % 11 === 0 ? 1 : 0,
      timestamp: 1795636000000 + idx * 1500
    }));
    const payload = {
      version: 1,
      players: engine.players,
      currentPlayerIndex: 0,
      history,
      ranking: [],
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      consecutiveSixes: 0,
      maxConsecutiveSixes: 3,
      gameMode: 'classic',
      advantagePreset: 'strong',
      difficulty: 'medium',
      customBlueSix: 35,
      customRedSix: 8,
      diceDisplayByPlayer: [
        [1, 6],
        [2, 3],
        [3, 4],
        [4, 1]
      ]
    };
    const saveLatencies: number[] = [];
    let serialized = '';
    for (let r = 0; r < 100; r++) {
      const s = performance.now();
      serialized = JSON.stringify(payload);
      JSON.parse(serialized);
      saveLatencies.push(performance.now() - s);
    }
    saveLatencies.sort((a, b) => a - b);
    return {
      historyEntries: entryCount,
      serializedBytes: Buffer.byteLength(serialized, 'utf8'),
      serializedKiB: Number((Buffer.byteLength(serialized, 'utf8') / 1024).toFixed(2)),
      roundTripP50Ms: Number(percentile(saveLatencies, 50).toFixed(4)),
      roundTripP95Ms: Number(percentile(saveLatencies, 95).toFixed(4)),
      roundTripMaxMs: Number(saveLatencies[saveLatencies.length - 1].toFixed(4))
    };
  });

  return {
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch
    },
    diceRollBenchmark10k: {
      operations: 10_000,
      p50Ms: Number(percentile(diceLatenciesMs, 50).toFixed(5)),
      p95Ms: Number(percentile(diceLatenciesMs, 95).toFixed(5)),
      p99Ms: Number(percentile(diceLatenciesMs, 99).toFixed(5)),
      maxMs: Number(diceLatenciesMs[diceLatenciesMs.length - 1].toFixed(5)),
      targetP95Ms: 1.0,
      meetsTarget: percentile(diceLatenciesMs, 95) < 1.0
    },
    legalMoveAndCapturePreviewBenchmark10k: {
      operations: 10_000,
      p50Ms: Number(percentile(legalMoveLatenciesMs, 50).toFixed(5)),
      p95Ms: Number(percentile(legalMoveLatenciesMs, 95).toFixed(5)),
      p99Ms: Number(percentile(legalMoveLatenciesMs, 99).toFixed(5)),
      maxMs: Number(legalMoveLatenciesMs[legalMoveLatenciesMs.length - 1].toFixed(5)),
      targetP95Ms: 10.0,
      meetsTarget: percentile(legalMoveLatenciesMs, 95) < 10.0
    },
    matchLifecycleStress500Cycles: {
      cycles: 500,
      turnsPerCycle: 50,
      p50CycleMs: Number(percentile(initCycleLatenciesMs, 50).toFixed(4)),
      p95CycleMs: Number(percentile(initCycleLatenciesMs, 95).toFixed(4)),
      heapBeforeBytes: heapBefore,
      heapAfterBytes: heapAfter,
      heapDeltaKiB: Number(((heapAfter - heapBefore) / 1024).toFixed(2)),
      unboundedDiceHistoryLengthAfter500Cycles: diceUnbounded.history.length
    },
    persistenceSerializationScaling: persistenceScaling
  };
}

// ============================================================================
// MAIN EXECUTION
// ============================================================================
const rootDir = process.cwd();
console.log('Running P00.5 Board Geometry Verification...');
const geometry = verifyBoardGeometry();
fs.writeFileSync(
  path.join(rootDir, 'audit/evidence/tests/board-geometry-verification.json'),
  JSON.stringify(geometry, null, 2)
);

console.log('Running P00.6 Dice Probability Verification (1,800,000 rolls)...');
const probability = runDiceProbabilityAudit();
fs.writeFileSync(
  path.join(rootDir, 'audit/evidence/probability/dice-probability-1.6M.json'),
  JSON.stringify(probability, null, 2)
);

console.log('Running P00.6 & P00.7 Full-Match Simulations (70,000 matches)...');
const simulations = runMatchSimulations();
fs.writeFileSync(
  path.join(rootDir, 'audit/evidence/simulations/match-simulations-70k.json'),
  JSON.stringify(simulations, null, 2)
);

console.log('Running P00.9 & P00.11 Performance & Persistence Benchmarks...');
const perf = runPerformanceAndPersistenceBenchmarks();
fs.writeFileSync(
  path.join(rootDir, 'audit/evidence/performance/engine-and-persistence-benchmarks.json'),
  JSON.stringify(perf, null, 2)
);

console.log('ALL PHASE 00 HEADLESS VERIFICATIONS COMPLETED SUCCESSFULLY.');
console.log(
  JSON.stringify(
    {
      geometryOk: geometry.uniqueCommonCoordinates === 52 && geometry.nonAdjacentSteps === 0,
      totalDiceRolls: probability.totalRollsIncludingStrategicAudit,
      all16DistributionsPassBonferroni: (probability.distributions as { passesBonferroniAlpha0_000625: boolean }[]).every(
        d => d.passesBonferroniAlpha0_000625
      ),
      totalMatchesSimulated: simulations.totalSimulatedMatches,
      matchSummaries: (simulations.configurations as Record<string, unknown>[]).map(c => ({
        id: c['id'],
        completed: c['completedMatches'],
        stalled: c['stalledMatches'],
        winRatesByColorPct: c['winRatesByColorPct'],
        winRatesBySeatPct: c['winRatesBySeatPct'],
        winRatesByDifficultySharePct: c['winRatesByDifficultySharePct'],
        avgRolls: c['averageRollsPerMatch'],
        rec005PhantomTurns: c['rec005FinishedPlayerPhantomTurns'],
        rec008SafeSquareMistakes: c['rec008FalseSafeSquareCapturesChosen']
      })),
      perfSummary: {
        diceP95Ms: perf.diceRollBenchmark10k.p95Ms,
        legalMovesP95Ms: perf.legalMoveAndCapturePreviewBenchmark10k.p95Ms,
        unboundedDiceHistoryLen: perf.matchLifecycleStress500Cycles.unboundedDiceHistoryLengthAfter500Cycles
      }
    },
    null,
    2
  )
);
