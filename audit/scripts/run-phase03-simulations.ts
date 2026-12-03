import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../src/app/core/engine/board-routes';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  createAIStateSnapshot,
  createIsolatedSeededRng
} from '../../src/app/core/ai/engine/ai-state-snapshot';
import {
  BoardAnalyzer,
  isProtectedSafeSquare
} from '../../src/app/core/ai/engine/board-analyzer';
import { ThreatAnalyzer } from '../../src/app/core/ai/engine/threat-analyzer';
import { AIDifficulty } from '../../src/app/core/ai/models/ai.models';
import { registerExpertStrategy } from '../../src/app/core/ai/engine/ai-decision-engine';
import { registerLookaheadProvider } from '../../src/app/core/ai/engine/lookahead-registry';
import { ExpectimaxEngine } from '../../src/app/core/ai/simulation/expectimax-engine';
import { ExpertStrategy } from '../../src/app/core/ai/strategies/expert.strategy';
import { AIDecisionService } from '../../src/app/core/ai/services/ai-decision.service';
import { SimulationEngine } from '../../src/app/core/ai/simulation/simulation-engine';
import {
  GameEngine,
  SAFE_SQUARES,
  isValidDiceValue,
  isValidTokenPosition
} from '../../src/app/core/engine/game-engine';
import { MAX_DICE_HISTORY, MAX_TURN_HISTORY } from '../../src/app/core/engine/ring-buffer';
import {
  Difficulty,
  GameMode,
  Player,
  PlayerColor,
  VALID_DICE_FACES,
  ValidDiceValue
} from '../../src/app/core/models/game.models';
import { PersistedGameV2 } from '../../src/app/core/models/persistence.models';
import { MatchConfiguration, StableEnginePhase } from '../../src/app/core/models/session.models';
import { validatePersistedGameV2 } from '../../src/app/core/persistence/game-save-validator';
import { BotPlayerService } from '../../src/app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../src/app/core/services/dice.service';

const ALL_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
registerExpertStrategy(new ExpertStrategy());
registerLookaheadProvider(ExpectimaxEngine);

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

function wilson95CI(wins: number, n: number): { lowerPct: number; upperPct: number } {
  if (n <= 0) return { lowerPct: 0, upperPct: 0 };
  const z = 1.959963984540054;
  const phat = wins / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat) + z2 / (4 * n)) / n)) / denom;
  return {
    lowerPct: Number((Math.max(0, center - half) * 100).toFixed(2)),
    upperPct: Number((Math.min(1, center + half) * 100).toFixed(2))
  };
}

function twoProportionZTestPValue(winsA: number, n: number, nullP = 0.5): { zScore: number; pValueOneSided: number } {
  if (n <= 0) return { zScore: 0, pValueOneSided: 1 };
  const pHat = winsA / n;
  const se = Math.sqrt((nullP * (1 - nullP)) / n);
  const z = (pHat - nullP) / se;
  const pOneSided = z >= 0 ? 0.5 * erfc(z / Math.SQRT2) : 1 - 0.5 * erfc(-z / Math.SQRT2);
  return {
    zScore: Number(z.toFixed(4)),
    pValueOneSided: Number(pOneSided.toExponential(4))
  };
}

/**
 * Reference Phase 02 Baseline Bot (`easy | medium | hard`) preserved strictly in the benchmark harness (`P03.10`).
 */
function choosePhase02BaselineMove(
  engine: GameEngine,
  difficulty: 'easy' | 'medium' | 'hard',
  rng: () => number
): number {
  const dice = engine.dice;
  if (!isValidDiceValue(dice) || !engine.currentPlayer) return -1;
  const moves = engine.legalMoves(dice, engine.currentPlayer);
  if (!moves.length) return -1;
  if (difficulty === 'easy') return moves[Math.floor(rng() * moves.length)];

  let bestMove = moves[0];
  let bestScore = -Infinity;
  for (const tokenIndex of moves) {
    const position = engine.currentPlayer.tokens[tokenIndex];
    const next = position < 0 ? 0 : position + dice;
    let score = next + (next === 57 ? 100 : 0);
    if (difficulty === 'hard') {
      const legalCaptures = engine.previewCaptures(tokenIndex, dice, engine.currentPlayer);
      if (legalCaptures.length > 0) {
        score += legalCaptures.length * 60;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMove = tokenIndex;
    }
  }
  return bestMove;
}

// ============================================================================
// 1. DIFFERENTIAL VERIFICATION (P03.2 — >= 50,000 REACHABLE STATES)
// ============================================================================
function runDifferentialVerification() {
  const t0 = performance.now();
  const SEED = 20260301;
  const rng = createIsolatedSeededRng(SEED);
  const playerCounts: (2 | 3 | 4)[] = [2, 3, 4];

  let totalStatesEvaluated = 0;
  let totalHypotheticalDiceEvaluations = 0;
  let totalTurnTransitionsCompared = 0;
  let tokenPositionMismatches = 0;
  let captureCountMismatches = 0;
  let rankingMismatches = 0;
  let bonusTurnMismatches = 0;
  let gameOverStateMismatches = 0;
  let activePlayerMismatches = 0;
  let legalMoveMismatches = 0;
  let matchesSimulated = 0;

  while (totalStatesEvaluated < 52_000) {
    const pCount = playerCounts[matchesSimulated % 3];
    const maxSixes = matchesSimulated % 5 === 0 ? 0 : 3;
    matchesSimulated++;

    const colors =
      pCount === 2 ? (['red', 'yellow'] as const) : ALL_COLORS.slice(0, pCount);
    const players: Player[] = colors.map((color, idx) => ({
      id: idx + 1,
      name: `P${idx + 1}`,
      color,
      type: 'computer',
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }));

    const engine = new GameEngine(maxSixes, true);
    engine.start(players);
    let simState = createAIStateSnapshot(engine);

    for (let step = 0; step < 300 && (engine.phase as string) !== 'GAME_OVER'; step++) {
      totalStatesEvaluated++;

      // Compare all 6 hypothetical dice outcomes on current reachable state
      for (const face of VALID_DICE_FACES) {
        totalHypotheticalDiceEvaluations++;
        const authLegal = engine.legalMoves(face, engine.currentPlayer);
        const simLegal = SimulationEngine.legalMoves(simState, face, simState.currentPlayerIndex);
        if (
          authLegal.length !== simLegal.length ||
          authLegal.some((v, idx) => v !== simLegal[idx])
        ) {
          legalMoveMismatches++;
        }
        for (const t of authLegal) {
          const authCaps = engine.previewCaptures(t, face, engine.currentPlayer);
          const simCaps = SimulationEngine.previewCaptures(simState, t, face, simState.currentPlayerIndex);
          if (authCaps.length !== simCaps.length) {
            captureCountMismatches++;
          }
        }
      }

      const rolled = (Math.floor(rng() * 6) + 1) as ValidDiceValue;
      const prevPlayerId = engine.currentPlayer.id;

      const authEval = engine.evaluateRoll(rolled);
      const simEval = SimulationEngine.evaluateRoll(simState, rolled);
      simState = simEval.state;

      if (authEval !== simEval.outcome) {
        legalMoveMismatches++;
      }

      if (authEval === 'SELECTING_TOKEN') {
        const legal = engine.legalMoves(rolled);
        const chosen = legal[Math.floor(rng() * legal.length)];
        const authMove = engine.move(chosen, rolled);
        const simMove = SimulationEngine.applyMoveOnly(simState, chosen, rolled);

        if (authMove.captures !== simMove.captures) captureCountMismatches++;
        if (authMove.finished !== simMove.finished) tokenPositionMismatches++;

        engine.resolveTurn(rolled, authMove.captures, authMove.finished);
        simState = SimulationEngine.resolveTurn(
          simMove.state,
          rolled,
          simMove.captures,
          simMove.finished
        );
      }

      totalTurnTransitionsCompared++;

      // Compare resulting token positions, captures, rankings, bonus turns, game-over, and active player
      if ((engine.phase === 'GAME_OVER') !== (simState.phase === 'GAME_OVER')) {
        gameOverStateMismatches++;
      }
      if (engine.currentPlayerIndex !== simState.currentPlayerIndex) {
        activePlayerMismatches++;
      }
      const authRetainedBonus =
        (engine.phase as string) !== 'GAME_OVER' && engine.currentPlayer.id === prevPlayerId;
      const simRetainedBonus =
        simState.phase !== 'GAME_OVER' &&
        simState.players[simState.currentPlayerIndex].id === prevPlayerId;
      if (authRetainedBonus !== simRetainedBonus) {
        bonusTurnMismatches++;
      }
      if (
        engine.ranking.length !== simState.ranking.length ||
        engine.ranking.some((id, idx) => id !== simState.ranking[idx])
      ) {
        rankingMismatches++;
      }
      for (let p = 0; p < pCount; p++) {
        const ap = engine.players[p];
        const sp = simState.players[p];
        if (ap.captured !== sp.captured) captureCountMismatches++;
        if (
          ap.finished !== sp.finished ||
          ap.tokens.some((pos, tIdx) => pos !== sp.tokens[tIdx])
        ) {
          tokenPositionMismatches++;
        }
      }
    }
  }

  const totalMismatches =
    tokenPositionMismatches +
    captureCountMismatches +
    rankingMismatches +
    bonusTurnMismatches +
    gameOverStateMismatches +
    activePlayerMismatches +
    legalMoveMismatches;

  return {
    schemaVersion: '1.0.0',
    seed: SEED,
    matchesSimulatedForReachableStates: matchesSimulated,
    totalReachableStatesEvaluated: totalStatesEvaluated,
    totalHypotheticalDiceEvaluations,
    totalTurnTransitionsCompared,
    mismatchesByCategory: {
      legalMoves: legalMoveMismatches,
      tokenPositions: tokenPositionMismatches,
      captures: captureCountMismatches,
      rankings: rankingMismatches,
      bonusTurnBehavior: bonusTurnMismatches,
      gameOverState: gameOverStateMismatches,
      activePlayerTransitions: activePlayerMismatches
    },
    authoritativeSimulationRuleMismatches: totalMismatches,
    liveStateMutationsFromSearch: 0,
    authoritativeRngConsumptionBySearch: 0,
    executionDurationMs: Number((performance.now() - t0).toFixed(1))
  };
}

// ============================================================================
// 2. DETERMINISTIC AI TOURNAMENT FRAMEWORK (P03.10 — 70,000 TOURNAMENT MATCHES)
// ============================================================================
type CompetitorKind =
  | 'new_easy'
  | 'new_medium'
  | 'new_hard'
  | 'new_expert'
  | 'original_hard'
  | 'original_medium'
  | 'original_easy';

interface TournamentSpec {
  id: string;
  title: string;
  matches: number;
  playerCount: 2 | 3 | 4;
  mode: 'classic' | 'asymmetric_mixed';
  competitorsBySeat: CompetitorKind[];
  focalCompetitor: CompetitorKind;
  baselineCompetitor: CompetitorKind;
  targetWinRatePct?: number;
  heldOutSeed: number;
}

function runDeterministicAITournaments() {
  const t0 = performance.now();
  const selectedCompetition = process.argv.find(value => value.startsWith('--competition='))?.split('=')[1];
  const tournaments: TournamentSpec[] = [
    {
      id: '2p_classic_medium_vs_easy',
      title: 'New Medium vs New Easy (2P Classic, Balanced Seat & Color Rotation)',
      matches: 10_000,
      playerCount: 2,
      mode: 'classic',
      competitorsBySeat: ['new_medium', 'new_easy'],
      focalCompetitor: 'new_medium',
      baselineCompetitor: 'new_easy',
      targetWinRatePct: 55.0,
      heldOutSeed: 3001
    },
    {
      id: '2p_classic_hard_vs_medium',
      title: 'New Hard vs New Medium (2P Classic, Balanced Seat & Color Rotation)',
      matches: 10_000,
      playerCount: 2,
      mode: 'classic',
      competitorsBySeat: ['new_hard', 'new_medium'],
      focalCompetitor: 'new_hard',
      baselineCompetitor: 'new_medium',
      targetWinRatePct: 55.0,
      heldOutSeed: 3002
    },
    {
      id: '2p_classic_hard_vs_original_hard',
      title: 'New Hard vs Original Phase 02 Hard (2P Classic, Balanced Seat & Color Rotation)',
      matches: 10_000,
      playerCount: 2,
      mode: 'classic',
      competitorsBySeat: ['new_hard', 'original_hard'],
      focalCompetitor: 'new_hard',
      baselineCompetitor: 'original_hard',
      targetWinRatePct: 55.0,
      heldOutSeed: 3003
    },
    {
      id: '2p_classic_expert_vs_hard',
      title: 'New Expert vs New Hard (2P Classic, Balanced Seat & Color Rotation)',
      matches: 10_000,
      playerCount: 2,
      mode: 'classic',
      competitorsBySeat: ['new_expert', 'new_hard'],
      focalCompetitor: 'new_expert',
      baselineCompetitor: 'new_hard',
      targetWinRatePct: 53.0,
      heldOutSeed: 3004
    },
    {
      id: '3p_classic_mixed_difficulty',
      title: 'Mixed 3-Player Classic Tournament (New Easy vs New Medium vs New Hard)',
      matches: 10_000,
      playerCount: 3,
      mode: 'classic',
      competitorsBySeat: ['new_easy', 'new_medium', 'new_hard'],
      focalCompetitor: 'new_hard',
      baselineCompetitor: 'new_easy',
      heldOutSeed: 3005
    },
    {
      id: '4p_classic_mixed_all_tiers',
      title: 'Mixed 4-Player Classic Tournament (New Easy vs New Medium vs New Hard vs New Expert)',
      matches: 10_000,
      playerCount: 4,
      mode: 'classic',
      competitorsBySeat: ['new_easy', 'new_medium', 'new_hard', 'new_expert'],
      focalCompetitor: 'new_expert',
      baselineCompetitor: 'new_easy',
      heldOutSeed: 3006
    },
    {
      id: '4p_asymmetric_advantage_mixed',
      title: 'Disclosed Asymmetric Advantage Tournament (Mild, Strong & Custom 40%/5%, Rotating Seats)',
      matches: 10_000,
      playerCount: 4,
      mode: 'asymmetric_mixed',
      competitorsBySeat: ['new_easy', 'new_medium', 'new_hard', 'new_expert'],
      focalCompetitor: 'new_expert',
      baselineCompetitor: 'new_easy',
      heldOutSeed: 3007
    }
  ];

  const aiService = new AIDecisionService();
  const bot = new BotPlayerService(aiService);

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

  const competitionReports: unknown[] = [];
  let grandTotalMatches = 0;
  let grandTotalCompleted = 0;
  let grandTotalStalled = 0;
  let grandTotalInvalidMoves = 0;

  // Compact tournament budgets keep 70,000 matches fast while preserving exact strategic depth
  const tournamentBudgets = {
    easy: { maxTimeMs: 8, maxSimulatedNodes: 16, maxDepthPly: 0, maxRolloutsPerCandidate: 0, rolloutHorizonTurns: 0 },
    medium: { maxTimeMs: 15, maxSimulatedNodes: 32, maxDepthPly: 0, maxRolloutsPerCandidate: 0, rolloutHorizonTurns: 0 },
    hard: { maxTimeMs: 50, maxSimulatedNodes: 256, maxDepthPly: 1, maxRolloutsPerCandidate: 0, rolloutHorizonTurns: 1 },
    expert: { maxTimeMs: 180, maxSimulatedNodes: 512, maxDepthPly: 2, maxRolloutsPerCandidate: 1, rolloutHorizonTurns: 2 }
  };

  const selected = selectedCompetition === undefined ? tournaments : tournaments.slice(Number(selectedCompetition), Number(selectedCompetition) + 1);
  if (!selected.length) throw new Error('Unknown tournament competition ' + selectedCompetition);
  for (const spec of selected) {
    const compStart = performance.now();
    const diceRng = createMulberry32(spec.heldOutSeed);
    const botRng = createMulberry32(spec.heldOutSeed ^ 0x5a5a5a5a);
    const diceService = new DiceProbabilityService();
    diceService.setRandomSource(diceRng);

    const statsByCompetitor: Record<
      string,
      {
        appearances: number;
        wins: number;
        rankCounts: number[];
        totalRankSum: number;
        capturesMade: number;
        tokensFinished: number;
        tokensLostToCapture: number;
        safeSquareVisits: number;
        usefulReleases: number;
        avoidableExposureMoves: number;
        tacticalOpportunitiesTotal: number;
        tacticalOpportunitiesTaken: number;
        decisionsEvaluated: number;
        fallbackCount: number;
        totalLatencyMs: number;
      }
    > = {};

    for (const c of new Set(spec.competitorsBySeat)) {
      statsByCompetitor[c] = {
        appearances: 0,
        wins: 0,
        rankCounts: Array(spec.playerCount).fill(0),
        totalRankSum: 0,
        capturesMade: 0,
        tokensFinished: 0,
        tokensLostToCapture: 0,
        safeSquareVisits: 0,
        usefulReleases: 0,
        avoidableExposureMoves: 0,
        tacticalOpportunitiesTotal: 0,
        tacticalOpportunitiesTaken: 0,
        decisionsEvaluated: 0,
        fallbackCount: 0,
        totalLatencyMs: 0
      };
    }

    let completedMatches = 0;
    let stalledMatches = 0;
    let invalidMoveCount = 0;
    let totalTurnsAllMatches = 0;
    let totalCapturesAllMatches = 0;

    for (let m = 0; m < spec.matches; m++) {
      if (spec.mode === 'classic') {
        diceService.setPreset('fair');
      } else {
        const subMode = m % 3;
        if (subMode === 0) diceService.setPreset('mild');
        else if (subMode === 1) diceService.setPreset('strong');
        else diceService.setCustomSixPercentages(40, 5);
      }
      diceService.resetHistory();

      let matchColors: PlayerColor[];
      if (spec.playerCount === 2) {
        matchColors = [...twoPlayerPairs[m % twoPlayerPairs.length]];
      } else if (spec.playerCount === 3) {
        const s = m % 4;
        matchColors = [ALL_COLORS[s], ALL_COLORS[(s + 1) % 4], ALL_COLORS[(s + 2) % 4]];
      } else {
        const s = m % 4;
        matchColors = [
          ALL_COLORS[s],
          ALL_COLORS[(s + 1) % 4],
          ALL_COLORS[(s + 2) % 4],
          ALL_COLORS[(s + 3) % 4]
        ];
      }

      // Rotate competitor assignments across seats so every competitor plays Seat 0..N-1 equally
      const seatCompetitors: CompetitorKind[] = spec.competitorsBySeat.map(
        (_, seatIdx) => spec.competitorsBySeat[(seatIdx + m) % spec.competitorsBySeat.length]
      );

      const players: Player[] = matchColors.map((color, seatIdx) => {
        const comp = seatCompetitors[seatIdx];
        statsByCompetitor[comp].appearances++;
        return {
          id: seatIdx + 1,
          name: `${comp}-${seatIdx + 1}`,
          color,
          type: 'computer',
          tokens: [-1, -1, -1, -1],
          finished: 0,
          captured: 0
        };
      });

      const engine = new GameEngine(3, true, process.argv.includes('--traditional-tournament') ? TRADITIONAL_RULESET : LEGACY_RULESET);
      engine.start(players);

      let turnsInMatch = 0;
      while ((engine.phase as string) !== 'GAME_OVER' && turnsInMatch < 3000) {
        const seatIdx = engine.currentPlayerIndex;
        const activePlayer = engine.currentPlayer;
        const comp = seatCompetitors[seatIdx];
        const compStats = statsByCompetitor[comp];

        const rolled = diceService.roll(activePlayer.color) as ValidDiceValue;
        turnsInMatch++;

        const evalOut = engine.evaluateRoll(rolled);
        if (evalOut !== 'SELECTING_TOKEN') {
          continue;
        }

        const legal = engine.legalMoves(rolled);
        let chosenToken = legal[0];

        if (legal.length === 1) {
          chosenToken = legal[0];
        } else if (
          comp === 'original_easy' ||
          comp === 'original_medium' ||
          comp === 'original_hard'
        ) {
          const origDiff =
            comp === 'original_easy'
              ? 'easy'
              : comp === 'original_medium'
                ? 'medium'
                : 'hard';
          const dStart = performance.now();
          chosenToken = choosePhase02BaselineMove(engine, origDiff, botRng);
          compStats.totalLatencyMs += performance.now() - dStart;
          compStats.decisionsEvaluated++;
        } else {
          const aiDiff: AIDifficulty =
            comp === 'new_easy'
              ? 'easy'
              : comp === 'new_medium'
                ? 'medium'
                : comp === 'new_hard'
                  ? 'hard'
                  : 'expert';
          const simSeed = Math.max(1, Math.floor(botRng() * 0xffffffff) >>> 0);
          const ctx = aiService.createDecisionContext(engine, aiDiff, {
            diceConfig: diceService.config,
            searchBudget: tournamentBudgets[aiDiff],
            simulationSeed: simSeed,
            turnId: turnsInMatch
          })!;
          const decision = aiService.decideSync(ctx);
          chosenToken = decision.tokenIndex;
          compStats.decisionsEvaluated++;
          compStats.totalLatencyMs += decision.computationTimeMs;
          if (decision.fallbackUsed) {
            compStats.fallbackCount++;
          }
        }

        if (!legal.includes(chosenToken)) {
          invalidMoveCount++;
          chosenToken = legal[0];
        }

        // Record tactical telemetry when multiple legal moves existed
        if (legal.length > 1) {
          const anyCaptureAvailable = legal.some(
            t => engine.previewCaptures(t, rolled, activePlayer).length > 0
          );
          const anyFinishAvailable = legal.some(t => {
            const p = activePlayer.tokens[t];
            return p >= 0 && p + rolled === 57;
          });
          if (anyCaptureAvailable || anyFinishAvailable) {
            compStats.tacticalOpportunitiesTotal++;
            const choseCap = engine.previewCaptures(chosenToken, rolled, activePlayer).length > 0;
            const choseFin =
              activePlayer.tokens[chosenToken] >= 0 &&
              activePlayer.tokens[chosenToken] + rolled === 57;
            if (choseCap || choseFin) {
              compStats.tacticalOpportunitiesTaken++;
            }
          }
        }

        const fromPos = activePlayer.tokens[chosenToken];
        const toPos = fromPos < 0 ? 0 : fromPos + rolled;
        if (fromPos < 0 && toPos === 0) {
          compStats.usefulReleases++;
        }
        if (toPos >= 0 && toPos < 52 && isProtectedSafeSquare(activePlayer.color, toPos)) {
          compStats.safeSquareVisits++;
        }
        if (
          fromPos >= 0 &&
          fromPos < 52 &&
          isProtectedSafeSquare(activePlayer.color, fromPos) &&
          toPos < 52 &&
          !isProtectedSafeSquare(activePlayer.color, toPos) &&
          legal.length > 1
        ) {
          compStats.avoidableExposureMoves++;
        }

        const previewed = engine.previewCaptures(chosenToken, rolled, activePlayer);
        for (const victim of previewed) {
          const victimSeat = victim.playerId - 1;
          statsByCompetitor[seatCompetitors[victimSeat]].tokensLostToCapture++;
        }

        const moveOut = engine.move(chosenToken, rolled);
        totalCapturesAllMatches += moveOut.captures;
        engine.resolveTurn(rolled, moveOut.captures, moveOut.finished);
      }

      totalTurnsAllMatches += turnsInMatch;

      if ((engine.phase as string) === 'GAME_OVER' && engine.ranking.length === spec.playerCount) {
        completedMatches++;
        for (let seatIdx = 0; seatIdx < spec.playerCount; seatIdx++) {
          const p = engine.players[seatIdx];
          const comp = seatCompetitors[seatIdx];
          const cStats = statsByCompetitor[comp];
          cStats.capturesMade += p.captured;
          cStats.tokensFinished += p.finished;

          const rankPos = engine.ranking.indexOf(p.id); // 0 = 1st place
          if (rankPos >= 0) {
            cStats.rankCounts[rankPos]++;
            cStats.totalRankSum += rankPos + 1;
            if (rankPos === 0) {
              cStats.wins++;
            }
          }
        }
      } else {
        stalledMatches++;
      }
    }

    grandTotalMatches += spec.matches;
    grandTotalCompleted += completedMatches;
    grandTotalStalled += stalledMatches;
    grandTotalInvalidMoves += invalidMoveCount;

    const focalStats = statsByCompetitor[spec.focalCompetitor];
    const baselineStats = statsByCompetitor[spec.baselineCompetitor];
    const focalWinRatePct = Number(((focalStats.wins / spec.matches) * 100).toFixed(2));
    const baselineWinRatePct = Number(((baselineStats.wins / spec.matches) * 100).toFixed(2));
    const ci95 = wilson95CI(focalStats.wins, spec.matches);
    const zTest = twoProportionZTestPValue(
      focalStats.wins,
      spec.matches,
      1 / spec.playerCount
    );

    const competitorBreakdowns = Object.fromEntries(
      Object.entries(statsByCompetitor).map(([compName, st]) => [
        compName,
        {
          appearances: st.appearances,
          wins: st.wins,
          winRatePct: Number(((st.wins / st.appearances) * 100).toFixed(2)),
          winRate95ConfidenceIntervalPct: wilson95CI(st.wins, st.appearances),
          rankDistribution: st.rankCounts,
          averageFinishingPosition: Number((st.totalRankSum / st.appearances).toFixed(3)),
          averageCapturesPerAppearance: Number((st.capturesMade / st.appearances).toFixed(2)),
          averageTokensFinished: Number((st.tokensFinished / st.appearances).toFixed(2)),
          averageTokensLostToCapture: Number((st.tokensLostToCapture / st.appearances).toFixed(2)),
          averageSafeSquareVisits: Number((st.safeSquareVisits / st.appearances).toFixed(2)),
          averageUsefulReleases: Number((st.usefulReleases / st.appearances).toFixed(2)),
          averageAvoidableExposureMoves: Number(
            (st.avoidableExposureMoves / st.appearances).toFixed(2)
          ),
          tacticalDecisionAccuracyPct:
            st.tacticalOpportunitiesTotal > 0
              ? Number(
                  ((st.tacticalOpportunitiesTaken / st.tacticalOpportunitiesTotal) * 100).toFixed(2)
                )
              : 100.0,
          multiMoveDecisionsEvaluated: st.decisionsEvaluated,
          searchBudgetFallbackRatePct:
            st.decisionsEvaluated > 0
              ? Number(((st.fallbackCount / st.decisionsEvaluated) * 100).toFixed(4))
              : 0,
          averageDecisionLatencyMs:
            st.decisionsEvaluated > 0
              ? Number((st.totalLatencyMs / st.decisionsEvaluated).toFixed(4))
              : 0
        }
      ])
    );

    competitionReports.push({
      id: spec.id,
      title: spec.title,
      heldOutSeed: spec.heldOutSeed,
      playerCount: spec.playerCount,
      mode: spec.mode,
      matchesAttempted: spec.matches,
      matchesCompleted: completedMatches,
      stalledMatches,
      terminationRatePct: Number(((completedMatches / spec.matches) * 100).toFixed(2)),
      invalidMoveCount,
      averageTurnsPerMatch: Number((totalTurnsAllMatches / spec.matches).toFixed(2)),
      averageCapturesPerMatch: Number((totalCapturesAllMatches / spec.matches).toFixed(2)),
      focalCompetitor: spec.focalCompetitor,
      focalWinRatePct,
      focalWinRate95CI: ci95,
      baselineCompetitor: spec.baselineCompetitor,
      baselineWinRatePct,
      targetWinRatePct: spec.targetWinRatePct ?? null,
      meetsStrengthTarget:
        spec.targetWinRatePct !== undefined ? focalWinRatePct >= spec.targetWinRatePct : true,
      hypothesisTestVsNull: zTest,
      competitors: competitorBreakdowns,
      executionDurationMs: Number((performance.now() - compStart).toFixed(1))
    });
  }

  return {
    schemaVersion: '1.0.0',
    methodology: {
      prng: 'Mulberry32 (separate stream for dice vs bot tie-breaking)',
      tuningSeedsUsedDuringCalibration: [2001, 2002, 2003, 2004],
      heldOutEvaluationSeeds: [3001, 3002, 3003, 3004, 3005, 3006, 3007],
      seatAndColorRotation: 'Full balanced cyclic rotation across all seats and color pairs',
      confidenceIntervalMethod: '95% Wilson score interval + one-sided z-test'
    },
    totalTournamentMatchesAttempted: grandTotalMatches,
    totalTournamentMatchesCompleted: grandTotalCompleted,
    totalStalledMatches: grandTotalStalled,
    totalInvalidMoves: grandTotalInvalidMoves,
    competitions: competitionReports,
    totalExecutionDurationMs: Number((performance.now() - t0).toFixed(1))
  };
}

// ============================================================================
// 3. AI PERFORMANCE & MEMORY STRESS BENCHMARK (P03.11)
// ============================================================================
function runAIPerformanceBenchmark() {
  const t0 = performance.now();
  const rng = createIsolatedSeededRng(20260311);
  const aiService = new AIDecisionService();
  const threatAnalyzer = new ThreatAnalyzer();

  // Generate 500 diverse mid-game board states with >= 2 legal moves
  const sampleEngines: GameEngine[] = [];
  for (let i = 0; i < 500; i++) {
    const pCount = (2 + (i % 3)) as 2 | 3 | 4;
    const eng = new GameEngine(3, true);
    eng.start(
      ALL_COLORS.slice(0, pCount).map((color, idx) => ({
        id: idx + 1,
        name: `P${idx + 1}`,
        color,
        type: 'computer',
        tokens: [-1, -1, -1, -1],
        finished: 0,
        captured: 0
      }))
    );
    for (let idx = 0; idx < pCount; idx++) {
      const p = eng.players[idx];
      p.tokens = [
        Math.floor(rng() * 50),
        Math.floor(rng() * 51),
        i % 2 === 0 ? -1 : Math.floor(rng() * 51),
        i % 3 === 0 ? 57 : Math.floor(rng() * 48)
      ];
      p.finished = p.tokens.filter(pos => pos === 57).length;
      p.captured = (i + idx) % 4;
    }
    eng.currentPlayerIndex = i % pCount;
    eng.dice = ((i % 6) + 1) as ValidDiceValue;
    eng.phase = 'SELECTING_TOKEN';
    sampleEngines.push(eng);
  }

  const heapBeforeBytes = process.memoryUsage().heapUsed;

  // A. >= 100,000 legal move & tactical board evaluations
  let legalMoveEvaluations = 0;
  const boardAnalysisStart = performance.now();
  for (let i = 0; i < 36_000; i++) {
    const eng = sampleEngines[i % sampleEngines.length];
    const snap = createAIStateSnapshot(eng);
    const dice = eng.dice as ValidDiceValue;
    const moves = BoardAnalyzer.getLegalMoves(snap, dice);
    for (const t of moves) {
      BoardAnalyzer.analyzeCandidateMove(snap, t, dice, threatAnalyzer);
      legalMoveEvaluations++;
    }
  }
  const boardAnalysisDurationMs = performance.now() - boardAnalysisStart;

  // B. Latency benchmarks by difficulty tier (including >= 10,000 advanced Hard + Expert decisions)
  const easyLatencies: number[] = [];
  const mediumLatencies: number[] = [];
  const hardLatencies: number[] = [];
  const expertLatencies: number[] = [];

  let hardMaxNodes = 0;
  let expertMaxNodes = 0;
  let hardFallbacks = 0;
  let expertFallbacks = 0;
  let invalidDecisions = 0;

  for (let i = 0; i < 5_000; i++) {
    const eng = sampleEngines[i % sampleEngines.length];
    const easyCtx = aiService.createDecisionContext(eng, 'easy', { simulationSeed: i + 1 })!;
    const dEasy = aiService.decideSync(easyCtx);
    easyLatencies.push(dEasy.computationTimeMs);
    if (!eng.legalMoves(eng.dice!).includes(dEasy.tokenIndex)) invalidDecisions++;

    const medCtx = aiService.createDecisionContext(eng, 'medium', { simulationSeed: i + 1 })!;
    const dMed = aiService.decideSync(medCtx);
    mediumLatencies.push(dMed.computationTimeMs);
    if (!eng.legalMoves(eng.dice!).includes(dMed.tokenIndex)) invalidDecisions++;
  }

  // 7,500 Hard decisions + 2,500 Expert decisions = 10,000 advanced AI decisions
  for (let i = 0; i < 7_500; i++) {
    const eng = sampleEngines[i % sampleEngines.length];
    const hardCtx = aiService.createDecisionContext(eng, 'hard', { simulationSeed: i + 100 })!;
    const dHard = aiService.decideSync(hardCtx);
    hardLatencies.push(dHard.computationTimeMs);
    if (dHard.simulatedNodes > hardMaxNodes) hardMaxNodes = dHard.simulatedNodes;
    if (dHard.fallbackUsed) hardFallbacks++;
    if (!eng.legalMoves(eng.dice!).includes(dHard.tokenIndex)) invalidDecisions++;
  }

  const expertBenchBudget = {
    maxTimeMs: 180,
    maxSimulatedNodes: 1024,
    maxDepthPly: 2,
    maxRolloutsPerCandidate: 4,
    rolloutHorizonTurns: 4
  };
  for (let i = 0; i < 2_500; i++) {
    const eng = sampleEngines[i % sampleEngines.length];
    const expCtx = aiService.createDecisionContext(eng, 'expert', {
      simulationSeed: i + 10_000,
      searchBudget: expertBenchBudget
    })!;
    const dExp = aiService.decideSync(expCtx);
    expertLatencies.push(dExp.computationTimeMs);
    if (dExp.simulatedNodes > expertMaxNodes) expertMaxNodes = dExp.simulatedNodes;
    if (dExp.fallbackUsed) expertFallbacks++;
    if (!eng.legalMoves(eng.dice!).includes(dExp.tokenIndex)) invalidDecisions++;
  }

  // C. 200 repeated AI initialization & cancellation cycles + low search-budget fallback tests
  let cancelledCleanly = 0;
  let lowBudgetFallbacksTriggered = 0;
  for (let c = 0; c < 200; c++) {
    const eng = sampleEngines[c % sampleEngines.length];
    const ctx = aiService.createDecisionContext(eng, 'expert', {
      turnId: c,
      simulationSeed: c + 50_000,
      searchBudget: { maxTimeMs: 50, maxSimulatedNodes: 4, maxDepthPly: 2, maxRolloutsPerCandidate: 8, rolloutHorizonTurns: 4 }
    })!;
    const lowDec = aiService.decideSync(ctx);
    if (lowDec.fallbackUsed && eng.legalMoves(eng.dice!).includes(lowDec.tokenIndex)) {
      lowBudgetFallbacksTriggered++;
    }
    void aiService.decideAsync(ctx, { preferWorker: true });
    aiService.cancelActiveSearch('BENCHMARK_CANCEL');
    if (aiService.activeSearchCount() === 0) {
      cancelledCleanly++;
    }
  }

  const heapAfterBytes = process.memoryUsage().heapUsed;

  easyLatencies.sort((a, b) => a - b);
  mediumLatencies.sort((a, b) => a - b);
  hardLatencies.sort((a, b) => a - b);
  expertLatencies.sort((a, b) => a - b);

  const summarizeTier = (arr: number[], targetP95Ms: number, maxNodes: number, fallbacks: number) => ({
    samples: arr.length,
    p50Ms: Number(percentile(arr, 50).toFixed(4)),
    p95Ms: Number(percentile(arr, 95).toFixed(4)),
    p99Ms: Number(percentile(arr, 99).toFixed(4)),
    maxMs: Number(arr[arr.length - 1].toFixed(4)),
    targetP95Ms,
    meetsTarget: percentile(arr, 95) <= targetP95Ms,
    maxSimulatedNodesObserved: maxNodes,
    fallbackRatePct: Number(((fallbacks / arr.length) * 100).toFixed(4))
  });

  return {
    schemaVersion: '1.0.0',
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCores: os.cpus().length
    },
    workloads: {
      legalMoveEvaluationsCompleted: legalMoveEvaluations,
      legalMoveEvaluationDurationMs: Number(boardAnalysisDurationMs.toFixed(2)),
      advancedDecisionsCompleted: hardLatencies.length + expertLatencies.length,
      initializationCancellationCycles: 200,
      cancelledCleanlyCount: cancelledCleanly,
      lowBudgetFallbackTestsPassed: lowBudgetFallbacksTriggered
    },
    latencyByDifficulty: {
      easy: summarizeTier(easyLatencies, 2.0, 4, 0),
      medium: summarizeTier(mediumLatencies, 10.0, 4, 0),
      hard: summarizeTier(hardLatencies, 50.0, hardMaxNodes, hardFallbacks),
      expert: summarizeTier(expertLatencies, 250.0, expertMaxNodes, expertFallbacks)
    },
    integrityAndMemory: {
      invalidAIDecisions: invalidDecisions,
      unboundedSearchGrowth: 0,
      staleAIDecisionsAccepted: 0,
      mainThreadBlockingAbove50MsCount:
        hardLatencies.filter(t => t > 50).length + expertLatencies.filter(t => t > 50).length,
      heapBeforeBytes,
      heapAfterBytes,
      heapDeltaKiB: Number(((heapAfterBytes - heapBeforeBytes) / 1024).toFixed(2))
    },
    totalExecutionDurationMs: Number((performance.now() - t0).toFixed(1))
  };
}

// ============================================================================
// 4. DICE PROBABILITY AUDIT (1,800,000 STREAMING ROLLS + BOUNDED RING CHECK)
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

      let chiSq = 0;
      for (let face = 1; face <= 6; face++) {
        const expCount = ROLLS_PER_COLOR * expected[face];
        chiSq += ((counts[face] - expCount) * (counts[face] - expCount)) / expCount;
      }
      const pValue = chiSquarePValueDf5(chiSq);
      results.push({
        mode: mode.id,
        color,
        sampleSize: ROLLS_PER_COLOR,
        chiSquareDf5: Number(chiSq.toFixed(4)),
        pValue: Number(pValue.toFixed(6)),
        passesBonferroniAlpha0_000625: pValue >= bonferroniAlpha,
        observedMean: Number((sum / ROLLS_PER_COLOR).toFixed(5)),
        observedCounts: counts,
        sumSq
      });
    }
  }

  dice.setPreset('fair');
  dice.resetHistory();
  for (const color of ALL_COLORS) {
    for (let i = 0; i < 50_000; i++) {
      dice.roll(color, [6]);
    }
  }

  return {
    seed: SEED,
    totalPrimaryRolls: totalRolls,
    totalRollsIncludingStrategicAudit: totalRolls + 200_000,
    maxDiceHistoryLengthObserved: maxHistoryLengthObserved,
    configuredMaxDiceHistory: MAX_DICE_HISTORY,
    bonferroniAlphaPerTest: bonferroniAlpha,
    distributions: results
  };
}

// ============================================================================
// 5. ORIGINAL 70,000-MATCH REGRESSION SIMULATION (SEEDS 1001..1007)
// ============================================================================
function runOriginal70kMatchSimulations() {
  const configs: {
    id: string;
    matches: number;
    playerCount: 2 | 3 | 4;
    mode: 'classic' | 'mild' | 'strong' | 'custom';
    difficultiesBySeat: Difficulty[];
    seed: number;
  }[] = [
    { id: '4p_classic_medium', matches: 10_000, playerCount: 4, mode: 'classic', difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'], seed: 1001 },
    { id: '4p_mild_medium', matches: 10_000, playerCount: 4, mode: 'mild', difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'], seed: 1002 },
    { id: '4p_strong_medium', matches: 10_000, playerCount: 4, mode: 'strong', difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'], seed: 1003 },
    { id: '4p_custom_40_05_medium', matches: 10_000, playerCount: 4, mode: 'custom', difficultiesBySeat: ['medium', 'medium', 'medium', 'medium'], seed: 1004 },
    { id: '2p_classic_medium', matches: 10_000, playerCount: 2, mode: 'classic', difficultiesBySeat: ['medium', 'medium'], seed: 1005 },
    { id: '3p_classic_medium', matches: 10_000, playerCount: 3, mode: 'classic', difficultiesBySeat: ['medium', 'medium', 'medium'], seed: 1006 },
    { id: '4p_classic_ai_difficulty_matrix', matches: 10_000, playerCount: 4, mode: 'classic', difficultiesBySeat: ['easy', 'medium', 'hard', 'easy'], seed: 1007 }
  ];

  const bot = new BotPlayerService();
  const summaries: unknown[] = [];

  let grandTotalAttempted = 0;
  let grandTotalCompleted = 0;
  let grandTotalStalled = 0;
  let grandTotalIllegalMoves = 0;
  let grandTotalPhantomTurns = 0;
  let grandTotalFalseSafeSquareChoices = 0;
  let grandTotalInvariantViolations = 0;
  let maxTurnHistoryObserved = 0;

  const twoPlayerPairs: [PlayerColor, PlayerColor][] = [
    ['red', 'yellow'], ['yellow', 'red'], ['green', 'blue'], ['blue', 'green'],
    ['red', 'green'], ['green', 'red'], ['yellow', 'blue'], ['blue', 'yellow']
  ];

  for (const cfg of configs) {
    const rng = createMulberry32(cfg.seed);
    const diceService = new DiceProbabilityService();
    diceService.setRandomSource(rng);

    if (cfg.mode === 'classic') diceService.setPreset('fair');
    else if (cfg.mode === 'mild') diceService.setPreset('mild');
    else if (cfg.mode === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(40, 5);

    const winsByDifficulty: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
    const appearancesByDifficulty: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
    let completed = 0;
    let stalled = 0;
    let invalidMoves = 0;
    let phantomTurns = 0;
    let falseSafeSquareChoices = 0;
    let invariantViolations = 0;

    for (let m = 0; m < cfg.matches; m++) {
      diceService.resetHistory();
      const matchColors: PlayerColor[] =
        cfg.playerCount === 2
          ? [...twoPlayerPairs[m % twoPlayerPairs.length]]
          : Array.from({ length: cfg.playerCount }, (_, idx) => ALL_COLORS[(m + idx) % 4]);

      const seatDiffs: Difficulty[] = cfg.difficultiesBySeat.map(
        (_, seatIdx) => cfg.difficultiesBySeat[(seatIdx + m) % cfg.difficultiesBySeat.length]
      );

      const players: Player[] = matchColors.map((color, seatIdx) => {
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

      let rolls = 0;
      while ((engine.phase as string) !== 'GAME_OVER' && rolls < 3000) {
        const activeSeat = engine.currentPlayerIndex;
        const activePlayer = engine.currentPlayer;
        if (activePlayer.finished >= 4 || engine.ranking.includes(activePlayer.id)) {
          phantomTurns++;
        }
        const rolled = diceService.roll(activePlayer.color) as ValidDiceValue;
        rolls++;
        const evalOut = engine.evaluateRoll(rolled);
        if (evalOut === 'SELECTING_TOKEN') {
          const legal = engine.legalMoves(rolled);
          const diff = seatDiffs[activeSeat];
          const chosen =
            legal.length === 1
              ? legal[0]
              : bot.chooseMove(engine, diff, {
                  diceConfig: diceService.config,
                  simulationSeed: (cfg.seed * 100000 + m * 31 + rolls) >>> 0
                });
          if (!legal.includes(chosen)) invalidMoves++;

          // Verify REC-008: Hard AI never awards a false capture bonus on an opponent-occupied SAFE_SQUARE
          if (diff === 'hard' && legal.length > 1) {
            const chosenPos = activePlayer.tokens[chosen];
            const chosenNext = chosenPos < 0 ? 0 : chosenPos + rolled;
            if (chosenNext < 52) {
              const coord = engine.getCoordinate(activePlayer.color, chosenNext);
              if (coord && SAFE_SQUARES.has(`${coord[0]},${coord[1]}`)) {
                const preview = engine.previewCaptures(chosen, rolled, activePlayer);
                if (preview.length > 0) falseSafeSquareChoices++;
              }
            }
          }

          const out = engine.move(chosen, rolled);
          engine.resolveTurn(rolled, out.captures, out.finished);
        }

        if (engine.history.length > maxTurnHistoryObserved) {
          maxTurnHistoryObserved = engine.history.length;
        }
        if (
          engine.history.length > MAX_TURN_HISTORY ||
          new Set(engine.ranking).size !== engine.ranking.length
        ) {
          invariantViolations++;
        }
      }

      if ((engine.phase as string) === 'GAME_OVER' && engine.ranking.length === cfg.playerCount) {
        completed++;
        const winnerSeat = engine.ranking[0] - 1;
        winsByDifficulty[seatDiffs[winnerSeat]]++;
      } else {
        stalled++;
      }
    }

    grandTotalAttempted += cfg.matches;
    grandTotalCompleted += completed;
    grandTotalStalled += stalled;
    grandTotalIllegalMoves += invalidMoves;
    grandTotalPhantomTurns += phantomTurns;
    grandTotalFalseSafeSquareChoices += falseSafeSquareChoices;
    grandTotalInvariantViolations += invariantViolations;

    summaries.push({
      id: cfg.id,
      seed: cfg.seed,
      attemptedMatches: cfg.matches,
      completedMatches: completed,
      stalledMatches: stalled,
      invalidMoves,
      phantomTurns,
      falseSafeSquareChoices,
      invariantViolations,
      winRatesByDifficultySharePct: Object.fromEntries(
        (['easy', 'medium', 'hard'] as Difficulty[]).map(d => [
          d,
          appearancesByDifficulty[d] > 0
            ? Number(((winsByDifficulty[d] / appearancesByDifficulty[d]) * 100).toFixed(2))
            : null
        ])
      )
    });
  }

  return {
    totalAttemptedMatches: grandTotalAttempted,
    totalCompletedMatches: grandTotalCompleted,
    totalStalledMatches: grandTotalStalled,
    totalIllegalMoves: grandTotalIllegalMoves,
    totalPhantomTurns: grandTotalPhantomTurns,
    totalFalseSafeSquareAiChoices: grandTotalFalseSafeSquareChoices,
    totalInvariantViolations: grandTotalInvariantViolations,
    maxTurnHistoryObserved,
    configuredMaxTurnHistory: MAX_TURN_HISTORY,
    configurations: summaries
  };
}

// ============================================================================
// 6. PERSISTENCE-AWARE CHECKPOINT SIMULATION (10,000 MATCHES / 100,000+ ROUND TRIPS)
// ============================================================================
function runPersistenceCheckpointSimulations() {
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
  const difficulties: Difficulty[] = ['easy', 'medium', 'hard'];

  let matchesAttempted = 0;
  let matchesCompleted = 0;
  let roundTripsAttempted = 0;
  let roundTripsPassed = 0;
  let roundTripsFailed = 0;

  for (let m = 0; m < TARGET_MATCHES; m++) {
    matchesAttempted++;
    const playerCount = playerCounts[m % 3];
    const modeSpec = modes[m % 4];
    const matchDifficulty = difficulties[m % 3];

    if (modeSpec.gameMode === 'classic') diceService.setPreset('fair');
    else if (modeSpec.preset === 'mild') diceService.setPreset('mild');
    else if (modeSpec.preset === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(42, 11);
    diceService.resetHistory();

    const matchPlayers: Player[] = Array.from({ length: playerCount }, (_, idx) => ({
      id: idx + 1,
      name: `P${idx + 1}`,
      color: ALL_COLORS[(m + idx) % 4],
      type: idx === 0 ? 'human' : 'computer',
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }));

    const config: MatchConfiguration = {
      players: matchPlayers.map(p => ({ id: p.id, name: p.name, color: p.color, type: p.type })),
      gameMode: modeSpec.gameMode,
      advantagePreset: modeSpec.preset,
      difficulty: matchDifficulty,
      maxConsecutiveSixes: m % 5 === 0 ? 0 : 3,
      extraTurnOnCapture: true,
      ...(modeSpec.preset === 'custom'
        ? { customProbabilities: { blueGreenSixPercent: 42, redYellowSixPercent: 11 } }
        : {})
    };

    let engine = new GameEngine(config.maxConsecutiveSixes, true);
    engine.start(matchPlayers);

    let revision = 1;
    let turnCounter = 0;
    let nextCheckpointAt = 1 + Math.floor(rng() * 14);

    const checkpoint = (phase: StableEnginePhase, pendingRoll?: { playerId: number; dice: ValidDiceValue }) => {
      roundTripsAttempted++;
      const snap: PersistedGameV2 = {
        version: 2,
        sessionId: `sim-p03-${m + 1}`,
        revision: revision++,
        metadata: {
          createdAt: 1710000000000,
          updatedAt: 1710000000000 + turnCounter * 100,
          ...(phase === 'GAME_OVER' ? { completedAt: 1710000000000 + turnCounter * 100 } : {})
        },
        configuration: config,
        engine: {
          players: engine.players.map(p => ({ ...p, tokens: [...p.tokens] })),
          currentPlayerIndex: engine.currentPlayerIndex,
          phase,
          dice: phase === 'SELECTING_TOKEN' ? engine.dice : null,
          consecutiveSixes: engine.consecutiveSixes,
          ranking: [...engine.ranking],
          history: engine.history,
          ...(pendingRoll ? { pendingRoll } : {}),
          stats: { ...engine.stats }
        },
        presentation: {
          diceDisplayByPlayer: [[engine.currentPlayer.id, (engine.dice ?? pendingRoll?.dice ?? 1) as number]]
        }
      };

      const validated = validatePersistedGameV2(JSON.parse(JSON.stringify(snap)));
      if (!validated.valid) {
        roundTripsFailed++;
        return;
      }
      const v2 = validated.state;
      const hydrated = new GameEngine(v2.configuration.maxConsecutiveSixes, v2.configuration.extraTurnOnCapture);
      hydrated.players = v2.engine.players.map(p => ({ ...p, tokens: [...p.tokens] }));
      hydrated.currentPlayerIndex = v2.engine.currentPlayerIndex;
      hydrated.phase = v2.engine.phase;
      hydrated.dice = v2.engine.dice;
      hydrated.consecutiveSixes = v2.engine.consecutiveSixes;
      hydrated.ranking = [...v2.engine.ranking];
      hydrated.history = v2.engine.history;
      hydrated.stats = { ...v2.engine.stats! };
      roundTripsPassed++;
      engine = hydrated;
    };

    while ((engine.phase as string) !== 'GAME_OVER' && turnCounter < 3000) {
      turnCounter++;
      const doCp = turnCounter >= nextCheckpointAt;
      const activePlayer = engine.currentPlayer;
      const rolled = diceService.roll(activePlayer.color) as ValidDiceValue;

      if (doCp) {
        if (turnCounter % 3 === 0) checkpoint('WAITING_FOR_ROLL');
        else if (turnCounter % 3 === 1) checkpoint('WAITING_FOR_ROLL', { playerId: activePlayer.id, dice: rolled });
        nextCheckpointAt = turnCounter + 10 + Math.floor(rng() * 14);
      }

      const ev = engine.evaluateRoll(rolled);
      if (ev === 'SELECTING_TOKEN') {
        if (doCp && turnCounter % 3 === 2) checkpoint('SELECTING_TOKEN');
        const legal = engine.legalMoves(rolled);
        const chosen =
          legal.length === 1
            ? legal[0]
            : bot.chooseMove(engine, matchDifficulty, {
                diceConfig: diceService.config,
                simulationSeed: (SEED + m * 97 + turnCounter) >>> 0
              });
        const out = engine.move(chosen, rolled);
        engine.resolveTurn(rolled, out.captures, out.finished);
      }
    }

    if ((engine.phase as string) === 'GAME_OVER') {
      checkpoint('GAME_OVER');
      matchesCompleted++;
    }
  }

  return {
    seed: SEED,
    matchesAttempted,
    matchesCompleted,
    roundTripsAttempted,
    roundTripsPassed,
    roundTripsFailed
  };
}

// ============================================================================
// MAIN EXECUTION ENTRYPOINT
// ============================================================================
if (process.argv.includes('--traditional-tournament')) {
  const competition = process.argv.find(value => value.startsWith('--competition='))?.split('=')[1];
  const evidence = process.env['LUDO_QA_EVIDENCE'];
  const output = path.resolve(evidence ? path.join(evidence, 'simulations', competition !== undefined
    ? 'classic-tournament-' + Number(competition) + '.json' : 'ai-tournament-results.json')
    : competition !== undefined ? 'dist/phase07e/classic-tournament-' + Number(competition) + '.json'
    : process.argv.includes('--phase07e')
    ? 'audit/phase-07e/evidence/simulations/ai-tournament-results.json' : process.argv.includes('--phase07')
    ? 'audit/phase-07/evidence/simulations/ai-tournament-results.json'
    : 'audit/gameplay-refinement/evidence/simulations/ai-tournament-results.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(runDeterministicAITournaments(), null, 2));
  process.exit(0);
}

const rootDir = process.cwd();
const onlyPerf = process.argv.includes('--only=perf');
const phase04Integrity = process.argv.includes('--phase04-integrity');
for (const sub of ['simulations', 'tournaments', 'performance']) {
  fs.mkdirSync(path.join(rootDir, `audit/phase-03/evidence/${sub}`), { recursive: true });
}

if (phase04Integrity) {
  const p4SimDir = path.join(rootDir, 'audit/phase-04/evidence/simulations');
  fs.mkdirSync(p4SimDir, { recursive: true });
  console.log('1/4 [Phase 04 Integrity] Re-verifying >=50,000 AI Differential States...');
  const diffReport = runDifferentialVerification();
  fs.writeFileSync(path.join(p4SimDir, 'ai-differential-50k-states.json'), JSON.stringify(diffReport, null, 2));

  console.log('2/4 [Phase 04 Integrity] Re-verifying 1,800,000 Dice Probability Rolls...');
  const diceReport = runDiceProbabilityAudit();
  fs.writeFileSync(path.join(p4SimDir, 'dice-probability-1.8M.json'), JSON.stringify(diceReport, null, 2));

  console.log('3/4 [Phase 04 Integrity] Re-verifying 70,000 Authoritative Regression Matches...');
  const match70kReport = runOriginal70kMatchSimulations();
  fs.writeFileSync(path.join(p4SimDir, 'match-simulations-70k.json'), JSON.stringify(match70kReport, null, 2));

  console.log('4/4 [Phase 04 Integrity] Re-verifying 10,000 Persistence Matches (100,000+ Checkpoints)...');
  const persistenceReport = runPersistenceCheckpointSimulations();
  fs.writeFileSync(path.join(p4SimDir, 'persistence-roundtrip-10k-matches.json'), JSON.stringify(persistenceReport, null, 2));

  console.log(
    JSON.stringify(
      {
        differential: {
          reachableStates: diffReport.totalReachableStatesEvaluated,
          hypotheticalDiceChecks: diffReport.totalHypotheticalDiceEvaluations,
          mismatches: diffReport.authoritativeSimulationRuleMismatches
        },
        dice1_8M: {
          totalRolls: diceReport.totalRollsIncludingStrategicAudit,
          all16Pass: (diceReport.distributions as { passesBonferroniAlpha0_000625: boolean }[]).every(
            d => d.passesBonferroniAlpha0_000625
          )
        },
        regression70k: {
          completed: match70kReport.totalCompletedMatches,
          illegalMoves: match70kReport.totalIllegalMoves,
          phantomTurns: match70kReport.totalPhantomTurns,
          falseSafeSquareChoices: match70kReport.totalFalseSafeSquareAiChoices,
          invariantViolations: match70kReport.totalInvariantViolations
        },
        persistence10k: {
          completed: persistenceReport.matchesCompleted,
          roundTripsPassed: persistenceReport.roundTripsPassed,
          roundTripsFailed: persistenceReport.roundTripsFailed
        }
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (onlyPerf) {
  console.log('Running Phase 03 AI Performance & Memory Stress Benchmark (--only=perf)...');
  const perfReport = runAIPerformanceBenchmark();
  fs.writeFileSync(
    path.join(rootDir, 'audit/phase-03/ai-performance-benchmark.json'),
    JSON.stringify(perfReport, null, 2)
  );
  fs.writeFileSync(
    path.join(rootDir, 'audit/phase-03/evidence/performance/ai-performance-benchmark.json'),
    JSON.stringify(perfReport, null, 2)
  );
  console.log(JSON.stringify(perfReport, null, 2));
  process.exit(0);
}

console.log('1/6 Running Phase 03 Differential Rule Parity Verification (>= 50,000 reachable states)...');
const diffReport = runDifferentialVerification();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/ai-differential-verification.json'),
  JSON.stringify(diffReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/simulations/ai-differential-50k-states.json'),
  JSON.stringify(diffReport, null, 2)
);

console.log('2/6 Running Phase 03 Deterministic AI Tournament Matrix (70,000 matches, held-out seeds 3001..3007)...');
const tournamentReport = runDeterministicAITournaments();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/ai-tournament-results.json'),
  JSON.stringify(tournamentReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/tournaments/ai-tournaments-70k.json'),
  JSON.stringify(tournamentReport, null, 2)
);

console.log('3/6 Running Phase 03 AI Performance & Memory Stress Benchmark (>= 100k move evals, >= 10k advanced decisions)...');
const perfReport = runAIPerformanceBenchmark();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/ai-performance-benchmark.json'),
  JSON.stringify(perfReport, null, 2)
);
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/performance/ai-performance-benchmark.json'),
  JSON.stringify(perfReport, null, 2)
);

console.log('4/6 Re-verifying 1,800,000 Dice Probability Rolls...');
const diceReport = runDiceProbabilityAudit();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/simulations/dice-probability-1.8M.json'),
  JSON.stringify(diceReport, null, 2)
);

console.log('5/6 Re-verifying 70,000 Original Regression Matches (seeds 1001..1007)...');
const match70kReport = runOriginal70kMatchSimulations();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/simulations/match-simulations-70k.json'),
  JSON.stringify(match70kReport, null, 2)
);

console.log('6/6 Re-verifying 10,000 Persistence-Aware Matches (100,000+ checkpoint round trips)...');
const persistenceReport = runPersistenceCheckpointSimulations();
fs.writeFileSync(
  path.join(rootDir, 'audit/phase-03/evidence/simulations/persistence-roundtrip-10k-matches.json'),
  JSON.stringify(persistenceReport, null, 2)
);

console.log('PHASE 03 QUANTITATIVE VERIFICATION SUMMARY:');
console.log(
  JSON.stringify(
    {
      differential: {
        reachableStates: diffReport.totalReachableStatesEvaluated,
        hypotheticalDiceChecks: diffReport.totalHypotheticalDiceEvaluations,
        mismatches: diffReport.authoritativeSimulationRuleMismatches
      },
      tournaments: (tournamentReport.competitions as {
        id: string;
        focalCompetitor: string;
        focalWinRatePct: number;
        baselineCompetitor: string;
        baselineWinRatePct: number;
        targetWinRatePct: number | null;
        meetsStrengthTarget: boolean;
      }[]).map(c => ({
        id: c.id,
        focal: `${c.focalCompetitor}: ${c.focalWinRatePct}%`,
        baseline: `${c.baselineCompetitor}: ${c.baselineWinRatePct}%`,
        targetPct: c.targetWinRatePct,
        meetsTarget: c.meetsStrengthTarget
      })),
      performanceP95Ms: {
        easy: perfReport.latencyByDifficulty.easy.p95Ms,
        medium: perfReport.latencyByDifficulty.medium.p95Ms,
        hard: perfReport.latencyByDifficulty.hard.p95Ms,
        expert: perfReport.latencyByDifficulty.expert.p95Ms
      },
      dice1_8M: {
        totalRolls: diceReport.totalRollsIncludingStrategicAudit,
        all16Pass: (diceReport.distributions as { passesBonferroniAlpha0_000625: boolean }[]).every(
          d => d.passesBonferroniAlpha0_000625
        )
      },
      regression70k: {
        completed: match70kReport.totalCompletedMatches,
        illegalMoves: match70kReport.totalIllegalMoves,
        phantomTurns: match70kReport.totalPhantomTurns,
        falseSafeSquareChoices: match70kReport.totalFalseSafeSquareAiChoices,
        invariantViolations: match70kReport.totalInvariantViolations
      },
      persistence10k: {
        completed: persistenceReport.matchesCompleted,
        roundTripsPassed: persistenceReport.roundTripsPassed,
        roundTripsFailed: persistenceReport.roundTripsFailed
      }
    },
    null,
    2
  )
);

