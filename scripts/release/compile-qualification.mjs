import { build } from 'esbuild';

await build({
  entryPoints: {
    arenas: 'audit/scripts/run-phase07e-arenas.ts',
    tournaments: 'audit/scripts/run-phase03-simulations.ts',
    integrity: 'scripts/security/verify-data-integrity.ts'
  },
  outdir: 'dist/phase09-qualification',
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  external: ['@angular/core']
});
