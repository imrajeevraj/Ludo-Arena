import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const outFile = path.resolve('audit/scripts/.compiled-phase01-simulations.mjs');

await build({
  entryPoints: ['audit/scripts/run-phase01-simulations.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: outFile,
  plugins: [
    {
      name: 'angular-core-stub',
      setup(b) {
        b.onResolve({ filter: /^@angular\/core$/ }, () => ({ path: 'angular-core-stub', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: 'export const Injectable = () => (target) => target;',
          loader: 'js'
        }));
      }
    }
  ]
});

try {
  const stdout = execFileSync(process.execPath, [outFile], { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  console.log(stdout);
} finally {
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
}
