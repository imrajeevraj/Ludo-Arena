import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const editions = ['personal', 'commercial'];
export const coverageRules = Object.freeze({
  historical: { statements: 92, branches: 88, functions: 90, lines: 94 },
  release: { statements: 94, branches: 90, functions: 94, lines: 95 }
});

export function evaluateCoverage(total) {
  const measured = Object.fromEntries(Object.keys(coverageRules.release).map(metric => {
    const row = total?.[metric];
    assert.ok(row && Number.isInteger(row.total) && Number.isInteger(row.covered) &&
      row.total > 0 && row.covered >= 0 && row.covered <= row.total, `Invalid coverage data for ${metric}`);
    return [metric, 100 * row.covered / row.total];
  }));
  return { measured, thresholds: coverageRules, passed: Object.fromEntries(Object.entries(coverageRules).map(([tier, rules]) => [
    tier, Object.entries(rules).every(([metric, minimum]) => measured[metric] >= minimum)
  ])) };
}

export function parseInitialBundleBytes(log) {
  const row = log.match(/Initial total\s*\|\s*([\d.]+)\s*(bytes|kB|MB)\b/);
  assert.ok(row, 'Angular build output does not include an initial bundle total');
  return Math.round(Number(row[1]) * { bytes: 1, kB: 1000, MB: 1000000 }[row[2]]);
}

export function verifyVersionMetadata({ version, app, gradle, workers }) {
  assert.match(version, /^\d+\.\d+\.\d+-(?:beta|rc)\.\d+$/);
  assert.ok(app.includes(`appVersion = '${version}'`), 'Application version differs from package.json');
  assert.ok(gradle.includes(`'${version}'`) || gradle.includes(`"${version}"`), 'Android default version differs');
  for (let i = 0; i < editions.length; i++) {
    assert.equal(workers[i]?.appData?.version, version, `${editions[i]} service-worker version differs`);
    assert.equal(workers[i]?.appData?.edition, editions[i]);
  }
}

export const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
export const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
