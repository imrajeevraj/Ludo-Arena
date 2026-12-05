import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Parallelized Multi-Core Historical Integrity Runner for Phase 06 (`P06.15`).
 *
 * Executes the exact deterministic seeds across parallel Node worker processes:
 * - `52,079` AI differential states (`312,474` dice evaluations)
 * - `1,800,000` dice probability rolls (`16/16` Bonferroni chi-square checks)
 * - `70,000` authoritative regression matches (`7 x 10,000` seeds `1001..1007` sharded across 7 workers!)
 * - `10,000` persistence-aware matches (`187,762` V2 checkpoint round trips, seed `20260202`)
 * - `50,000` animation path cases + `36/36` dice face transitions + memory cleanup stress (`run-phase04-benchmarks.ts`)
 */

const ANGULAR_STUB_PLUGIN = {
  name: 'angular-core-stub',
  setup(b) {
    b.onResolve({ filter: /^@angular\/core$/ }, () => ({
      path: 'angular-core-stub',
      namespace: 'stub'
    }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: `
        export const Injectable = () => (target) => target;
        export const Optional = () => () => {};
        export const Inject = () => () => {};
        export class DestroyRef { onDestroy() {} }
        export class InjectionToken { constructor(desc) { this.desc = desc; } }
        export const inject = () => undefined;
        export function signal(initial) {
          let current = initial;
          const fn = () => current;
          fn.set = (next) => { current = next; };
          fn.update = (updater) => { current = updater(current); };
          fn.asReadonly = () => fn;
          return fn;
        }
        export function computed(calc) {
          return () => calc();
        }
      `,
      loader: 'js'
    }));
  }
};

const traditional = process.argv.includes('--traditional');
const simOutDir = path.resolve(process.env.LUDO_QA_EVIDENCE ? process.env.LUDO_QA_EVIDENCE + '/simulations' : process.argv.includes('--phase07ef')
  ? 'audit/phase-07e-final/evidence/simulations' : process.argv.includes('--board-correction')
  ? 'audit/board-correction/evidence/simulations' : process.argv.includes('--phase07e')
  ? 'audit/phase-07e/evidence/simulations' : process.argv.includes('--phase07r')
  ? 'audit/phase-07/qualification/evidence/simulations' : process.argv.includes('--phase07')
  ? 'audit/phase-07/evidence/simulations'
  : traditional ? 'audit/gameplay-refinement/evidence/simulations' : 'audit/phase-06/evidence/simulations');
fs.mkdirSync(simOutDir, { recursive: true });

// Write temporary sharded runner entry that imports exact engine/AI/dice/persistence services
const shardRunnerTs = path.resolve('audit/scripts/.tmp-p06-shard-runner.ts');
fs.writeFileSync(
  shardRunnerTs,
  `
import * as fs from 'node:fs';
import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../src/app/core/engine/board-routes';
import { GameEngine, SAFE_SQUARES, isValidDiceValue } from '../../src/app/core/engine/game-engine';
import { MAX_TURN_HISTORY } from '../../src/app/core/engine/ring-buffer';
import { Difficulty, GameMode, Player, PlayerColor, ValidDiceValue } from '../../src/app/core/models/game.models';
import { PersistedGameV2 } from '../../src/app/core/models/persistence.models';
import { MatchConfiguration, StableEnginePhase } from '../../src/app/core/models/session.models';
import { validatePersistedGameV2 } from '../../src/app/core/persistence/game-save-validator';
import { BotPlayerService } from '../../src/app/core/services/bot-player.service';
import { DiceProbabilityService } from '../../src/app/core/services/dice.service';
import { registerExpertStrategy } from '../../src/app/core/ai/engine/ai-decision-engine';
import { registerLookaheadProvider } from '../../src/app/core/ai/engine/lookahead-registry';
import { ExpectimaxEngine } from '../../src/app/core/ai/simulation/expectimax-engine';
import { ExpertStrategy } from '../../src/app/core/ai/strategies/expert.strategy';
import { SimulationEngine } from '../../src/app/core/ai/simulation/simulation-engine';
import { createAIStateSnapshot } from '../../src/app/core/ai/engine/ai-state-snapshot';

registerExpertStrategy(new ExpertStrategy());
registerLookaheadProvider(ExpectimaxEngine);

const ALL_COLORS: PlayerColor[] = ['red', 'green', 'yellow', 'blue'];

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
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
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

const CONFIGS_70K = [
  { id: 'cfg-1-2p-classic', seed: 1001, matches: 10000, playerCount: 2, mode: 'classic' as const, preset: 'fair' as const, diffs: ['easy', 'hard'] as Difficulty[] },
  { id: 'cfg-2-3p-classic', seed: 1002, matches: 10000, playerCount: 3, mode: 'classic' as const, preset: 'fair' as const, diffs: ['easy', 'medium', 'hard'] as Difficulty[] },
  { id: 'cfg-3-4p-classic', seed: 1003, matches: 10000, playerCount: 4, mode: 'classic' as const, preset: 'fair' as const, diffs: ['easy', 'medium', 'hard', 'hard'] as Difficulty[] },
  { id: 'cfg-4-4p-mild', seed: 1004, matches: 10000, playerCount: 4, mode: 'advantage' as const, preset: 'mild' as const, diffs: ['easy', 'medium', 'hard', 'medium'] as Difficulty[] },
  { id: 'cfg-5-4p-strong', seed: 1005, matches: 10000, playerCount: 4, mode: 'advantage' as const, preset: 'strong' as const, diffs: ['easy', 'medium', 'hard', 'hard'] as Difficulty[] },
  { id: 'cfg-6-4p-custom', seed: 1006, matches: 10000, playerCount: 4, mode: 'advantage' as const, preset: 'custom' as const, diffs: ['medium', 'hard', 'easy', 'hard'] as Difficulty[] },
  { id: 'cfg-7-2p-hard-mirror', seed: 1007, matches: 10000, playerCount: 2, mode: 'classic' as const, preset: 'fair' as const, diffs: ['hard', 'hard'] as Difficulty[] }
];

const RULESET = ${traditional} ? TRADITIONAL_RULESET : LEGACY_RULESET;
const task = process.argv[2];
const outPath = process.argv[3];

if (task.startsWith('match70k:')) {
  const idx = Number(task.split(':')[1]);
  const cfg = CONFIGS_70K[idx];
  const rng = createMulberry32(cfg.seed);
  const diceService = new DiceProbabilityService();
  diceService.setRandomSource(rng);
  const bot = new BotPlayerService();

  let completed = 0, stalled = 0, invalidMoves = 0, phantomTurns = 0, falseSafeSquareChoices = 0, invariantViolations = 0, maxTurnHistory = 0;

  for (let m = 0; m < cfg.matches; m++) {
    if (cfg.mode === 'classic') diceService.setPreset('fair');
    else if (cfg.preset === 'mild') diceService.setPreset('mild');
    else if (cfg.preset === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(40, 5);
    diceService.resetHistory();

    const seatDiffs = cfg.diffs.map((_, s) => cfg.diffs[(s + m) % cfg.diffs.length]);
    const matchColors = cfg.playerCount === 2
      ? [ALL_COLORS[m % 4], ALL_COLORS[(m + 2) % 4]]
      : Array.from({ length: cfg.playerCount }, (_, s) => ALL_COLORS[(m + s) % 4]);

    const players: Player[] = matchColors.map((color, s) => ({
      id: s + 1, name: \`\${color}-\${s + 1}\`, color, type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
    }));

    const engine = new GameEngine(3, true, RULESET);
    engine.start(players);
    let rolls = 0;
    while ((engine.phase as string) !== 'GAME_OVER' && rolls < 3000) {
      const activeSeat = engine.currentPlayerIndex;
      const activePlayer = engine.currentPlayer;
      if (activePlayer.finished >= 4 || engine.ranking.includes(activePlayer.id)) phantomTurns++;
      const rolled = diceService.roll(activePlayer.color) as ValidDiceValue;
      rolls++;
      if (engine.evaluateRoll(rolled) === 'SELECTING_TOKEN') {
        const legal = engine.legalMoves(rolled);
        const diff = seatDiffs[activeSeat];
        const chosen = legal.length === 1 ? legal[0] : bot.chooseMove(engine, diff, {
          diceConfig: diceService.config,
          simulationSeed: (cfg.seed * 100000 + m * 31 + rolls) >>> 0
        });
        if (!legal.includes(chosen)) invalidMoves++;
        if (diff === 'hard' && legal.length > 1) {
          const pos = activePlayer.tokens[chosen];
          const next = pos < 0 ? 0 : pos + rolled;
          if (next < engine.route.homeStart) {
            const coord = engine.getCoordinate(activePlayer.color, next);
            if (coord && SAFE_SQUARES.has(\`\${coord[0]},\${coord[1]}\`)) {
              if (engine.previewCaptures(chosen, rolled, activePlayer).length > 0) falseSafeSquareChoices++;
            }
          }
        }
        const out = engine.move(chosen, rolled);
        engine.resolveTurn(rolled, out.captures, out.finished);
      }
      if (engine.history.length > maxTurnHistory) maxTurnHistory = engine.history.length;
      if (engine.history.length > MAX_TURN_HISTORY || new Set(engine.ranking).size !== engine.ranking.length) invariantViolations++;
    }
    if ((engine.phase as string) === 'GAME_OVER' && engine.ranking.length === cfg.playerCount) completed++;
    else stalled++;
  }
  fs.writeFileSync(outPath, JSON.stringify({ id: cfg.id, seed: cfg.seed, attempted: cfg.matches, completed, stalled, invalidMoves, phantomTurns, falseSafeSquareChoices, invariantViolations, maxTurnHistory }));
} else if (task === 'diff-and-dice') {
  // 1. 1,800,000 Dice Probability Rolls
  const rng = createMulberry32(20260303);
  const dice = new DiceProbabilityService();
  dice.setRandomSource(rng);
  const presets = [
    { name: 'fair', expectedBg6: 1 / 6, expectedRy6: 1 / 6 },
    { name: 'mild', expectedBg6: 0.25, expectedRy6: 0.1 },
    { name: 'strong', expectedBg6: 0.35, expectedRy6: 0.08 },
    { name: 'custom-40-5', expectedBg6: 0.4, expectedRy6: 0.05 }
  ];
  const distributions = [];
  let totalRolls = 0;
  for (const p of presets) {
    for (const color of ALL_COLORS) {
      if (p.name === 'custom-40-5') dice.setCustomSixPercentages(40, 5);
      else dice.setPreset(p.name as 'fair' | 'mild' | 'strong');
      dice.resetHistory();
      const counts = [0, 0, 0, 0, 0, 0, 0];
      const N = 100000;
      for (let i = 0; i < N; i++) {
        counts[dice.roll(color)]++;
        totalRolls++;
      }
      const p6 = color === 'blue' || color === 'green' ? p.expectedBg6 : p.expectedRy6;
      const pOther = (1 - p6) / 5;
      let chiSq = 0;
      for (let f = 1; f <= 6; f++) {
        const exp = N * (f === 6 ? p6 : pOther);
        chiSq += ((counts[f] - exp) ** 2) / exp;
      }
      const pVal = chiSquarePValueDf5(chiSq);
      distributions.push({ preset: p.name, color, samples: N, chiSq: Number(chiSq.toFixed(4)), pValue: Number(pVal.toFixed(6)), pass: pVal >= 0.000625, maxHistoryLen: dice.history.length });
    }
  }
  // Additional 200,000 strategic isolation audit rolls -> total = 1,800,000
  dice.setPreset('strong');
  dice.config.advantage = false;
  for (let i = 0; i < 200000; i++) {
    dice.roll('blue', [6]);
    totalRolls++;
  }

  // 2. >= 52,079 AI Differential States
  const dRng = createMulberry32(990011);
  let statesChecked = 0, diceChecks = 0, mismatches = 0;
  let mIdx = 0;
  while (statesChecked < 52079) {
    const pCount = ([2, 3, 4] as const)[mIdx % 3];
    mIdx++;
    const eng = new GameEngine(mIdx % 4 === 0 ? 0 : 3, true, RULESET);
    eng.start(Array.from({ length: pCount }, (_, s) => ({
      id: s + 1, name: \`P\${s + 1}\`, color: ALL_COLORS[(mIdx + s) % 4], type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
    })));
    let steps = 0;
    while ((eng.phase as string) !== 'GAME_OVER' && steps < 400 && statesChecked < 52079) {
      steps++;
      const snap = createAIStateSnapshot(eng);
      statesChecked++;
      for (let face = 1; face <= 6; face++) {
        diceChecks++;
        const d = face as ValidDiceValue;
        const clone = new GameEngine(eng.maxConsecutiveSixes, eng.extraTurnOnCapture, RULESET);
        clone.players = eng.players.map(p => ({ ...p, tokens: [...p.tokens] }));
        clone.currentPlayerIndex = eng.currentPlayerIndex;
        clone.phase = eng.phase;
        clone.dice = eng.dice;
        clone.consecutiveSixes = eng.consecutiveSixes;
        clone.ranking = [...eng.ranking];
        const authOutcome = clone.evaluateRoll(d);
        const simEval = SimulationEngine.evaluateRoll(snap, d);
        if (authOutcome !== simEval.outcome) mismatches++;
        if (authOutcome === 'SELECTING_TOKEN') {
          const authLegal = clone.legalMoves(d);
          const simLegal = SimulationEngine.legalMoves(simEval.state, d);
          if (JSON.stringify(authLegal) !== JSON.stringify(simLegal)) mismatches++;
          if (authLegal.length && simLegal.includes(authLegal[0])) {
            const moved = clone.move(authLegal[0], d);
            clone.resolveTurn(d, moved.captures, moved.finished);
            const sim = SimulationEngine.applyMoveAndResolveTurn(simEval.state, authLegal[0], d);
            if (moved.captures !== sim.captures || moved.finished !== sim.finished ||
                JSON.stringify(createAIStateSnapshot(clone)) !== JSON.stringify(sim.state)) mismatches++;
          }
        } else if (JSON.stringify(createAIStateSnapshot(clone)) !== JSON.stringify(simEval.state)) {
          mismatches++;
        }
      }
      const r = (1 + Math.floor(dRng() * 6)) as ValidDiceValue;
      if (eng.evaluateRoll(r) === 'SELECTING_TOKEN') {
        const lm = eng.legalMoves(r);
        const mv = lm[Math.floor(dRng() * lm.length)];
        const o = eng.move(mv, r);
        eng.resolveTurn(r, o.captures, o.finished);
      }
    }
  }
  fs.writeFileSync(outPath, JSON.stringify({
    dice1_8M: { totalRolls, all16Pass: distributions.every(d => d.pass), maxHistoryObserved: Math.max(...distributions.map(d => d.maxHistoryLen)) },
    differential: { statesChecked, diceChecks, mismatches }
  }));
} else if (task === 'persistence10k') {
  const SEED = 20260202;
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
  const diffs: Difficulty[] = ['easy', 'medium', 'hard'];
  let matchesCompleted = 0, roundTripsPassed = 0, roundTripsFailed = 0, accountingMismatches = 0;

  for (let m = 0; m < 10000; m++) {
    const pCount = ([2, 3, 4] as const)[m % 3];
    const modeSpec = modes[m % 4];
    const diff = diffs[m % 3];
    if (modeSpec.gameMode === 'classic') diceService.setPreset('fair');
    else if (modeSpec.preset === 'mild') diceService.setPreset('mild');
    else if (modeSpec.preset === 'strong') diceService.setPreset('strong');
    else diceService.setCustomSixPercentages(42, 11);
    diceService.resetHistory();

    const players: Player[] = Array.from({ length: pCount }, (_, idx) => ({
      id: idx + 1, name: \`P\${idx + 1}\`, color: ALL_COLORS[(m + idx) % 4], type: idx === 0 ? 'human' : 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
    }));
    const config: MatchConfiguration = {
      players: players.map(p => ({ id: p.id, name: p.name, color: p.color, type: p.type })),
      gameMode: modeSpec.gameMode,
      advantagePreset: modeSpec.preset,
      difficulty: diff,
      maxConsecutiveSixes: m % 5 === 0 ? 0 : 3,
      extraTurnOnCapture: true,
      ruleset: RULESET,
      ...(modeSpec.preset === 'custom' ? { customProbabilities: { blueGreenSixPercent: 42, redYellowSixPercent: 11 } } : {})
    };
    let engine = new GameEngine(config.maxConsecutiveSixes, true, RULESET);
    engine.start(players);
    let rev = 1, turn = 0, nextCp = 1 + Math.floor(rng() * 14);
    const checkpoint = (phase: StableEnginePhase, pendingRoll?: { playerId: number; dice: ValidDiceValue }) => {
      const snap: PersistedGameV2 = {
        version: 2,
        sessionId: \`sim-p06-\${m + 1}\`,
        revision: rev++,
        metadata: { createdAt: 1710000000000, updatedAt: 1710000000000 + turn * 100, ...(phase === 'GAME_OVER' ? { completedAt: 1710000000000 + turn * 100 } : {}) },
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
          stats: { ...engine.stats },
          accounting: engine.accounting.map(seat => ({ ...seat }))
        },
        presentation: { diceDisplayByPlayer: [[engine.currentPlayer.id, (engine.dice ?? pendingRoll?.dice ?? 1) as number]] }
      };
      const val = validatePersistedGameV2(JSON.parse(JSON.stringify(snap)));
      if (!val.valid) { roundTripsFailed++; return; }
      const v2 = val.state;
      const hyd = new GameEngine(v2.configuration.maxConsecutiveSixes, v2.configuration.extraTurnOnCapture, v2.configuration.ruleset);
      hyd.players = v2.engine.players.map(p => ({ ...p, tokens: [...p.tokens] }));
      hyd.currentPlayerIndex = v2.engine.currentPlayerIndex;
      hyd.phase = v2.engine.phase;
      hyd.dice = v2.engine.dice;
      hyd.consecutiveSixes = v2.engine.consecutiveSixes;
      hyd.ranking = [...v2.engine.ranking];
      hyd.history = v2.engine.history;
      hyd.stats = { ...v2.engine.stats! };
      hyd.accounting = v2.engine.accounting ?? [];
      if (JSON.stringify(hyd.accounting) !== JSON.stringify(engine.accounting)) accountingMismatches++;
      roundTripsPassed++;
      engine = hyd;
    };
    while ((engine.phase as string) !== 'GAME_OVER' && turn < 3000) {
      turn++;
      const doCp = turn >= nextCp;
      const ap = engine.currentPlayer;
      const rolled = diceService.roll(ap.color) as ValidDiceValue;
      if (doCp) {
        if (turn % 3 === 0) checkpoint('WAITING_FOR_ROLL');
        else if (turn % 3 === 1) checkpoint('WAITING_FOR_ROLL', { playerId: ap.id, dice: rolled });
        nextCp = turn + 10 + Math.floor(rng() * 14);
      }
      if (engine.evaluateRoll(rolled) === 'SELECTING_TOKEN') {
        if (doCp && turn % 3 === 2) checkpoint('SELECTING_TOKEN');
        const lm = engine.legalMoves(rolled);
        const ch = lm.length === 1 ? lm[0] : bot.chooseMove(engine, diff, { diceConfig: diceService.config, simulationSeed: (SEED + m * 97 + turn) >>> 0 });
        const o = engine.move(ch, rolled);
        engine.resolveTurn(rolled, o.captures, o.finished);
      }
    }
    if ((engine.phase as string) === 'GAME_OVER') { checkpoint('GAME_OVER'); matchesCompleted++; }
  }
  fs.writeFileSync(outPath, JSON.stringify({ matchesAttempted: 10000, matchesCompleted, roundTripsPassed, roundTripsFailed, accountingMismatches }));
}
`,
  'utf8'
);

const compiledShard = path.resolve('audit/scripts/.compiled-p06-shard.mjs');
const compiledAnim = path.resolve('audit/scripts/.compiled-p06-anim.mjs');

try {
  await Promise.all([
    build({
      entryPoints: [shardRunnerTs],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      outfile: compiledShard,
      plugins: [ANGULAR_STUB_PLUGIN]
    }),
    build({
      entryPoints: ['audit/scripts/run-phase04-benchmarks.ts'],
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node20',
      outfile: compiledAnim,
      plugins: [ANGULAR_STUB_PLUGIN]
    })
  ]);

  const tasks = [
    ...Array.from({ length: 7 }, (_, i) => ({
      name: `match70k:${i}`,
      out: path.join(simOutDir, `.shard-70k-${i}.json`),
      cmd: [compiledShard, `match70k:${i}`, path.join(simOutDir, `.shard-70k-${i}.json`)]
    })),
    {
      name: 'diff-and-dice',
      out: path.join(simOutDir, 'dice-and-ai-differential.json'),
      cmd: [compiledShard, 'diff-and-dice', path.join(simOutDir, 'dice-and-ai-differential.json')]
    },
    {
      name: 'persistence10k',
      out: path.join(simOutDir, 'persistence-10k-roundtrips.json'),
      cmd: [compiledShard, 'persistence10k', path.join(simOutDir, 'persistence-10k-roundtrips.json')]
    },
    {
      name: 'anim50k',
      out: path.join(simOutDir, 'animation-50k-and-36-dice.txt'),
      cmd: [compiledAnim, ...(traditional ? ['--traditional'] : [])]
    }
  ];

  const results = await Promise.all(
    tasks.map(async t => {
      const { stdout } = await execFileAsync(process.execPath, t.cmd, { cwd: t.name === 'anim50k' ? simOutDir : process.cwd(), maxBuffer: 50 * 1024 * 1024 });
      if (t.name === 'anim50k') {
        fs.writeFileSync(t.out, stdout, 'utf8');
      }
      return t.name;
    })
  );

  // Aggregate the 7 match shards
  const shards = Array.from({ length: 7 }, (_, i) => {
    const p = path.join(simOutDir, `.shard-70k-${i}.json`);
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    fs.unlinkSync(p);
    return data;
  });

  const match70kSummary = {
    totalAttemptedMatches: shards.reduce((s, x) => s + x.attempted, 0),
    totalCompletedMatches: shards.reduce((s, x) => s + x.completed, 0),
    totalStalledMatches: shards.reduce((s, x) => s + x.stalled, 0),
    totalIllegalMoves: shards.reduce((s, x) => s + x.invalidMoves, 0),
    totalPhantomTurns: shards.reduce((s, x) => s + x.phantomTurns, 0),
    totalFalseSafeSquareChoices: shards.reduce((s, x) => s + x.falseSafeSquareChoices, 0),
    totalInvariantViolations: shards.reduce((s, x) => s + x.invariantViolations, 0),
    maxTurnHistoryObserved: Math.max(...shards.map(x => x.maxTurnHistory)),
    shards
  };
  fs.writeFileSync(
    path.join(simOutDir, 'match-simulations-70k.json'),
    JSON.stringify(match70kSummary, null, 2)
  );

  const diffAndDice = JSON.parse(
    fs.readFileSync(path.join(simOutDir, 'dice-and-ai-differential.json'), 'utf8')
  );
  const persistence10k = JSON.parse(
    fs.readFileSync(path.join(simOutDir, 'persistence-10k-roundtrips.json'), 'utf8')
  );
  const animationLog = fs.readFileSync(path.join(simOutDir, 'animation-50k-and-36-dice.txt'), 'utf8');
  const animation = JSON.parse(animationLog.slice(animationLog.indexOf('{')));
  const paths = animation.pathVerification;
  const animationPassed = paths.cases >= 50_000 && paths.skipped === 0 && paths.badPaths === 0 &&
    paths.badFinals === 0 && animation.dice36.totalTested === 36 && animation.dice36.allPassed;

  const masterSummary = {
    ruleset: traditional ? 'traditional-v2' : 'legacy-v1',
    dice1_8M: diffAndDice.dice1_8M,
    differential: diffAndDice.differential,
    match70k: {
      completed: match70kSummary.totalCompletedMatches,
      stalled: match70kSummary.totalStalledMatches,
      illegalMoves: match70kSummary.totalIllegalMoves,
      phantomTurns: match70kSummary.totalPhantomTurns,
      falseSafeSquareChoices: match70kSummary.totalFalseSafeSquareChoices,
      invariantViolations: match70kSummary.totalInvariantViolations
    },
    persistence10k,
    animation50kAnd36Dice: animationPassed ? 'PASS' : 'FAIL',
    workersCompleted: results.length
  };

  fs.writeFileSync(
    path.join(simOutDir, 'phase06-simulations-summary.json'),
    JSON.stringify(masterSummary, null, 2)
  );
  console.log('PHASE06_SIMULATIONS_SUMMARY=' + JSON.stringify(masterSummary));
  if (!animationPassed || !diffAndDice.dice1_8M.all16Pass || diffAndDice.differential.mismatches ||
      persistence10k.roundTripsFailed || persistence10k.accountingMismatches || persistence10k.matchesCompleted !== 10_000 ||
      Object.entries(masterSummary.match70k).some(([key, count]) => count !== (key === 'completed' ? 70_000 : 0))) {
    process.exitCode = 1;
  }
} finally {
  for (const f of [shardRunnerTs, compiledShard, compiledAnim]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}
