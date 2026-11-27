import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const outFile = path.resolve('audit/scripts/.compiled-phase03-simulations.mjs');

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
  const stdout = execFileSync(process.execPath, [outFile, ...process.argv.slice(2)], {
    encoding: 'utf8',
    maxBuffer: 100 * 1024 * 1024
  });
  console.log(stdout);
} finally {
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
}
