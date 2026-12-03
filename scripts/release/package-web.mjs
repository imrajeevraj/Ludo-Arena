import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { editions, parseInitialBundleBytes, readJson, sha256, verifyVersionMetadata } from './release-checks.mjs';

const out = path.posix.join('dist', process.argv[2] ?? 'release-web');
assert.match(out, /^dist\/[a-z\d][a-z\d-]*$/);
mkdirSync(out, { recursive: true });
const { version } = readJson('package.json');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const checkoutHead = git('rev-parse', 'HEAD');
const workingTreeDirty = Boolean(git('status', '--porcelain'));
const artifacts = [];
const workers = [];

for (const edition of editions) {
  const destination = path.posix.join(out, edition);
  const output = execFileSync(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'build',
    '--configuration', `production,${edition}`, '--output-path', destination, '--stats-json',
    '--progress=false'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  process.stdout.write(output);
  writeFileSync(path.join(destination, 'build.log'), output);
  const site = path.join(destination, 'browser');
  const worker = readJson(path.join(site, 'ngsw.json'));
  const index = readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.match(index, /rel="manifest"/);
  for (const asset of ['/index.html', ...Object.keys(worker.hashTable)]) {
    assert.ok(asset.startsWith('/') && !asset.includes('..'), `Invalid precache path: ${asset}`);
    readFileSync(path.join(site, asset));
  }
  workers.push(worker);
  const initialBytes = parseInitialBundleBytes(output);
  assert.ok(initialBytes <= 500_000, `Initial bundle exceeds the 500 kB budget: ${initialBytes}`);
  const archive = path.posix.join(out, `LudoArena-${version}-${edition}-web-pwa.zip`);
  execFileSync('python', ['scripts/release/archive-web.py', site, archive]);
  artifacts.push({ edition, site: site.replaceAll('\\', '/'), archive, initialBytes, sha256: sha256(archive) });
}
verifyVersionMetadata({ version, app: readFileSync('src/app/app.ts', 'utf8'),
  gradle: readFileSync('android/app/build.gradle', 'utf8'), workers });
writeFileSync(path.join(out, 'build-provenance.json'), JSON.stringify({
  version, checkoutHead, workingTreeDirty, node: process.version, builtAt: new Date().toISOString(),
  lockfileSha256: sha256('package-lock.json'), artifacts
}, null, 2) + '\n');
writeFileSync(path.join(out, 'SHA256SUMS.txt'), artifacts.map(
  entry => `${entry.sha256}  ${path.basename(entry.archive)}\n`
).join(''));
