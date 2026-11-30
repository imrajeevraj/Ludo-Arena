import assert from 'node:assert/strict';
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { verifyGameplay } from '../../scripts/android/verify-gameplay-refinement.mjs';

const edition = process.argv[2] ?? 'personal';
const dist = path.resolve(process.argv[3] ?? 'dist/ludo-arena/browser');
const evidence = path.resolve('audit/gameplay-refinement/evidence');
const executablePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json'
};
for (const sub of ['tests', 'screenshots', 'recordings']) mkdirSync(path.join(evidence, sub), { recursive: true });
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/fixture.html') {
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Test fixture</title>');
    return;
  }
  const file = path.join(dist, pathname === '/' ? 'index.html' : pathname);
  if (!existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(String(error)));
const key = 'ludo-arena-save';
const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function boot(snapshot) {
  await page.goto(base + '/fixture.html');
  await page.evaluate(({ key, snapshot }) => localStorage.setItem(key, JSON.stringify(snapshot)), { key, snapshot });
  await page.goto(base);
}
const screenshot = name => page.screenshot({ path: path.join(evidence, 'screenshots', 'web-' + edition + '-' + name + '.png') });
const reopen = { page, restart: () => page.reload() };
try {
  await page.goto(base);
  await page.click('.home-actions button');
  await page.selectOption('select[name="playerCount"]', '4');
  if (edition === 'before') {
    await page.locator('.mode-grid button').nth(1).click();
  }
  await page.click('.start-game-btn');
  await page.waitForSelector('.game-screen');
  const seed = await read();
  if (edition === 'before') {
    assert.equal(seed.configuration.ruleset, undefined);
    await screenshot('advantage-header');
    seed.engine.players[0].tokens = [13, 24, -1, -1];
    seed.engine.players[1].tokens = [5, 5, -1, -1];
    seed.engine.phase = 'SELECTING_TOKEN';
    seed.engine.dice = 5;
    await boot(seed);
    const cdp = await page.context().newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', event => {
      frames.push({ timestamp: event.metadata.timestamp, jpeg: event.data });
      void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId });
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 75, everyNthFrame: 1 });
    await page.click('.move-choice:first-child');
    await page.waitForSelector('.captured-traveler');
    await screenshot('direct-capture');
    await page.waitForSelector('.dice-3d-stage:not([disabled])');
    await cdp.send('Page.stopScreencast');
    assert.ok(frames.length >= 5, 'Before recording has too few frames');
    writeFileSync('dist/gameplay-before-frames.json', JSON.stringify(frames));
  } else {
    await verifyGameplay({
      platform: 'Chromium production build', edition, boot, seed, read, reopen, screenshot,
      rotate: landscape => page.setViewportSize(landscape ? { width: 844, height: 390 } : { width: 390, height: 844 }),
      output: path.join(evidence, 'tests', 'web-' + edition + '-runtime.json')
    });
  }
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
  server.close();
}
