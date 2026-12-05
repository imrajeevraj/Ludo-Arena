import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('dist/phase07e', { recursive: true });
const output = 'dist/phase07e/expanded-arena-runner.mjs';
await build({
  entryPoints: ['audit/scripts/run-phase07e-arenas.ts'], outfile: output,
  bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node20',
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } }
});
const countOption = process.argv[3];
for (const count of countOption && !countOption.startsWith('--') ? [countOption] : ['6', '8']) {
  const flags = process.argv.slice(3).filter(arg => arg.startsWith('--'));
  const worker = spawn(process.execPath, [output, count, process.argv[2] ?? '20000', ...flags], { stdio: 'inherit' });
  const code = await new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('exit', resolve);
  });
  if (code !== 0) process.exit(code ?? 1);
}
