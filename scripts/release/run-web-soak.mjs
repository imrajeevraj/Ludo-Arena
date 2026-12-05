import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { waitFor } from '../android/verify-phase07-career.mjs';
import { waitForPrecache } from './wait-for-precache.mjs';

const [edition, mode, durationArg, output] = process.argv.slice(2);
assert.ok(['personal', 'commercial'].includes(edition));
assert.ok(['online', 'offline', 'lifecycle'].includes(mode));
const seconds = Number(durationArg);
assert.ok(Number.isSafeInteger(seconds) && seconds > 0);
const limitArgument = process.argv.find(arg => arg.startsWith('--max-seconds='));
const maxSeconds = limitArgument ? Number(limitArgument.split('=')[1]) : seconds;
assert.ok(Number.isSafeInteger(maxSeconds) && maxSeconds >= seconds);
const root = path.resolve(process.env.LUDO_QA_WEB_ROOT ?? 'dist/phase09-web', edition, 'browser');
assert.ok(existsSync(path.join(root, 'index.html')));
const precacheSha256 = createHash('sha256').update(readFileSync(path.join(root, 'ngsw.json'))).digest('hex');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
mkdirSync(path.dirname(output), { recursive: true });
const started = performance.now();
const totals = { completedMatches: 0, restarts: 0, savedAndResumed: 0, foregrounds: 0, rolls: 0, moves: 0, captures: 0 };
const log = (status, extra = {}) => appendFileSync(output, JSON.stringify({
  edition, mode, status, requiredMs: 1000 * seconds, elapsedMs: Math.round(performance.now() - started),
  maximumMs: 1000 * maxSeconds, precacheSha256, timestamp: new Date().toISOString(), totals, ...extra
}) + '\n');
let browser;
try {
  browser = await chromium.launch({ channel: process.env.LUDO_QA_CHROMIUM_CHANNEL, headless: true });
  const context = await browser.newContext({ viewport: { width: 430, height: 932 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(20_000);
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.getByRole('button', { name: 'Career', exact: true }).click();
  await page.locator('.career-card input').fill('Arena QA');
  await page.locator('.career-card button[type="submit"]').click();
  await page.locator('#profile-title').waitFor();
  await page.locator('.career-header button').click();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 45_000 });
  if (mode === 'offline') {
    const manifest = JSON.parse(readFileSync(path.join(root, 'ngsw.json'), 'utf8'));
    await waitForPrecache(page, Object.keys(manifest.hashTable));
    await context.setOffline(true);
    await page.reload();
    await page.locator('.home-screen').waitFor();
  }
  const roll = page.locator('button[aria-label^="Roll dice for Arena QA"]:not(:disabled)');
  const move = page.locator('.move-choice:not(:disabled)').first();
  const checkpoint = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  const readCareer = () => page.evaluate(edition => new Promise((resolve, reject) => {
    const open = indexedDB.open('ludo-arena-career-' + edition, 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const entry = db.transaction('career').objectStore('career').get('ledger');
      entry.onsuccess = () => { db.close(); resolve(JSON.parse(entry.result)); };
      entry.onerror = () => { db.close(); reject(entry.error); };
    };
  }), edition);
  async function startBoard(playerCount) {
    const arenaName = {2: 'Head-to-Head', 3: 'Triple Challenge', 4: 'Classic Arena', 6: 'Hexagonal Arena', 8: 'Grand Arena'}[playerCount];
    const legacy = page.getByRole('button', {name: 'Configure ' + arenaName, exact: true});
    if (arenaName && await legacy.isVisible()) {
      await legacy.click();
    } else {
      await page.locator('.home-actions > button:first-child').click();
    }
    await page.locator('select[name="playerCount"]').selectOption(String(playerCount));
    const profile = await waitFor(
      () => page.locator('#player-profile-0 option').nth(1).getAttribute('value'), Boolean);
    await page.locator('#player-profile-0').selectOption(profile);
    for (const type of await page.locator('select[id^="player-type-"]').all()) {
      if (await type.getAttribute('id') !== 'player-type-0') await type.selectOption('computer');
    }
    await page.locator('.start-game-btn').click();
    await page.locator('.game-screen').waitFor();
  }
  const countArg = process.argv.find(value => value.startsWith('--players='));
  const count = countArg ? Number(countArg.slice(10)) : edition === 'personal' ? 8 : 6;
  assert.ok(Number.isInteger(count) && count >= 2 && count <= 8);
  await startBoard(count);
  let lastSave = 0;
  let lastWrite = 0;
  let lastTurn = 0;
  let lastProgress = performance.now();
  let lastObservedAt = Date.now();
  let lastSession;
  const lifecycle = mode === 'lifecycle' ? await context.newCDPSession(page) : null;
  while (true) {
    const observedAt = Date.now();
    assert.ok(observedAt - lastObservedAt < 120_000, 'Host observation paused for two minutes');
    const elapsedSeconds = (performance.now() - started) / 1000;
    if (elapsedSeconds >= maxSeconds || (elapsedSeconds >= seconds && totals.completedMatches > 0)) break;
    lastObservedAt = observedAt;
    assert.deepEqual(errors, []);
    const current = await checkpoint();
    const turn = current?.engine.stats.totalRolls ?? 0;
    if (turn !== lastTurn || current?.sessionId !== lastSession) {
      lastTurn = turn;
      lastSession = current?.sessionId;
      lastProgress = performance.now();
    }
    assert.ok(performance.now() - lastProgress < 120_000, 'No authoritative turn progress for two minutes');
    const replay = page.getByRole('button', { name: 'Play Again' });
    if (await replay.isVisible()) {
      const completed = await waitFor(checkpoint, saved =>
        saved && saved.sessionId === lastSession && saved.engine.phase === 'GAME_OVER');
      const ledger = await waitFor(readCareer, data => data.receipts.includes(completed.sessionId));
      assert.equal(ledger.receipts.filter(id => id === completed.sessionId).length, 1);
      assert.equal(new Set(completed.engine.ranking).size, completed.engine.players.length);
      totals.completedMatches++;
      totals.rolls += completed.engine.stats.totalRolls;
      totals.moves += completed.engine.stats.totalMoves;
      totals.captures += completed.engine.stats.totalCaptures;
      await replay.click();
      await page.locator('.game-screen').waitFor();
      totals.restarts++;
    } else if (current && await roll.isVisible() && performance.now() - lastSave > 60_000) {
      await page.getByRole('button', { name: 'Save and exit', exact: true }).click();
      await page.locator('.continue-button').waitFor();
      if (lifecycle) {
        await lifecycle.send('Page.setWebLifecycleState', { state: 'frozen' });
        await pause(250);
        await lifecycle.send('Page.setWebLifecycleState', { state: 'active' });
        totals.foregrounds++;
      }
      if (mode === 'offline') {
        await page.reload();
        await page.locator('.continue-button, .game-screen').first().waitFor();
      }
      if (await page.locator('.continue-button').isVisible()) await page.locator('.continue-button').click();
      await page.locator('.game-screen').waitFor();
      assert.equal((await checkpoint()).sessionId, current.sessionId);
      totals.savedAndResumed++;
      lastSave = performance.now();
    } else if (await move.isVisible()) await move.click();
    else if (await roll.isVisible()) await roll.click();
    if (performance.now() - lastWrite > 60_000) {
      log('RUNNING', { currentRolls: lastTurn, currentMoves: current?.engine.stats.totalMoves ?? 0,
        browserVersion: browser.version() });
      lastWrite = performance.now();
    }
    await pause(140);
  }
  assert.ok(totals.savedAndResumed > 0 && totals.completedMatches > 0, 'Required soak operations did not occur');
  log('PASS');
} catch (error) {
  log('FAIL', { error: error.message });
  throw error;
} finally {
  await browser?.close();
  server.close();
}
