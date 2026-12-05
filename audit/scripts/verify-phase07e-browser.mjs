import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, firefox, webkit } from 'playwright-core';
import { prepareTableFinish, waitFor } from '../../scripts/android/verify-phase07-career.mjs';
import { waitForPrecache } from '../../scripts/release/wait-for-precache.mjs';

const edition = process.argv[2] ?? 'personal';
const final = process.argv.includes('--phase07ef');
const corrected = final || process.argv.includes('--board-correction');
const browserName = process.env.LUDO_QA_BROWSER ?? 'chromium';
const browserEngines = { chromium, chrome: chromium, edge: chromium, firefox, webkit };
assert.ok(Object.hasOwn(browserEngines, browserName), 'Unknown browser family');
assert.ok(['personal', 'commercial'].includes(edition));
const evidence = process.env.LUDO_QA_EVIDENCE ?? (final ? 'audit/phase-07e-final/evidence' : corrected ? 'audit/board-correction/evidence' : 'audit/phase-07e/evidence');
for (const folder of ['screenshots', 'tests']) mkdirSync(path.join(evidence, folder), { recursive: true });
const root = path.resolve(process.env.LUDO_QA_WEB_ROOT ?? (final ? 'dist/phase07ef-release' : corrected ? 'dist/board-correction' : 'dist/phase07e'), edition, 'browser');
const precachePaths = Object.keys(JSON.parse(readFileSync(path.join(root, 'ngsw.json'), 'utf8')).hashTable);
const references = corrected ? JSON.parse(readFileSync('ludo-board-geometry.json', 'utf8')) : [];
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
const viewportMatrix = [[320, 568], [360, 800], [390, 844], [430, 932], [568, 320], [844, 390],
  [768, 1024], [1024, 768], [1366, 768], [1920, 1080], [2560, 1440]];
const report = { edition, browserName, status: 'failed', layouts: [], gameplay: [], pageErrors: [] };
let browser;
try {
  const executablePath = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].find(existsSync);
  const channel = { chromium: 'chromium', chrome: 'chrome', edge: 'msedge' }[browserName];
  browser = await browserEngines[browserName].launch({
    executablePath: process.env.LUDO_QA_BROWSER ? undefined : executablePath,
    channel: process.env.LUDO_QA_BROWSER ? channel : undefined, headless: true
  });
  report.browserVersion = browser.version();
  for (const [count, arena, finish, track] of [
    ...(final ? [[2, 'classic-square', 56, 52], [3, 'classic-square', 56, 52]] : []),
    [4, 'classic-square', 56, 52], [6, 'hexagonal-arena', corrected ? 82 : 83, 78],
    [8, 'octagonal-arena', corrected ? 108 : 109, 104]
  ]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: corrected && count > 4
    });
    const page = await context.newPage();
    page.on('pageerror', error => report.pageErrors.push(error.message));
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    const archive = () => page.evaluate(edition => new Promise((resolve, reject) => {
      const request = indexedDB.open('ludo-arena-career-' + edition, 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction('career').objectStore('career').get('ledger');
        get.onsuccess = () => { db.close(); resolve(JSON.parse(get.result)); };
        get.onerror = () => { db.close(); reject(get.error); };
      };
    }), edition);
    await page.goto(origin);
    await page.getByRole('button', { name: 'Career', exact: true }).click();
    await page.locator('.career-card input').fill('Arena QA');
    await page.locator('.career-card button[type="submit"]').click();
    await page.locator('#profile-title').waitFor();
    await page.locator('.career-header button').click();
    await waitForPrecache(page, precachePaths);
    await context.setOffline(true);
    await page.reload();
    await page.locator('.home-screen').waitFor();
    const arenaName = { 2: 'Head-to-Head', 3: 'Triple Challenge', 4: 'Classic Arena', 6: 'Hexagonal Arena', 8: 'Grand Arena' }[count];
    const legacy = page.getByRole('button', { name: 'Configure ' + arenaName, exact: true });
    if (await legacy.isVisible()) await legacy.click();
    else await page.locator('.home-actions > button:first-child').click();
    await page.locator('select[name="playerCount"]').selectOption(String(count));
    assert.equal(await page.locator('select[name="playerCount"]').inputValue(), String(count));
    if (count > 4) {
      await page.locator('#player-type-1').selectOption('computer');
      await page.locator('#player-difficulty-1').selectOption('hard');
    }
    const profile = await waitFor(
      () => page.evaluate(() => document.querySelector('#player-profile-0 option:nth-child(2)')?.value), Boolean);
    await page.locator('#player-profile-0').selectOption(profile);
    await page.locator('.start-game-btn').click();
    const board = page.locator(count <= 4 ? 'app-ludo-board' : '.radial-field');
    await board.waitFor();
    const start = await waitFor(read, save => save.engine.players.length === count);
    assert.equal(start.configuration.boardId, arena);
    assert.equal(start.configuration.gameMode, 'classic');
    if (count > 4) assert.equal(start.configuration.players[1].difficulty, 'hard');
    const dice = page.getByRole('button', { name: /^Roll dice for Arena QA, showing / });
    await dice.waitFor();
    if (count > 4) {
      assert.equal(await page.locator('.shared-cell').count(), track);
      assert.equal(await page.locator('.radial-token').count(), count * 4);
      if (corrected) {
        assert.equal(start.configuration.boardVersion, 2);
        const reference = references.find(entry => entry.playerCount === count);
        const viewSize = Number(readFileSync('ludo-' + count + '-player-board.svg', 'utf8').match(/viewBox="[^"]+"/)[0].split(' ')[2]);
        const actual = await page.locator('.radial-field').evaluate(field => {
          const bounds = field.getBoundingClientRect();
          const coordinates = (element, x = 0, y = 0) => {
            const point = new DOMPoint(x, y).matrixTransform(element.getScreenCTM());
            return [(point.x - bounds.x) / bounds.width, (point.y - bounds.y) / bounds.height];
          };
          const cells = [...field.querySelectorAll('[data-cell-id]')].map(cell => ({
            id: cell.dataset.cellId, center: coordinates(cell), safe: cell.classList.contains('protected'),
            dimensions: [cell.width.baseVal.value, cell.height.baseVal.value]
          }));
          const entries = [...field.querySelectorAll('.entry-arrow')].map(arrow =>
            [arrow.dataset.entryFor, arrow.parentElement.querySelector('rect').dataset.cellId]);
          const finishes = [...field.querySelectorAll('[data-finish-id]')].map(finish =>
            [finish.dataset.finishId, coordinates(finish, finish.cx.baseVal.value, finish.cy.baseVal.value)]);
          return { cells, entries, finishes, slots: field.querySelectorAll('.yard-slot').length };
        });
        const sameCenter = (value, canonical) => {
          canonical.forEach((position, axis) => assert.ok(Math.abs(value[axis] - (.5 + position / viewSize)) < .00001));
        };
        assert.equal(actual.cells.length, count * 18);
        assert.equal(actual.slots, count * 4);
        assert.equal(actual.entries.length, count);
        const cells = Object.fromEntries(actual.cells.map(cell => [cell.id, cell]));
        for (const cell of reference.track) {
          sameCenter(cells[cell.id].center, cell.center);
          assert.equal(cells[cell.id].safe, cell.safe);
          assert.deepEqual(cells[cell.id].dimensions, [1, 1]);
        }
        for (const seat of reference.seats) {
          assert.ok(actual.entries.some(([color, id]) => color === seat.color && id === reference.track[seat.entryIndex].id));
          seat.homeLane.slice(0, -1).forEach((id, index) => sameCenter(cells[id].center, seat.homeCenters[index]));
          sameCenter(Object.fromEntries(actual.finishes)[seat.homeLane.at(-1)], seat.homeCenters.at(-1));
        }
        const boardBox = await board.boundingBox();
        const diceBox = await dice.boundingBox();
        assert.ok(Math.abs(boardBox.x + boardBox.width / 2 - diceBox.x - diceBox.width / 2) < 1);
        assert.ok(Math.abs(boardBox.y + boardBox.height / 2 - diceBox.y - diceBox.height / 2) < 1);
      }
    }
    for (const theme of ['light', 'dark']) {
      const shell = page.locator('.app-shell');
      const readDarkTheme = () => shell.evaluate(el => el.classList.contains('dark-theme'));
      if (await readDarkTheme() !== (theme === 'dark')) {
        await page.locator('.game-topbar').getByRole('button', { name: 'Game settings' }).click();
        await page.locator('.settings-modal button.setting-choice').first().click();
        await page.getByRole('button', { name: 'Close dialog' }).click();
      }
      assert.equal(await readDarkTheme(), theme === 'dark');
      for (const [width, height] of viewportMatrix) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const boardRect = await board.boundingBox();
        const diceRect = await dice.boundingBox();
        assert.ok(boardRect && diceRect, `${edition} ${count} ${width}x${height}`);
        const horizontalFit = [boardRect, diceRect].every(rect => rect.x >= -1 && rect.x + rect.width <= width + 1);
        assert.ok(horizontalFit, `${edition} ${count} ${width}x${height} ${theme} ${JSON.stringify({ boardRect, diceRect })}`);
        const canHitDice = await dice.evaluate(button => {
          button.scrollIntoView({ block: 'nearest' });
          const rect = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        });
        assert.ok(canHitDice, `Covered dice in ${edition} ${count} ${width}x${height} ${theme}`);
        report.layouts.push({ count, theme, width, height, boardWidth: boardRect.width, diceWidth: diceRect.width });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${evidence}/screenshots/${edition}-${count}-portrait.png` });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.screenshot({ path: `${evidence}/screenshots/${edition}-${count}-desktop.png` });
    if (count > 4) {
      await page.evaluate(() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
          ? (array.fill(0xff000000), array) : random(array);
      });
      await dice.focus();
      await page.keyboard.press('Enter');
      if (corrected) await page.locator('.radial-token:not(:disabled)').first().tap();
      else {
        await page.locator('.move-choice').first().focus();
        await page.keyboard.press('Enter');
      }
      await waitFor(read, save => save.engine.players[0].tokens[0] === 0);
    }
    await page.reload();
    await board.waitFor();
    const resumed = await waitFor(read, save => save.sessionId === start.sessionId);
    if (count > 4) assert.equal(resumed.engine.players[0].tokens[0], 0);
    const prepared = prepareTableFinish(resumed, finish);
    await page.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), prepared);
    await page.reload();
    await page.locator('.winner-card').waitFor();
    const completed = await waitFor(read, save => save.engine.phase === 'GAME_OVER');
    assert.equal(new Set(completed.engine.ranking).size, count);
    assert.equal(completed.engine.players.filter(player => player.finished === 4).length, count - 1);
    assert.equal(completed.engine.ranking.at(-1), completed.engine.players.at(-1).id);
    const ledger = await waitFor(archive, ledger => ledger.receipts.includes(start.sessionId));
    const match = ledger.history.find(record => record.id === start.sessionId);
    assert.equal(match.seats.length, count);
    assert.equal(match.boardId, arena);
    assert.equal(match.seats.find(seat => seat.profileId === profile)?.rank, count - 1);
    assert.equal(match.seats.at(-1).rank, count);
    assert.equal(match.seats.at(-1).xp, 0);
    await page.screenshot({ path: `${evidence}/screenshots/${edition}-${count}-podium.png` });
    await page.reload();
    await page.getByRole('button', { name: 'Play Again' }).click();
    const replay = await waitFor(read, save => save.sessionId !== start.sessionId);
    assert.equal(replay.configuration.boardId, arena);
    assert.equal(replay.configuration.profileIds[0], profile);
    if (count > 4) assert.equal(replay.configuration.players[1].difficulty, 'hard');
    assert.deepEqual(await archive(), ledger);
    let legacyResumed = false;
    if (count > 4 && corrected) {
      const old = structuredClone(replay);
      old.revision++;
      old.configuration.boardVersion = 1;
      old.engine.players[0].tokens[0] = finish;
      old.engine.pendingRoll = { playerId: old.engine.players[0].id, dice: 1 };
      await page.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), old);
      await page.reload();
      await board.waitFor();
      const oldFinish = await waitFor(read, save => save.engine.players[0].finished === 1);
      assert.equal(oldFinish.configuration.boardVersion, 1);
      assert.equal(oldFinish.engine.players[0].tokens[0], finish + 1);
      assert.deepEqual(await archive(), ledger);
      legacyResumed = true;
    }
    report.gameplay.push({ count, arena, keyboardRoll: count > 4, touchRelease: corrected && count > 4,
      legacyResumed, offlineFirstBoard: true,
      offlineReload: true, finalRanks: completed.engine.ranking,
      scenario: 'Actual setup plus prepared final exact-home roll', replay: true, exactlyOnceCareer: true });
    if (count === 8 && process.argv.includes('--phase09-reliability')) {
      mkdirSync(`${evidence}/stability`, { recursive: true });
      const before = await read();
      const started = performance.now();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Performance.enable');
      const cycles = Number(process.env.LUDO_QA_RELIABILITY_CYCLES ?? 250);
      assert.ok(Number.isSafeInteger(cycles) && cycles >= 250, 'Expected at least 250 reliability cycles');
      const samples = [];
      let completed = 0;
      try {
        while (completed <= cycles) {
          if (completed % 50 === 0) {
            await cdp.send('HeapProfiler.collectGarbage');
            const { metrics } = await cdp.send('Performance.getMetrics');
            const counters = Object.fromEntries(metrics
              .filter(({ name }) => ['JSHeapUsedSize', 'Nodes', 'JSEventListeners'].includes(name))
              .map(({ name, value }) => [name, value]));
            samples.push({ cycle: completed, counters });
          }
          if (completed === cycles) break;
          await page.getByRole('button', { name: 'Save and exit', exact: true }).click();
          await page.locator('.continue-button').click();
          await board.waitFor();
          const restored = await read();
          assert.equal(restored.sessionId, before.sessionId);
          assert.deepEqual(restored.engine, before.engine);
          completed++;
        }
        assert.deepEqual(await archive(), ledger);
      } finally {
        writeFileSync(`${evidence}/stability/${edition}-offline-save-resume.json`, JSON.stringify({
          edition, count, requested: cycles, completed,
          durationMs: Math.round(performance.now() - started), samples
        }, null, 2) + '\n');
        await cdp.detach();
      }
    } else if (count === 8 && process.argv.includes('--phase08-reliability')) {
      const before = await read();
      const started = performance.now();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Performance.enable');
      const samples = [];
      for (let cycle = 0; cycle <= 80; cycle++) {
        if (cycle > 0) {
          await page.reload();
          await board.waitFor();
          const restored = await read();
          assert.equal(restored.sessionId, before.sessionId);
          assert.deepEqual(restored.engine, before.engine);
        }
        if (cycle % 20 === 0) {
          await cdp.send('HeapProfiler.collectGarbage');
          const { metrics } = await cdp.send('Performance.getMetrics');
          const counters = Object.fromEntries(metrics.filter(m => ['JSHeapUsedSize', 'Nodes', 'JSEventListeners'].includes(m.name))
            .map(metric => [metric.name, metric.value]));
          samples.push({ cycle, counters });
        }
      }
      assert.deepEqual(await archive(), ledger);
      await cdp.detach();
      writeFileSync(`${evidence}/stability/${edition}-offline-reloads.json`, JSON.stringify({ edition, count,
        cycles: 80, stateChanges: 0, duplicateRewards: 0, durationMs: Math.round(performance.now() - started), samples }, null, 2) + '\n');
    }
    await context.close();
  }
  assert.deepEqual(report.pageErrors, []);
  report.status = 'passed';
} catch (error) {
  report.error = error.stack;
  throw error;
} finally {
  writeFileSync(`${evidence}/tests/${edition}-browser.json`, JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  server.close();
}
