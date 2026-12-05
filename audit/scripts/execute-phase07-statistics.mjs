import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const qualification = process.argv.includes('--qualification');
const outfile = qualification ? 'dist/phase07-qualification-simulation.mjs' : 'dist/phase07-statistical-simulation.mjs';
await build({
  entryPoints: [qualification ? 'audit/scripts/run-phase07-qualification.ts' : 'audit/scripts/run-phase07-statistics.ts'],
  outfile, platform: 'node', format: 'esm', bundle: true, target: 'node20'
});
execFileSync(process.execPath, ['--expose-gc', outfile], { stdio: 'inherit' });
