import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const editions = ['personal', 'commercial'];
const root = path.resolve(process.env.LUDO_QA_WEB_ROOT ?? 'dist/phase09-web');
const output = process.env.LUDO_PHASE09R_ISOLATION_REPORT ??
  'audit/phase-09-r/evidence/security/edition-isolation.json';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png' };
const report = { status: 'FAIL', editions: {}, externalRequests: [], notes: [] };
const servers = [];
let browser;

async function serve(edition) {
  const folder = path.join(root, edition, 'browser');
  const server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(folder, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(folder + path.sep)) return response.writeHead(404).end();
    try {
      const body = readFileSync(file);
      response.writeHead(200, { 'content-type': mime[path.extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  servers.push(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { folder, origin: `http://127.0.0.1:${server.address().port}` };
}

function buildChecks(edition, folder) {
  const bundle = readdirSync(folder).filter(name => name.endsWith('.js'))
    .map(name => readFileSync(path.join(folder, name), 'utf8')).join('\n');
  const personalPresets = ['strong', 'mild'].filter(name => bundle.includes(`name:"${name}",advantage:!0`));
  const worker = JSON.parse(readFileSync(path.join(folder, 'ngsw.json'), 'utf8'));
  assert.equal(worker.appData.edition, edition);
  assert.equal(personalPresets.length, edition === 'personal' ? 2 : 0);
  const unequalCalculationMarkers = [
    'smartBoost must be a finite number',
    'Each dice probability must be a positive finite number',
    'Custom six probabilities must be finite numbers between 1 and 99',
    'normalizeFaceMap'
  ].filter(marker => bundle.includes(marker));
  if (edition === 'personal') assert.equal(unequalCalculationMarkers.length, 4);
  if (edition === 'commercial' && process.env.LUDO_PHASE09R_STRICT_ISOLATION === '1') {
    assert.deepEqual(unequalCalculationMarkers, []);
  }
  return {
    workerEdition: worker.appData.edition, compiledUnequalPresets: personalPresets, unequalCalculationMarkers
  };
}

try {
  const sites = await Promise.all(editions.map(serve));
  const origins = new Set(sites.map(site => site.origin));
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 900, height: 840 } });
  context.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && !origins.has(url.origin)) report.externalRequests.push(url.origin);
  });
  const [personal, commercial] = await Promise.all(editions.map(() => context.newPage()));
  for (const [index, page] of [personal, commercial].entries()) {
    const edition = editions[index];
    const { origin, folder } = sites[index];
    const row = (report.editions[edition] = buildChecks(edition, folder));
    await page.goto(origin + (edition === 'commercial' ? '/?mode=advantage&difficulty=expert' : '/'));
    await page.click('.home-actions > button:first-child');
    await page.waitForSelector('.setup-screen');
    const advantage = page.getByRole('button', { name: /blue.*green advantage/i });
    row.advantageConfiguredThroughUi = (await advantage.count()) === 1;
    assert.equal(row.advantageConfiguredThroughUi, edition === 'personal');
    await page.selectOption('select[name="playerCount"]', '2');
    await page.selectOption('#player-type-1', 'computer');
    const optionValues = await page.locator('select option').evaluateAll(options => options.map(option => option.value));
    row.expertInSetup = optionValues.includes('expert');
    assert.equal(row.expertInSetup, false);
    if (edition === 'personal') {
      await advantage.click();
      const consent = page.getByRole('checkbox', { name: /all players accept/i });
      if (await consent.isVisible()) await consent.check();
    } else {
      row.isolatedBeforePlay = await page.evaluate(() => localStorage.getItem('ludo-arena-save') === null);
      assert.ok(row.isolatedBeforePlay);
    }
    await page.click('.start-game-btn');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('ludo-arena-save'))?.configuration);
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    row.savedMode = save.configuration.gameMode;
    assert.equal(row.savedMode, edition === 'personal' ? 'advantage' : 'classic');
    if (edition === 'commercial') {
      const personalSave = await personal.evaluate(() => localStorage.getItem('ludo-arena-save'));
      await page.evaluate(snapshot => localStorage.setItem('ludo-arena-save', snapshot), personalSave);
      await page.reload();
      await page.getByText(/this saved match requires the edition that created it/i).waitFor();
      row.incompatibleSaveRejected = (await page.getByRole('button', { name: /continue match|resume/i }).count()) === 0;
      assert.ok(row.incompatibleSaveRejected);
    }
  }
  assert.deepEqual(report.externalRequests, []);
  report.status = 'PASS';
} catch (error) {
  report.notes.push(error.message);
  throw error;
} finally {
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  for (const server of servers) await new Promise(resolve => server.close(resolve));
}
