// Phase 03 tuning harness: 2P Classic pairwise win rates on the TUNING seed set (2001..2004).
// Held-out evaluation seeds (3001..3007) are used only by run-phase03-simulations.ts.
import { build } from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const outDir = path.resolve('audit/scripts/.tmp-tune');
const stub = {
  name: 'ng-stub',
  setup(b) {
    b.onResolve({ filter: /^@angular\/core$/ }, () => ({ path: 'ng', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents:
        'export const Injectable=()=>t=>t;export const Optional=()=>()=>{};export const Inject=()=>()=>{};export class InjectionToken{};export class DestroyRef{};export const inject=()=>undefined;export function signal(v){const f=()=>v;f.set=n=>{v=n};f.update=u=>{v=u(v)};f.asReadonly=()=>f;return f}export function computed(c){return()=>c()}',
      loader: 'js'
    }));
  }
};
fs.writeFileSync(
  'audit/scripts/.tune-entry.ts',
  `export { BotPlayerService } from '../../src/app/core/services/bot-player.service';
export { GameEngine } from '../../src/app/core/engine/game-engine';
export { DiceProbabilityService } from '../../src/app/core/services/dice.service';
export { registerExpertStrategy } from '../../src/app/core/ai/engine/ai-decision-engine';
export { ExpertStrategy } from '../../src/app/core/ai/strategies/expert.strategy';
export { registerLookaheadProvider } from '../../src/app/core/ai/engine/lookahead-registry';
export { ExpectimaxEngine } from '../../src/app/core/ai/simulation/expectimax-engine';
`
);
await build({
  entryPoints: ['audit/scripts/.tune-entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: path.join(outDir, 'tune.mjs'),
  plugins: [stub]
});
const m = await import(pathToFileURL(path.join(outDir, 'tune.mjs')).href);
m.registerExpertStrategy(new m.ExpertStrategy());
m.registerLookaheadProvider(m.ExpectimaxEngine);

const rng32 = seed => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const origHard = engine => {
  const dice = engine.dice;
  const moves = engine.legalMoves(dice);
  let best = moves[0];
  let bestScore = -1e9;
  for (const t of moves) {
    const p = engine.currentPlayer.tokens[t];
    const next = p < 0 ? 0 : p + dice;
    const sc = next + (next === 57 ? 100 : 0) + engine.previewCaptures(t, dice).length * 60;
    if (sc > bestScore) {
      bestScore = sc;
      best = t;
    }
  }
  return best;
};
const bot = new m.BotPlayerService();
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : undefined;
const n = Number(process.argv[3] || 1000);
const results = {};
const runPair = (a, b, seed) => {
  const t0 = Date.now();
  const dRng = rng32(seed);
  const bRng = rng32(seed ^ 0x5a5a5a5a);
  const dice = new m.DiceProbabilityService();
  dice.setRandomSource(dRng);
  dice.setPreset('fair');
  const pairs = [['red', 'yellow'], ['yellow', 'red'], ['green', 'blue'], ['blue', 'green']];
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const cols = pairs[i % 4];
    const seats = i % 2 === 0 ? [a, b] : [b, a];
    const e = new m.GameEngine(3, true);
    e.start(cols.map((c, k) => ({ id: k + 1, name: 'P' + k, color: c, type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 })));
    let turns = 0;
    while (e.phase !== 'GAME_OVER' && turns < 2000) {
      turns++;
      const r = dice.roll(e.currentPlayer.color);
      if (e.evaluateRoll(r) === 'SELECTING_TOKEN') {
        const legal = e.legalMoves(r);
        const comp = seats[e.currentPlayerIndex];
        let mv = legal[0];
        if (legal.length > 1) {
          mv = comp === 'orig_hard' ? origHard(e) : bot.chooseMove(e, comp, { simulationSeed: Math.floor(bRng() * 1e9) });
        }
        const out = e.move(mv, r);
        e.resolveTurn(r, out.captures, out.finished);
      }
    }
    if (seats[e.ranking[0] - 1] === a) wins++;
  }
  const label = `${a}_vs_${b}`;
  results[label] = { seed, matches: n, winRatePct: Number(((wins / n) * 100).toFixed(2)), ms: Date.now() - t0 };
  console.log(label, results[label].winRatePct + '%', results[label].ms + 'ms');
};
const all = [['medium', 'easy', 2001], ['hard', 'medium', 2002], ['hard', 'orig_hard', 2003], ['expert', 'hard', 2004]];
for (const [a, b, s] of all) if (!only || only === `${a}_vs_${b}`) runPair(a, b, s);
fs.mkdirSync('audit/phase-03/evidence/tournaments', { recursive: true });
fs.writeFileSync('audit/phase-03/evidence/tournaments/tuning-seed-checks.json', JSON.stringify(results, null, 2));
fs.rmSync(outDir, { recursive: true, force: true });
fs.rmSync('audit/scripts/.tune-entry.ts', { force: true });

