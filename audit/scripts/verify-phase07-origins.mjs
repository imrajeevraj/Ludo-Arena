import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createProfileMatch } from '../../scripts/android/verify-phase07-career.mjs';

const final = process.argv.includes('--phase07ef');
const phase07e = final || process.argv.includes('--phase07e');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const builds = await Promise.all(['personal', 'commercial'].map(async edition => {
  const root = path.resolve(phase07e ? (process.env.LUDO_QA_WEB_ROOT ?? ('dist/' + (final ? 'phase07ef-release' : 'phase07e'))) + '/' + edition + '/browser'
    : 'dist/phase07r/' + edition + '-web/browser');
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
  let copiedSave;
  if (final) {
    const isolated = await browser.newContext();
    const source = await isolated.newPage();
    await source.goto(builds[0].origin);
    await source.locator('.home-actions > button:first-child').click();
    await source.selectOption('select[name="playerCount"]', '4');
    for (let index = 0; index < 4; index++) await source.selectOption('#player-type-' + index, 'human');
    await source.getByRole('button', { name: /Blue & Green Advantage/ }).click();
    const consent = source.getByRole('checkbox', { name: /all players accept/i });
    assert.equal(await source.locator('.start-game-btn').isDisabled(), true);
    await consent.check();
    await source.locator('.start-game-btn').click();
    await source.waitForSelector('.game-screen');
    const snapshot = await source.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    assert.equal(snapshot.configuration.gameMode, 'advantage');
    assert.equal(snapshot.configuration.careerEdition, 'personal');
    const target = await isolated.newPage();
    await target.goto(builds[1].origin);
    for (const entry of [snapshot, { ...snapshot, configuration: { ...snapshot.configuration, careerEdition: undefined } }]) {
      await target.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), entry);
      await target.reload();
      await target.getByRole('alert').filter({ hasText: 'Unequal dice odds need Personal Edition' }).waitFor();
      assert.equal(await target.locator('.continue-button, .game-screen').count(), 0);
    }
    copiedSave = { personalConsentRequired: true, taggedRefused: true, legacyUntaggedRefused: true };
    await isolated.close();
  }
  const out = process.env.LUDO_QA_EVIDENCE ? process.env.LUDO_QA_EVIDENCE + '/tests/career' :
    final ? 'audit/phase-07e-final/evidence/tests/career' : phase07e ? 'audit/phase-07e/evidence/tests/career' :
      'audit/phase-07/qualification/evidence/browser';
  mkdirSync(out, { recursive: true });
  writeFileSync(out + '/origins.json', JSON.stringify({
    browser: browser.version(), oneBrowserContext: true, separateServiceWorkerScopes: scopes,
    exclusiveCareerDatabases: true, commercialDidNotReadPersonalCheckpoint: true, offlineCommercialClassicUi: true,
    copiedSave
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  for (const build of builds) build.server.close();
}
