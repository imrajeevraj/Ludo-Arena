import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';

const parallel = process.argv.includes('--phase07e-parallel');
if (parallel) fs.mkdirSync('dist/phase07e', { recursive: true });
const outFile = path.resolve(parallel ? 'dist/phase07e/classic-tournament-parallel.mjs' : 'audit/scripts/.compiled-phase03-simulations.mjs');

await build({
  entryPoints: ['audit/scripts/run-phase03-simulations.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: outFile,
  plugins: [
    {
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
            export class InjectionToken { constructor(desc) { this.desc = desc; } }
            export class DestroyRef { onDestroy() {} }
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
    }
  ]
});

try {
  if (parallel) {
    const started = performance.now();
    const run = promisify(execFile);
    const runs = await Promise.all(Array.from({ length: 7 }, async (_, index) => {
      await run(process.execPath, [outFile, '--traditional-tournament', '--phase07e', '--competition=' + index]);
      const result = JSON.parse(fs.readFileSync('dist/phase07e/classic-tournament-' + index + '.json', 'utf8'));
      assert.equal(result.totalTournamentMatchesAttempted, 10_000);
      console.log('Classic competition', index + 1, 'completed', result.totalTournamentMatchesCompleted, 'matches');
      return result;
    }));
    const sum = key => runs.reduce((total, result) => total + result[key], 0);
    const report = {
      ...runs[0], totalTournamentMatchesAttempted: sum('totalTournamentMatchesAttempted'),
      totalTournamentMatchesCompleted: sum('totalTournamentMatchesCompleted'),
      totalStalledMatches: sum('totalStalledMatches'), totalInvalidMoves: sum('totalInvalidMoves'),
      competitions: runs.flatMap(result => result.competitions),
      totalExecutionDurationMs: Math.round(performance.now() - started)
    };
    fs.writeFileSync('audit/phase-07e/evidence/simulations/ai-tournament-results.json', JSON.stringify(report, null, 2) + '\n');
  } else {
    const stdout = execFileSync(process.execPath, [outFile, ...process.argv.slice(2)], {
      encoding: 'utf8',
      maxBuffer: 100 * 1024 * 1024
    });
    console.log(stdout);
  }
} finally {
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
}
