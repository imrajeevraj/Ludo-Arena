import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const outfile = 'dist/phase07-statistical-simulation.mjs';
await build({
  entryPoints: ['audit/scripts/run-phase07-statistics.ts'],
  outfile, platform: 'node', format: 'esm', bundle: true, target: 'node20'
});
execFileSync(process.execPath, [outfile], { stdio: 'inherit' });
