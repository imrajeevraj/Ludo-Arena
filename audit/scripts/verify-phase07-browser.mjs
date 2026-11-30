import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {
  createProfileMatch, prepareFinish, verifyHistoryUi, verifyRecorded, waitFor
} from '../../scripts/android/verify-phase07-career.mjs';

const edition = process.argv[2] ?? 'personal';
assert.ok(['personal', 'commercial'].includes(edition));
const output = 'audit/phase-07/evidence/browser';
mkdirSync(output, { recursive: true });
const root = path.resolve('dist/phase07-' + edition + '-web/browser');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.html': 'text/html' };
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;

try {
  const executablePath = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].find(existsSync);
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  const ledger = () => page.evaluate(edition => new Promise((resolve, reject) => {
    const request = indexedDB.open('ludo-arena-career-' + edition, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const get = database.transaction('career').objectStore('career').get('ledger');
      get.onsuccess = () => { database.close(); resolve(JSON.parse(get.result)); };
      get.onerror = () => { database.close(); reject(get.error); };
    };
  }), edition);

  await page.goto(origin);
  const profile = await createProfileMatch(page);
  const seed = await waitFor(read, snapshot => snapshot.configuration.profileIds?.[0] === profile);
  const blocked = await context.newPage();
  await blocked.goto(origin);
  await blocked.evaluate(async edition => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('ludo-arena-career-' + edition, 1);
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction('career', 'readwrite');
    let holding = true;
    window.releaseCareer = () => { holding = false; };
    const store = tx.objectStore('career');
    const keepAlive = () => { if (holding) store.get('ledger').onsuccess = keepAlive; };
    keepAlive();
    tx.oncomplete = () => db.close();
  }, edition);
  await page.evaluate(snapshot => localStorage.setItem('ludo-arena-save', JSON.stringify(snapshot)), prepareFinish(seed));
  await page.bringToFront();
  await page.reload();
  await page.waitForSelector('.game-screen');
  const done = await waitFor(read, snapshot => snapshot.engine.phase === 'GAME_OVER');
  assert.equal(done.engine.accounting[0].automatic, 1);
  const twin = await context.newPage();
  await twin.goto(origin);
  await twin.waitForSelector('.winner-card');
  await blocked.evaluate(() => window.releaseCareer());
  const committed = await waitFor(ledger, archive => archive.receipts.includes(seed.sessionId));
  verifyRecorded(committed, seed.sessionId, profile, edition);
  await twin.close();
  await blocked.close();
  await page.getByRole('button', { name: 'Play Again' }).click();
  await waitFor(read, snapshot => snapshot.sessionId !== seed.sessionId && snapshot.configuration.profileIds[0] === profile);
  assert.deepEqual(await ledger(), committed);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Save and exit', exact: true }).click();
  await page.click('.home-links button:nth-child(3)');
  await page.waitForSelector('.career-screen');
  assert.equal(await page.locator('.career-screen').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.locator('.career-screen label.filter select').selectOption(profile);
  assert.match(await page.textContent('.profile-heading'), /70 XP/);
  await page.screenshot({ path: output + '/' + edition + '-profile.png' });
  await verifyHistoryUi(page);
  const databaseNames = await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name));
  assert.ok(databaseNames.includes('ludo-arena-career-' + edition));
  assert.ok(!databaseNames.includes('ludo-arena-career-' + (edition === 'personal' ? 'commercial' : 'personal')));
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  await page.getByRole('button', { name: 'Delete profile', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete profile', exact: true }).click();
  const erased = await waitFor(ledger, archive => archive.profiles.length === 0);
  assert.equal(erased.history[0].seats[0].profileId, null);
  assert.equal(erased.history[0].seats[0].xp, 0);
  assert.deepEqual(erased.receipts, [seed.sessionId]);
  if (edition === 'commercial') {
    for (const tagged of [true, false]) {
      const asymmetric = structuredClone(seed);
      asymmetric.configuration.gameMode = 'advantage';
      asymmetric.configuration.advantagePreset = 'strong';
      if (tagged) asymmetric.configuration.careerEdition = 'personal';
      else delete asymmetric.configuration.careerEdition;
      await page.evaluate(snapshot => localStorage.setItem('ludo-arena-save', JSON.stringify(snapshot)), asymmetric);
      await page.reload();
      await page.waitForSelector('.incompatible-card');
      assert.match(await page.textContent('.incompatible-card'), /needs? Personal Edition/);
      assert.deepEqual(await read(), asymmetric);
      assert.deepEqual(await ledger(), erased);
    }
  }
  assert.deepEqual(errors, []);
  writeFileSync(output + '/' + edition + '.json', JSON.stringify({
    edition, browser: browser.version(), testedViewport: [390, 844],
    profileSetup: true, authoritativeRolls: 1, automaticMoves: 1, xp: 70,
    simultaneousCompletionTabs: true, duplicateRecords: 0, duplicateRewards: 0,
    replayNewIdentity: true, offlineServiceWorkerCareer: true, historyDetails: true,
    editionSpecificDatabase: true, deletionRedactedRecord: true,
    ...(edition === 'commercial' ? { refusedTaggedAndUntaggedAsymmetricSave: true } : {}),
    pageErrors: errors
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
}
