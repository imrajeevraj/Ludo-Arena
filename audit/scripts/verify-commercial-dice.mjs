import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/app/core/services/dice.service.ts'],
  write: false, bundle: true, format: 'esm', platform: 'node',
  plugins: [{
    name: 'commercial-dice-test',
    setup(builder) {
      builder.onResolve({ filter: /^\.\.\/\.\.\/edition$/ }, () => ({
        path: path.resolve('src/app/edition.commercial.ts')
      }));
      builder.onResolve({ filter: /^@angular\/core$/ }, () => ({ path: 'angular-core', namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const Injectable = () => x => x;' }));
    }
  }]
});
const source = Buffer.from(outputFiles[0].text).toString('base64');
const { DiceProbabilityService } = await import('data:text/javascript;base64,' + source);
const dice = new DiceProbabilityService();
const attempts = [
  () => dice.setPreset('mild'),
  () => dice.setPreset('strong'),
  () => dice.setCustomSixPercentages(99, 1, 1),
  () => dice.setCustom({ 6: 1 }, { 1: 1 }, 1),
  () => { dice.config = { name: 'custom', advantage: true, smartBoost: 1, blueGreen: { 6: 1 }, redYellow: { 1: 1 } }; }
];
const faces = [1, 2, 3, 4, 5, 6];
const final = process.argv.includes('--phase07ef');
const expanded = final || process.argv.includes('--phase07e');
const colors = ['red', 'green', 'yellow', 'blue', ...(expanded ? ['purple', 'orange', 'pink', 'teal'] : [])];
let observations = 0;
for (const attempt of attempts) {
  attempt();
  assert.equal(dice.config.name, 'fair');
  assert.equal(dice.config.advantage, false);
  assert.deepEqual(Object.values(dice.config.blueGreen), faces.map(() => 1 / 6));
  assert.deepEqual(Object.values(dice.config.redYellow), faces.map(() => 1 / 6));
  for (const [board, boardColors] of [
    ['classic-square', colors.slice(0, 4)],
    ...(expanded ? [['hexagonal-arena', colors.slice(0, 6)], ['octagonal-arena', colors]] : [])
  ]) {
    for (const color of boardColors) {
      for (const face of faces) {
        dice.setRandomSource(() => (face - 0.5) / 6);
        assert.equal(dice.roll(color, [6], board), face);
        dice.releaseLock();
        observations++;
      }
    }
  }
}
const testEvidence = (process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-07e-final/evidence') + '/tests';
if (final) mkdirSync(testEvidence, { recursive: true });
writeFileSync(final ? testEvidence + '/commercial-dice.json' : expanded ? 'audit/phase-07e/evidence/tests/commercial-dice.json'
  : 'audit/gameplay-refinement/evidence/tests/commercial-dice.json',
  JSON.stringify({ colors, faces, attempts: attempts.length, observations, probabilityPerFace: 1 / 6 }, null, 2) + '\n');
