import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { waitForPrecache } from './wait-for-precache.mjs';

const [edition, directory, reportPath] = process.argv.slice(2);
assert.ok(['personal', 'commercial'].includes(edition));
const root = path.resolve(directory);
const original = JSON.parse(readFileSync(path.join(root, 'ngsw.json')));
assert.equal(original.appData.edition, edition);
const rules = new Map();
let target;
for (const line of readFileSync(path.join(root, '_headers'), 'utf8').split(/\r?\n/)) {
  if (line.startsWith('/')) {
    target = {};
    rules.set(line.trim(), target);
  } else if (target && line.includes(':')) {
    const delimiter = line.indexOf(':');
    target[line.slice(0, delimiter).trim().toLowerCase()] = line.slice(delimiter + 1).trim();
  }
}
const headers = rules.get('/*');
assert.match(headers['content-security-policy'], /require-trusted-types-for 'script'/);
assert.match(headers['content-security-policy'], /connect-src 'self'/);
assert.match(headers['content-security-policy'], /object-src 'none'/);
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.html': 'text/html' };
const next = structuredClone(original);
next.timestamp++;
next.appData.qualificationUpdate = true;
const markerPath = '/qualification-update.txt';
const markerBody = Buffer.from('Ludo Arena release qualification update');
next.assetGroups.find(group => group.name === 'app').urls.push(markerPath);
next.hashTable[markerPath] = createHash('sha1').update(markerBody).digest('hex');
let manifest = original;
let blockUpdateAsset = true;
let interruptedAssetRequests = 0;
const server = createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === markerPath) {
    if (blockUpdateAsset) {
      interruptedAssetRequests++;
      return response.destroy();
    }
    return response.writeHead(200, { 'Content-Type': 'text/plain' }).end(markerBody);
  }
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return response.writeHead(404).end();
  try {
    const contents = pathname === '/ngsw.json' ? JSON.stringify(manifest) : readFileSync(file);
    response.writeHead(200, { ...headers, ...rules.get(pathname === '/' ? '/index.html' : pathname),
      'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    response.end(contents);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const report = { edition, status: 'FAIL', releaseVersion: original.appData.version, checks: {}, externalRequests: [], exceptions: [] };
let browser;
try {
  browser = await chromium.launch({ channel: process.env.LUDO_QA_CHROMIUM_CHANNEL, headless: true });
  report.browserVersion = browser.version();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('response', result => {
    if (result.status() >= 400) {
      (report.failedResponses ??= []).push({ url: result.url(), code: result.status(), serviceWorker: result.fromServiceWorker() });
    }
  });
  page.on('request', request => {
    if (!request.url().startsWith(origin + '/') && !request.url().startsWith('data:')) report.externalRequests.push(request.url());
  });
  page.on('pageerror', error => report.exceptions.push(error.message));
  const response = await page.goto(origin);
  assert.equal((await response.allHeaders())['content-security-policy'], headers['content-security-policy']);
  report.checks.enforcedCspAndTrustedTypesHeader = true;
  await waitForPrecache(page, Object.keys(original.hashTable));
  await page.reload();
  await page.locator('.home-screen').waitFor();
  const webManifest = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestUrl = new URL(webManifest, origin);
  assert.equal(manifestUrl.origin, origin);
  const webMetadata = JSON.parse(readFileSync(path.join(root, manifestUrl.pathname)));
  assert.ok(webMetadata.icons.some(icon => icon.sizes.includes('192x192')));
  assert.ok(webMetadata.icons.some(icon => icon.sizes.includes('512x512')));
  for (const icon of webMetadata.icons) {
    const url = new URL(icon.src, manifestUrl);
    assert.equal(url.origin, origin);
    assert.ok(readFileSync(path.join(root, url.pathname)).length > 0);
  }
  for (const [asset, sha1] of Object.entries(original.hashTable)) {
    assert.equal(createHash('sha1').update(readFileSync(path.join(root, asset))).digest('hex'), sha1);
  }
  report.checks.manifestIconsAndPrecacheHashes = true;
  const checkUpdate = () => page.evaluate(() => new Promise((resolve, reject) => {
    const nonce = Date.now();
    const timer = setTimeout(() => {
      navigator.serviceWorker.removeEventListener('message', receive);
      reject(new Error('Timed out waiting for Angular service-worker update status'));
    }, 30_000);
    function receive({ data }) {
      if (data.nonce !== nonce || data.type !== 'OPERATION_COMPLETED') return;
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', receive);
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    }
    navigator.serviceWorker.addEventListener('message', receive);
    navigator.serviceWorker.controller.postMessage({ action: 'CHECK_FOR_UPDATES', nonce });
  }));
  const legacy = page.getByRole('button', { name: 'Configure Head-to-Head' });
  if (await legacy.isVisible()) await legacy.click();
  else await page.locator('.home-actions > button:first-child').click();
  await page.locator('select[name="playerCount"]').selectOption('2');
  await page.locator('.start-game-btn').click();
  await page.locator('.game-screen').waitFor();
  const checkpoint = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  await page.waitForFunction(() => Boolean(localStorage.getItem('ludo-arena-save')));
  const before = await checkpoint();
  report.workerBeforeOffline = await page.evaluate(async () => (await fetch('/ngsw/state')).text());
  await context.setOffline(true);
  await page.reload();
  await page.locator('.game-screen').waitFor();
  assert.equal((await checkpoint()).sessionId, before.sessionId);
  report.checks.offlineColdPageAndCheckpoint = true;
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  manifest = next;
  // A worker can finish its offline check after the document is back online.
  // Require an actual interrupted asset request before scoring the recovery fixture.
  for (let attempt = 0; attempt < 3 && interruptedAssetRequests === 0; attempt++) {
    if (attempt > 0) await page.waitForTimeout(250);
    assert.equal(await checkUpdate().catch(() => false), false);
  }
  assert.ok(interruptedAssetRequests > 0);
  assert.equal(await page.locator('.update-banner').count(), 0);
  assert.equal((await checkpoint()).sessionId, before.sessionId);
  report.checks.interruptedPrecachePreservedActiveCheckpoint = true;
  report.interruptedAssetRequests = interruptedAssetRequests;
  blockUpdateAsset = false;
  await page.evaluate(() => {
    window.ludoUpdateReady = false;
    navigator.serviceWorker.addEventListener('message', ({ data }) => {
      if (data.type === 'VERSION_READY' && data.latestVersion?.appData?.qualificationUpdate) window.ludoUpdateReady = true;
    });
  });
  await checkUpdate();
  await page.waitForFunction(() => window.ludoUpdateReady, undefined, { timeout: 40_000 });
  report.checks.updateDownloaded = true;
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.getByRole('button', { name: 'Reload Update', exact: true }).click()
  ]);
  await page.locator('.game-screen').waitFor();
  const after = await checkpoint();
  assert.equal(after.sessionId, before.sessionId);
  assert.deepEqual(after.engine, before.engine);
  await context.setOffline(true);
  await page.reload();
  await page.locator('.game-screen').waitFor();
  assert.equal((await checkpoint()).sessionId, before.sessionId);
  report.checks.postUpdateOfflineCheckpoint = true;
  assert.deepEqual(report.externalRequests, []);
  assert.deepEqual(report.exceptions, []);
  report.status = 'PASS';
} catch (error) {
  report.error = error.message;
  throw error;
} finally {
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  server.close();
}
