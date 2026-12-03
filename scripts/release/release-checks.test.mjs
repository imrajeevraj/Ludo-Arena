import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateCoverage, parseInitialBundleBytes, verifyVersionMetadata } from './release-checks.mjs';

const coverage = (statements, branches, functions, lines) => Object.fromEntries(Object.entries({ statements, branches, functions, lines })
  .map(([name, covered]) => [name, { covered, total: 100 }]));

test('the release gate preserves both threshold tiers and validates numerator and denominator', () => {
  assert.deepEqual(evaluateCoverage(coverage(92, 88, 90, 94)).passed, { historical: true, release: false });
  assert.deepEqual(evaluateCoverage(coverage(94, 90, 94, 95)).passed, { historical: true, release: true });
  assert.equal(evaluateCoverage(coverage(94, 89, 94, 95)).passed.release, false);
  assert.throws(() => evaluateCoverage(coverage(110, 90, 94, 95)), /Invalid coverage/);
});

test('the initial budget uses raw decimal bytes', () => {
  assert.equal(parseInitialBundleBytes('Initial total | 493.13 kB | 130.83 kB'), 493130);
  assert.equal(parseInitialBundleBytes('Initial total | 1.1 MB'), 1100000);
  assert.throws(() => parseInitialBundleBytes('Lazy chunks 23 kB'), /initial bundle/);
});

test('the same prerelease version is required on both edition manifests', () => {
  const version = '1.0.0-beta.1';
  const options = { version, app: `appVersion = '${version}'`, gradle: `def name = "${version}"`,
    workers: [{ appData: { edition: 'personal', version } }, { appData: { edition: 'commercial', version } }] };
  assert.doesNotThrow(() => verifyVersionMetadata(options));
  assert.throws(() => verifyVersionMetadata({ ...options, workers: [...options.workers].reverse() }));
  assert.throws(() => verifyVersionMetadata({ ...options, version: '1.0.0' }));
});
