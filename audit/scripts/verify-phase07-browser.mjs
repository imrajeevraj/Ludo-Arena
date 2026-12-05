import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {
  createProfileMatch, prepareFinish, verifyHistoryUi, verifyRecorded, waitFor
} from '../../scripts/android/verify-phase07-career.mjs';

const edition = process.argv[2] ?? 'personal';
const final = process.argv.includes('--phase07ef');
const phase07e = final || process.argv.includes('--phase07e');
const qualification = phase07e || process.argv.includes('--qualification');
assert.ok(['personal', 'commercial'].includes(edition));
const output = process.env.LUDO_QA_EVIDENCE ? process.env.LUDO_QA_EVIDENCE + '/tests/career' :
  final ? 'audit/phase-07e-final/evidence/tests/career' : phase07e ? 'audit/phase-07e/evidence/tests/career' :
    qualification ? 'audit/phase-07/qualification/evidence/browser' : 'audit/phase-07/evidence/browser';
mkdirSync(output, { recursive: true });
const root = path.resolve(phase07e ? (process.env.LUDO_QA_WEB_ROOT ?? ('dist/' + (final ? 'phase07ef-release' : 'phase07e'))) + '/' + edition + '/browser'
  : 'dist/' + (qualification ? 'phase07r/' : 'phase07-') + edition + '-web/browser');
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
  const workflows = {};
  const layouts = [];
  const timings = {};
  let quotaRecovery = false;
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  const ledger = (surface = page) => surface.evaluate(edition => new Promise((resolve, reject) => {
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
  if (qualification) Object.assign(workflows, { createProfile: true, selectProfileDuringSetup: true });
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
  const durableStart = performance.now();
  await blocked.evaluate(() => window.releaseCareer());
  const committed = await waitFor(ledger, archive => archive.receipts.includes(seed.sessionId));
  timings.afterWriterReleaseToReadBackMs = performance.now() - durableStart;
  verifyRecorded(committed, seed.sessionId, profile, edition);
  await twin.close();
  await blocked.close();
  if (qualification) {
    await page.reload();
    await page.getByRole('button', { name: 'Play Again' }).waitFor();
    await page.locator('.winner-card .career-status').filter({ hasText: '70 XP' }).waitFor();
    assert.match(await page.textContent('.winner-card .career-status'), /First (Match|Victory)/);
    assert.deepEqual(await ledger(), committed);
    Object.assign(workflows, { completeMatch: true, verifyXp: true, verifyAchievementUnlock: true,
      restoreCompletedMatchAfterReload: true });
  }
  await page.getByRole('button', { name: 'Play Again' }).click();
  await waitFor(read, snapshot => snapshot.sessionId !== seed.sessionId && snapshot.configuration.profileIds[0] === profile);
  assert.deepEqual(await ledger(), committed);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  if (qualification) {
    await page.waitForSelector('.game-screen');
    assert.equal((await read()).configuration.profileIds[0], profile);
    workflows.resumeAssociatedMatch = true;
  }
  await page.getByRole('button', { name: 'Save and exit', exact: true }).click();
  await page.click('.home-links button:nth-child(3)');
  await page.waitForSelector('.career-screen');
  assert.equal(await page.locator('.career-screen').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.locator('.career-screen label.filter select').selectOption(profile);
  assert.match(await page.textContent('.profile-heading'), /70 XP/);
  await page.screenshot({ path: output + '/' + edition + '-profile.png' });
  await verifyHistoryUi(page);
  if (qualification) {
    const stats = await page.locator('.career-screen label.filter select').inputValue();
    assert.equal(stats, profile);
    await page.getByRole('combobox', { name: 'Players' }).selectOption('4');
    await page.getByText('No matches in this view.').waitFor();
    await page.getByRole('combobox', { name: 'Players' }).selectOption('2');
    await page.getByRole('combobox', { name: 'Result' }).selectOption('non-win');
    await page.getByText('No matches in this view.').waitFor();
    await page.getByRole('combobox', { name: 'Result' }).selectOption('win');
    await page.locator('.match-list button').waitFor();
    await page.getByRole('button', { name: 'Profiles', exact: true }).click();
    assert.match(await page.textContent('.career-totals'), /100.0%/);
    assert.match(await page.textContent('.achievements'), /First Victory/);
    await page.getByRole('textbox', { name: 'Change display name' }).fill('Arena Captain');
    await page.getByRole('combobox', { name: 'Change avatar' }).selectOption('blue');
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    await page.getByRole('heading', { name: 'Arena Captain' }).waitFor();
    assert.match(await page.locator('.profile-heading img').getAttribute('src'), /avatar-blue.svg$/);
    await page.getByRole('textbox', { name: 'Display name', exact: true }).fill('Second profile');
    await page.getByRole('button', { name: 'Create profile', exact: true }).click();
    await page.getByRole('heading', { name: 'Second profile' }).waitFor();
    const second = await page.locator('.filter select').inputValue();
    assert.notEqual(second, profile);
    assert.doesNotMatch(await page.textContent('.career-totals'), /NaN|Infinity/);
    await page.locator('.filter select').selectOption(profile);
    await page.getByRole('heading', { name: 'Arena Captain' }).waitFor();
    Object.assign(workflows, { viewCompletedMatch: true, verifyLifetimeStatistics: true, editProfile: true,
      filterMatchHistory: true, switchProfiles: true, replayWithoutDuplicateRewards: true });
    await page.locator('.career-header button').click();
    const careerLink = page.getByRole('button', { name: 'Career', exact: true });
    for (const theme of ['Switch to dark theme', 'Switch to light theme']) {
      const toggle = page.getByRole('button', { name: theme });
      if (await toggle.count()) await toggle.click();
      await careerLink.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.id === 'career-title');
      const dark = await page.locator('.app-shell').evaluate(el => el.classList.contains('dark-theme'));
      for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        const layout = await page.locator('.career-screen').evaluate(el => {
          document.documentElement.style.fontSize = '200%';
          const targets = Array.from(el.querySelectorAll('button,select,input'));
          const result = { fitsLargeText: el.scrollWidth <= el.clientWidth, scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth, minimumControlHeightCssPx: Math.min(...targets.map(target => target.getBoundingClientRect().height)) };
          document.documentElement.style.fontSize = '';
          return result;
        });
        assert.ok(layout.fitsLargeText, JSON.stringify({ width, height, theme, ...layout }));
        layouts.push({ width, height, theme: dark ? 'Midnight Arena' : 'Ivory Arena', ...layout });
      }
      await page.keyboard.press('Tab');
      assert.match(await page.evaluate(() => document.activeElement.textContent), /Profiles/);
      const focus = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
      assert.notEqual(focus, 'none');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await page.locator('.match-list button').focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Close match details');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => Boolean(document.activeElement?.closest('.match-list')));
      await page.locator('.career-header button').click();
    }
    workflows.keyboardOnly = true;
    await page.setViewportSize({ width: 390, height: 844 });
    await careerLink.click();
    await page.locator('.filter select').selectOption(profile);
  }
  const databaseNames = await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name));
  assert.ok(databaseNames.includes('ludo-arena-career-' + edition));
  assert.ok(!databaseNames.includes('ludo-arena-career-' + (edition === 'personal' ? 'commercial' : 'personal')));
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  await page.getByRole('button', { name: 'Delete profile', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete profile', exact: true }).click();
  const erased = await waitFor(ledger, archive => archive.profiles.every(player => player.id !== profile));
  assert.equal(erased.history[0].seats[0].profileId, null);
  assert.equal(erased.history[0].seats[0].xp, 0);
  assert.deepEqual(erased.receipts, [seed.sessionId]);
  if (qualification) {
    const active = await read();
    await page.getByRole('button', { name: 'Reset statistics', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.deepEqual(await ledger(), erased);
    await page.getByRole('button', { name: 'Reset statistics', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset statistics', exact: true }).click();
    await waitFor(ledger, archive => archive.history.length === 0 && archive.statisticsResetAt > 0);
    assert.deepEqual(await read(), active);
    workflows.resetStatisticsWithConfirmation = true;
  }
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
      if (qualification) assert.deepEqual((await ledger()).receipts, erased.receipts);
      else assert.deepEqual(await ledger(), erased);
    }
  }
  if (qualification) {
    const fresh = await browser.newContext({ reducedMotion: 'reduce' });
    const offline = await fresh.newPage();
    await offline.goto(origin);
    await offline.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 30_000 });
    const appCode = await offline.evaluate(async () => {
      const manifest = await fetch('/ngsw.json').then(response => response.json());
      return manifest.assetGroups.find(group => group.name === 'app').urls;
    });
    await offline.waitForFunction(async urls =>
      (await Promise.all(urls.map(url => caches.match(url)))).every(Boolean), appCode, { timeout: 45_000 });
    await fresh.setOffline(true);
    await offline.reload();
    const launch = performance.now();
    await offline.getByRole('button', { name: 'Career', exact: true }).click();
    await offline.getByRole('heading', { name: 'Create profile' }).waitFor();
    timings.firstOfflineCareerReadyMs = performance.now() - launch;
    assert.ok(await offline.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
    await fresh.close();
    workflows.useCareerOffline = true;
    const memory = await browser.newContext();
    await memory.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Qualification memory-only fixture', 'QuotaExceededError'); };
    });
    const guest = await memory.newPage();
    await guest.goto(origin);
    await guest.click('.home-actions > button:first-child');
    await guest.click('.start-game-btn');
    await guest.waitForSelector('.game-screen');
    await guest.locator('.storage-warning-banner').waitFor();
    await guest.getByRole('button', { name: 'Save and exit', exact: true }).click();
    await guest.waitForSelector('.home-screen');
    assert.equal(await guest.evaluate(() => localStorage.getItem('ludo-arena-save')), null);
    assert.match(await guest.textContent('.resume-card'), /Session Memory Only/i);
    await memory.close();
    workflows.memoryOnlyOperation = true;
    assert.equal(Object.keys(workflows).length, 17);

    const quota = await browser.newContext();
    await quota.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'career' && key === 'ledger' && sessionStorage.getItem('qa-quota-failure')) {
          throw new DOMException('Injected Career quota failure', 'QuotaExceededError');
        }
        return put.call(this, value, key);
      };
    });
    const quotaPage = await quota.newPage();
    await quotaPage.goto(origin);
    const quotaProfile = await createProfileMatch(quotaPage);
    const quotaSeed = await quotaPage.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    await quotaPage.evaluate(candidate => {
      sessionStorage.setItem('qa-quota-failure', '1');
      localStorage.setItem('ludo-arena-save', JSON.stringify(candidate));
    }, prepareFinish(quotaSeed));
    await quotaPage.reload();
    await quotaPage.getByRole('button', { name: 'Retry recording' }).waitFor();
    assert.equal((await ledger(quotaPage)).receipts.length, 0);
    assert.equal((await ledger(quotaPage)).profiles[0].xp, 0);
    assert.equal(await quotaPage.getByRole('button', { name: 'Play Again' }).isEnabled(), false);
    await quotaPage.evaluate(() => sessionStorage.removeItem('qa-quota-failure'));
    const retryStart = performance.now();
    await quotaPage.getByRole('button', { name: 'Retry recording' }).click();
    const repaired = await waitFor(() => ledger(quotaPage), archive => archive.receipts.includes(quotaSeed.sessionId));
    timings.quotaRetryToReadBackMs = performance.now() - retryStart;
    verifyRecorded(repaired, quotaSeed.sessionId, quotaProfile, edition);
    await quotaPage.reload();
    await quotaPage.locator('.winner-card .career-status').filter({ hasText: '70 XP' }).waitFor();
    assert.deepEqual(await ledger(quotaPage), repaired);
    await quota.close();
    quotaRecovery = true;
  }
  assert.deepEqual(errors, []);
  writeFileSync(output + '/' + edition + '.json', JSON.stringify({
    edition, browser: browser.version(), testedViewport: [390, 844],
    profileSetup: true, authoritativeRolls: 1, automaticMoves: 1, xp: 70,
    simultaneousCompletionTabs: true, duplicateRecords: 0, duplicateRewards: 0,
    replayNewIdentity: true, offlineServiceWorkerCareer: true, historyDetails: true,
    editionSpecificDatabase: true, deletionRedactedRecord: true,
    ...(edition === 'commercial' ? { refusedTaggedAndUntaggedAsymmetricSave: true } : {}),
    pageErrors: errors,
    ...(qualification ? { workflows, layouts, timings, origin, reducedMotion: true, indexedDbQuotaRecovery: quotaRecovery } : {})
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
}
