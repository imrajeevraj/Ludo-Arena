import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createProfileMatch } from '../../scripts/android/verify-phase07-career.mjs';

const phase07e = process.argv.includes('--phase07e');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const builds = await Promise.all(['personal', 'commercial'].map(async edition => {
  const root = path.resolve(phase07e ? 'dist/phase07e/' + edition + '/browser' : 'dist/phase07r/' + edition + '-web/browser');
  const server = createServer((request, response) => {
    const name = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep) || !existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, origin: 'http://127.0.0.1:' + server.address().port };
}));
let browser;
try {
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext();
  const personal = await context.newPage();
  await personal.goto(builds[0].origin);
  await createProfileMatch(personal);
  assert.ok(await personal.evaluate(() => localStorage.getItem('ludo-arena-save')));
  const commercial = await context.newPage();
  await commercial.goto(builds[1].origin);
  await commercial.getByRole('button', { name: 'Career', exact: true }).click();
  await commercial.getByRole('heading', { name: 'Create profile' }).waitFor();
  assert.equal(await commercial.evaluate(() => localStorage.getItem('ludo-arena-save')), null);
  const names = await commercial.evaluate(async () => (await indexedDB.databases()).map(database => database.name));
  assert.ok(!names.includes('ludo-arena-career-personal'));
  assert.equal(await commercial.locator('.filter option').count(), 1);
  const scopes = [];
  for (const [index, page] of [personal, commercial].entries()) {
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 30_000 });
    scopes.push(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope));
    assert.ok(scopes[index].startsWith(builds[index].origin + '/'));
  }
  assert.notEqual(scopes[0], scopes[1]);
  await context.setOffline(true);
  await commercial.reload();
  await commercial.getByRole('button', { name: 'Career', exact: true }).click();
  await commercial.getByRole('button', { name: 'Match history', exact: true }).click();
  await commercial.getByText('No matches in this view.').waitFor();
  assert.equal(await commercial.locator('.career-screen option[value="advantage"]').count(), 0);
  const out = phase07e ? 'audit/phase-07e/evidence/tests/career' : 'audit/phase-07/qualification/evidence/browser';
  mkdirSync(out, { recursive: true });
  writeFileSync(out + '/origins.json', JSON.stringify({
    browser: browser.version(), oneBrowserContext: true, separateServiceWorkerScopes: scopes,
    exclusiveCareerDatabases: true, commercialDidNotReadPersonalCheckpoint: true, offlineCommercialClassicUi: true
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  for (const build of builds) build.server.close();
}
