import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { waitForPrecache } from '../../scripts/release/wait-for-precache.mjs';
import { prepareTableFinish } from '../../scripts/android/verify-phase07-career.mjs';

const [site, output] = process.argv.slice(2);
const captureGain = process.argv.includes('--capture-gain');
const auditSurfaces = process.argv.includes('--audit-surfaces');
const pathArgument = process.argv.indexOf('--paths');
const pathFixtures = pathArgument === -1 ? null : JSON.parse(readFileSync(process.argv[pathArgument + 1]));
const root = path.resolve(site);
const assets = readFileSync(path.join(root, 'ngsw.json'));
const types = new Map([['.html', 'text/html'], ['.js', 'text/javascript'], ['.css', 'text/css'],
  ['.json', 'application/json'], ['.webmanifest', 'application/manifest+json'], ['.woff2', 'font/woff2'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml']]);
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types.get(path.extname(file)) ?? 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port + '/';
const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest')));
const manifestId = new URL(manifest.id, origin).href;
const report = {
  status: 'FAIL',
  precacheSha256: createHash('sha256').update(assets).digest('hex'),
  samples: [],
  errors: []
};
let context, cdp, installed;
async function inspectSettings(app) {
  const focus = [];
  for (let i = 0; i < 4; i++) {
    await app.keyboard.press('Tab');
    focus.push(await app.evaluate(() => {
      const element = document.activeElement;
      const style = getComputedStyle(element);
      return { label: element.getAttribute('aria-label') || element.getAttribute('name') || element.textContent.trim(),
        insideDialog: Boolean(element.closest('.settings-modal')), visible: element.matches(':focus-visible'),
        outline: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor };
    }));
  }
  const colors = await app.locator('.settings-modal').evaluate(dialog => {
    const rgba = value => /^rgba?\(/.test(value) ? value.match(/[\d.]+/g).map(Number) : null;
    const luminance = (channels) => channels.slice(0, 3).reduce((total, value, index) => {
      const s = value / 255;
      return total + [0.2126, 0.7152, 0.0722][index] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
    }, 0);
    return [...dialog.querySelectorAll('h2,.setting-row')].map(element => {
      const foreground = rgba(getComputedStyle(element).color);
      let background;
      for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        if (style.backgroundImage !== 'none' || style.opacity !== '1') break;
        const color = rgba(style.backgroundColor);
        if (!color || color[3] === 0) continue;
        if (color[3] === undefined || color[3] === 1) background = color;
        break;
      }
      const contrast = foreground && background && (foreground[3] === undefined || foreground[3] === 1)
        ? [luminance(foreground), luminance(background)].sort((a, b) => b - a) : null;
      return { label: [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent.trim()).join(' '), foreground, background,
        ratio: contrast ? Math.round((contrast[0] + .05) / (contrast[1] + .05) * 100) / 100 : null };
    });
  });
  const theme = await app.locator('.app-shell').evaluate(element => element.classList.contains('dark-theme') ? 'dark' : 'light');
  await app.screenshot({ path: output.replace(/\.json$/, `-settings-focus-${theme}.png`) });
  return { theme, focus, colors };
}

function checkPath(points, frames) {
  let progress = 0;
  for (const [row, col] of frames) {
    let closest = { distance: Infinity, progress: 0 };
    for (let index = 0; index < points.length - 1; index++) {
      const [aRow, aCol] = points[index];
      const [bRow, bCol] = points[index + 1];
      const dRow = bRow - aRow, dCol = bCol - aCol;
      const dot = (row - aRow) * dRow + (col - aCol) * dCol;
      const fraction = Math.max(0, Math.min(1, dot / (dRow ** 2 + dCol ** 2)));
      const distance = Math.hypot(row - aRow - fraction * dRow, col - aCol - fraction * dCol);
      if (distance < closest.distance) closest = { distance, progress: index + fraction };
    }
    assert.ok(closest.distance <= 0.002, `Rendered point ${row},${col} is outside the engine path`);
    assert.ok(closest.progress + 0.002 >= progress, 'The token moved backward');
    progress = closest.progress;
  }
  for (const [index, [row, col]] of points.entries()) {
    assert.ok(frames.some(([r, c]) => Math.hypot(row - r, col - c) <= 0.08),
      `No rendered sample at engine waypoint ${index} (${row},${col})`);
  }
}

async function verifyPathFixtures(app) {
  report.paths = [];
  for (const count of new Set(pathFixtures.map(fixture => fixture.count))) {
    await app.locator('.home-actions button').first().tap();
    await app.locator('[name=playerCount]').selectOption(String(count));
    await app.locator('.start-game-btn').tap();
    await app.locator('app-ludo-board,app-radial-board').first().waitFor();
    const seed = await app.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    const dice = app.locator('button.dice-3d-stage:enabled').first();
    for (const [index, fixture] of pathFixtures.filter(fixture => fixture.count === count).entries()) {
      const checkpoint = structuredClone(seed);
      checkpoint.revision += 100 * (index + 1);
      assert.equal(checkpoint.configuration.boardId, fixture.board);
      assert.equal(checkpoint.engine.players[0].color, fixture.color);
      checkpoint.engine.players[0].tokens[0] = fixture.start;
      await app.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), checkpoint);
      await app.reload();
      await dice.waitFor();
      await dice.evaluate((button, face) => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
          ? array.fill(Math.floor((face - 0.5) * 2 ** 32 / 6)) : random(array);
        const probe = { frames: [], trusted: false, tones: [] };
        window.phase10bPath = probe;
        const pitches = new WeakMap();
        const setValue = AudioParam.prototype.setValueAtTime;
        const start = OscillatorNode.prototype.start;
        AudioParam.prototype.setValueAtTime = function (value, ...args) {
          pitches.set(this, value);
          return setValue.call(this, value, ...args);
        };
        OscillatorNode.prototype.start = function (...args) {
          probe.tones.push(pitches.get(this.frequency));
          return start.apply(this, args);
        };
        function frame() {
          const stage = document.querySelector('.hopping-token-stage');
          const position = stage?.style.transform.match(/translate3d\(([-.\d]+)%, ([-.\d]+)%, 0(?:px)?\)/);
          if (position) probe.frames.push([Number(position[2]) / 100, Number(position[1]) / 100]);
          requestAnimationFrame(frame);
        }
        button.addEventListener('click', event => { probe.trusted = event.isTrusted; }, { once: true, capture: true });
        requestAnimationFrame(frame);
      }, fixture.face);
      await dice.tap();
      if (fixture.face === 6) await app.locator('.move-choice').first().tap();
      await app.waitForFunction(() => JSON.parse(localStorage.getItem('ludo-arena-save')).engine.stats.totalMoves === 1);
      const actual = await app.evaluate(() => ({
        ...window.phase10bPath,
        engine: JSON.parse(localStorage.getItem('ludo-arena-save')).engine
      }));
      const takeoffs = actual.tones.filter(pitch => pitch === 440).length;
      const impacts = actual.tones.filter(pitch => pitch === 220).length;
      report.paths.push({ ...fixture, frames: actual.frames, takeoffs, impacts, trusted: actual.trusted,
        finalPosition: actual.engine.players[0].tokens[0], rolls: actual.engine.stats.totalRolls });
      assert.ok(actual.trusted);
      assert.equal(actual.engine.stats.totalRolls, 1);
      assert.equal(actual.engine.players[0].tokens[0], fixture.start + fixture.face);
      checkPath(fixture.points, actual.frames);
    }
    await app.getByRole('button', { name: 'Save and exit', exact: true }).tap();
    await app.locator('.home-screen').waitFor();
    await app.evaluate(() => localStorage.removeItem('ludo-arena-save'));
    await app.reload();
    await app.locator('.home-screen').waitFor();
    console.log(`Verified ${count}-seat standalone paths (${report.paths.length}/${pathFixtures.length})`);
  }
}

async function captureGainLevels(app, seed) {
  await context.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      const result = connect.call(this, destination, ...args);
      if (destination === this.context.destination) {
        const output = this.context.createMediaStreamDestination();
        connect.call(this, output);
        window.phase10bMix = output.stream;
      }
      return result;
    };
  });
  const results = [];
  for (const [index, gain] of [100, 200, 250, 300, 0].entries()) {
    const checkpoint = structuredClone(seed);
    checkpoint.revision += 3000 + 100 * index;
    checkpoint.engine.players[0].tokens[0] = 4;
    await app.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), checkpoint);
    await app.reload();
    await app.getByRole('button', { name: 'Game settings', exact: true }).tap();
    await app.locator('[name=gameplayGain]').fill(String(gain));
    await app.locator('.modal-close').tap();
    await app.waitForFunction(() => !!window.phase10bMix);
    await app.evaluate(() => {
      window.phase10bVoices = 0;
      const play = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        window.phase10bVoices++;
        return play.apply(this, args);
      };
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
        ? array.fill(2 ** 30) : original(array);
      const recorder = new MediaRecorder(window.phase10bMix);
      const chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      window.phase10bFinishMix = () => new Promise(resolve => {
        recorder.onstop = () => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }));
        };
        recorder.stop();
      });
      recorder.start();
    });
    await app.locator('button.dice-3d-stage:enabled').first().tap();
    await app.waitForFunction(() => JSON.parse(localStorage.getItem('ludo-arena-save')).engine.stats.totalRolls === 1);
    const data = await app.evaluate(() => window.phase10bFinishMix());
    const filename = output.replace(/\.json$/, `-gain-${gain}.webm`);
    writeFileSync(filename, Buffer.from(data,'base64'));
    results.push({ gain, filename, bytes: Buffer.from(data,'base64').length,
      oscillatorStarts: await app.evaluate(() => window.phase10bVoices) });
  }
  return results;
}

try {
  context = await chromium.launchPersistentContext(mkdtempSync('dist/phase-10B/pwa-qa-'), {
    channel: 'chrome', headless: true, viewport: { width: 430, height: 932 }, hasTouch: true
  });
  const tab = context.pages()[0];
  await tab.goto(origin);
  await tab.locator('.home-screen').waitFor();
  await waitForPrecache(tab, Object.keys(JSON.parse(assets).hashTable));
  cdp = await context.newCDPSession(tab);
  await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: origin });
  installed = true;
  await cdp.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' });
  await context.setOffline(true);
  for (let launch = 0; launch < 2; launch++) {
    const clock = performance.now();
    const [app] = await Promise.all([context.waitForEvent('page'), cdp.send('PWA.launch', { manifestId })]);
    app.on('pageerror', error => report.errors.push(error.message));
    await app.locator('.home-screen').waitFor();
    assert.ok(await app.evaluate(() => matchMedia('(display-mode: standalone)').matches && !navigator.onLine));
    (report.launchMs ??= []).push(performance.now() - clock);
    if (launch === 0) {
      await app.close();
      continue;
    }
    if (pathFixtures) {
      await verifyPathFixtures(app);
      await app.close();
      continue;
    }
    await app.locator('.home-actions button').first().tap();
    await app.locator('[name=playerCount]').selectOption('4');
    await app.locator('.start-game-btn').tap();
    await app.locator('app-ludo-board').waitFor();
    const seed = await app.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    await app.screenshot({ path: output.replace(/\.json$/, '-board.png') });
    const dice = app.locator('button.dice-3d-stage:enabled').first();
    for (let trial = 0; trial < 12; trial++) {
      const face = trial % 6 + 1;
      const fixture = structuredClone(seed);
      fixture.revision += 100 * (trial + 1);
      fixture.engine.players[0].tokens[0] = 4;
      await app.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), fixture);
      await app.reload();
      await dice.waitFor();
      await dice.evaluate((button, face) => {
        const result = { face, input: null, accepted: null, motion: null, trusted: false, audio: [] };
        window.phase10b = result;
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
          ? array.fill(Math.floor((face - .5) * 2 ** 32 / 6)) : random(array);
        button.addEventListener('click', event => {
          result.input = performance.now();
          result.trusted = event.isTrusted;
        }, { capture: true, once: true });
        const lift = button.querySelector('.dice-lift-wrapper');
        const previous = lift.style.transform;
        function frame() {
          if (result.input !== null && button.disabled && result.accepted === null) result.accepted = performance.now();
          if (result.input !== null && previous !== lift.style.transform) {
            result.motion = performance.now();
            return;
          }
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (...args) {
          result.audio.push({ at: performance.now(), pitch: this.frequency.value, start: args[0] });
          return start.apply(this, args);
        };
      }, face);
      await dice.tap();
      if (face === 6) await app.locator('.move-choice').first().tap();
      await app.waitForFunction(() => JSON.parse(localStorage.getItem('ludo-arena-save')).engine.stats.totalRolls === 1);
      const sample = await app.evaluate(() => window.phase10b);
      assert.ok(sample.trusted && sample.accepted !== null && sample.motion !== null);
      report.samples.push(sample);
    }
    report.surfaces = {};
    async function measure(name, activate, ready) {
      const started = performance.now();
      await activate();
      await ready();
      report.surfaces[name] = performance.now() - started;
    }
    await measure('settings', () => app.getByRole('button', { name: 'Game settings', exact: true }).tap(),
      () => app.getByRole('dialog', { name: 'Game settings' }).waitFor());
    await app.screenshot({ path: output.replace(/\.json$/, '-settings.png') });
    if (auditSurfaces) report.settingsAudit = [await inspectSettings(app)];
    const dark = await app.locator('.app-shell').evaluate(el => el.classList.contains('dark-theme'));
    await measure('theme', () => app.locator('.settings-modal .setting-row').first().locator('button').tap(),
      () => app.waitForFunction(previous => document.querySelector('.app-shell').classList.contains('dark-theme') !== previous, dark));
    if (auditSurfaces) report.settingsAudit.push(await inspectSettings(app));
    report.playerManagementRows = await app.locator('[aria-label="Manage match players"] .match-player-row').count();
    assert.equal(report.playerManagementRows, 4);
    await app.locator('.modal-close').tap();
    await measure('saveAndExit', () => app.getByRole('button', { name: 'Save and exit' }).tap(),
      () => app.locator('.continue-button').waitFor());
    await measure('resume', () => app.locator('.continue-button').tap(),
      () => app.locator('app-ludo-board').waitFor());
    const finished = prepareTableFinish(seed, 56);
    finished.revision += 2000;
    await app.evaluate(save => localStorage.setItem('ludo-arena-save', JSON.stringify(save)), finished);
    await app.reload();
    await app.locator('.winner-card').waitFor();
    await app.screenshot({ path: output.replace(/\.json$/, '-podium.png') });
    await measure('replay', () => app.getByRole('button', { name: 'Play Again' }).tap(),
      () => app.locator('.winner-card').waitFor({ state: 'hidden' }));
    if (captureGain) report.gainCaptures = await captureGainLevels(app, seed);
    await app.close();
  }
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  if (installed) await cdp.send('PWA.uninstall', { manifestId }).catch(() => {});
  await context?.close();
  server.close();
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}
