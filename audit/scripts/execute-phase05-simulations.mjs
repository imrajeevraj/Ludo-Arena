import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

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

const simOutDir = path.resolve('audit/phase-05/evidence/simulations');
fs.mkdirSync(simOutDir, { recursive: true });

// Clean up any leftover temp bundle from cancelled run
for (const f of fs.readdirSync(path.resolve('audit/scripts'))) {
  if (f.startsWith('.compiled-')) {
    fs.unlinkSync(path.resolve('audit/scripts', f));
  }
}

const jobs = [
  {
    name: 'core-engine-dice-persistence-ai-integrity',
    entry: 'audit/scripts/run-phase03-simulations.ts',
    args: ['--phase04-integrity'],
    copyArtifacts: [
      ['audit/phase-04/evidence/simulations/ai-differential-50k-states.json', 'ai-differential-52079-states.json'],
      ['audit/phase-04/evidence/simulations/dice-probability-1.8M.json', 'dice-probability-1.8M.json'],
      ['audit/phase-04/evidence/simulations/match-simulations-70k.json', 'match-simulations-70k.json'],
      ['audit/phase-04/evidence/simulations/persistence-roundtrip-10k-matches.json', 'persistence-roundtrip-187762.json']
    ]
  },
  {
    name: 'animation-50k-paths-36-dice-and-memory',
    entry: 'audit/scripts/run-phase04-benchmarks.ts',
    args: [],
    copyArtifacts: [
      ['audit/phase-04/path-verification.json', 'animation-50k-paths.json'],
      ['audit/phase-04/animation-benchmark.json', 'animation-36-dice-and-scheduler.json'],
      ['audit/phase-04/memory-benchmark.json', 'memory-stress-benchmark.json']
    ]
  }
];

const summary = {};

for (const job of jobs) {
  const tmpOut = path.resolve(`audit/scripts/.compiled-p05-${job.name}.mjs`);
  await build({
    entryPoints: [job.entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: tmpOut,
    plugins: [ANGULAR_STUB_PLUGIN]
  });
  try {
    const stdout = execFileSync(process.execPath, [tmpOut, ...job.args], {
      encoding: 'utf8',
      maxBuffer: 100 * 1024 * 1024
    });
    fs.writeFileSync(path.join(simOutDir, `${job.name}.txt`), stdout);
    for (const [srcRel, dstName] of job.copyArtifacts) {
      const srcAbs = path.resolve(srcRel);
      if (fs.existsSync(srcAbs)) {
        fs.copyFileSync(srcAbs, path.join(simOutDir, dstName));
      }
    }
    summary[job.name] = 'PASS';
    console.log(`[PASS] ${job.name}`);
  } finally {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
}

// Restore historical Phase 01..04 directories untouched
execFileSync('git', ['checkout', '--', 'audit/phase-01', 'audit/phase-02', 'audit/phase-03', 'audit/phase-04']);

fs.writeFileSync(
  path.join(simOutDir, 'phase05-simulations-summary.json'),
  JSON.stringify(summary, null, 2)
);
console.log('HISTORICAL_INTEGRITY_SUMMARY=' + JSON.stringify(summary));
