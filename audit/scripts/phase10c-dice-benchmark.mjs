import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { waitForPrecache } from '../../scripts/release/wait-for-precache.mjs';

const [platform, edition, directory, output, sourceCommit, countArg = '100'] = process.argv.slice(2);
const count = Number(countArg);
assert.ok(['desktop', 'mobile', 'pwa', 'android'].includes(platform));
assert.ok(['personal', 'commercial'].includes(edition));
assert.ok(Number.isSafeInteger(count) && count > 0);
const native = platform === 'android';
const checkWindow = native && process.argv.includes('--verify-window');
const standalone = platform === 'pwa';
const touch = platform === 'mobile' || standalone;
const pkg = 'com.smvmsoftware.ludoarena' + (edition === 'commercial' ? '.commercial' : '');
const root = path.resolve(directory);
const serial = process.env.ANDROID_SERIAL ?? 'emulator-5554';
const adbPath = path.join(process.env.ANDROID_HOME ?? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'), 'platform-tools', 'adb.exe');
const adb = (...args) => execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', timeout: 45_000 }).trim();
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const began = Date.now();
const report = { platform, edition, sourceCommit, expectedInteractions: count, status: 'RUNNING', samples: [], errors: [], windowChecks: [] };
mkdirSync(path.dirname(output), { recursive: true });
const save = () => writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
const saveKey = 'ludo-arena-save';
let browser, context, page, hostTab, cdp, manifestId, server, airplane, forwarded = false;

function verifyWindow() {
  if (!checkWindow) return;
  const windows = adb('shell', 'dumpsys', 'window', 'windows').split(/\r?\n/);
  const error = windows.find(line => /Window #.*(?:Application Not Responding|Application Error)/.test(line));
  report.windowChecks.push({ samples: report.samples.length, clear: !error, ...(error ? { window: error.trim() } : {}) });
  assert.ok(!error, 'Android displayed a system error over the test surface');
}

async function open() {
  if (native) {
    assert.match(serial, /^emulator-\d+$/);
    assert.match(adb('emu', 'avd', 'name'), /^LudoArena_API36_Phone\b/);
    airplane = adb('shell', 'settings', 'get', 'global', 'airplane_mode_on');
    adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
    adb('install', '-r', root);
    const installed = adb('shell', 'pm', 'path', pkg).replace(/^package:/, '');
    report.artifactSha256 = adb('shell', 'sha256sum', installed).split(/\s+/)[0];
    assert.equal(report.artifactSha256, hash(readFileSync(root)));
    report.androidApi = adb('shell', 'getprop', 'ro.build.version.sdk');
    adb('shell', 'pm', 'clear', pkg);
    adb('shell', 'am', 'start', '-W', '-n', `${pkg}/com.smvmsoftware.ludoarena.MainActivity`);
    adb('forward', 'tcp:9488', `localabstract:webview_devtools_remote_${adb('shell', 'pidof', pkg)}`);
    forwarded = true;
    for (let attempt = 0; attempt < 30 && !browser; attempt++) {
      try { browser = await chromium.connectOverCDP('http://127.0.0.1:9488', { timeout: 2000 }); }
      catch { await delay(250); }
    }
    assert.ok(browser, 'QA WebView DevTools did not connect');
    page = browser.contexts()[0].pages().find(tab => tab.url().startsWith('https://localhost'));
    return;
  }
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
  server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const manifest = readFileSync(path.join(root, 'ngsw.json'));
  report.artifactSha256 = hash(manifest);
  const options = { viewport: touch ? { width: 430, height: 932 } : { width: 1366, height: 768 }, hasTouch: touch };
  if (standalone) {
    mkdirSync('dist/phase-10C', { recursive: true });
    context = await chromium.launchPersistentContext(mkdtempSync('dist/phase-10C/qa-pwa-'), { ...options, channel: 'chrome', headless: true });
    hostTab = context.pages()[0];
  } else {
    browser = await chromium.launch({ channel: 'chrome' });
    context = await browser.newContext(options);
    hostTab = await context.newPage();
  }
  await hostTab.goto(origin);
  await hostTab.locator('.home-screen').waitFor();
  await waitForPrecache(hostTab, Object.keys(JSON.parse(manifest).hashTable));
  if (!standalone) { page = hostTab; return; }
  cdp = await context.newCDPSession(hostTab);
  manifestId = new URL(JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'))).id, origin).href;
  await cdp.send('PWA.install', { manifestId, installUrlOrBundleUrl: origin });
  await cdp.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' });
  await context.setOffline(true);
  [page] = await Promise.all([context.waitForEvent('page'), cdp.send('PWA.launch', { manifestId })]);
  await page.locator('.home-screen').waitFor();
  assert.ok(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches && !navigator.onLine));
}

function instrument() {
  const originalDraw = crypto.getRandomValues.bind(crypto);
  let current;
  const samples = [];
  window.phase10cSamples = samples;
  crypto.getRandomValues = values => {
    if (current && values instanceof Uint32Array && values.length === 1 && current.draws++ === 0) {
      return values.fill(Math.floor((current.face - .5) * 2 ** 32 / 6));
    }
    return originalDraw(values);
  };
  const bridge = window.Capacitor;
  const nativePromise = bridge?.nativePromise;
  if (nativePromise) bridge.nativePromise = function (plugin, method, options) {
    const sample = current;
    const pending = nativePromise.apply(this, arguments);
    if (sample && plugin === 'DurableCheckpoint' && method === 'setItem' && options?.key === 'ludo-arena-save') {
      const data = JSON.parse(options.value);
      if (data.engine.pendingRoll) {
        const write = { start: performance.now(), revision: data.revision };
        sample.checkpoints.push(write);
        pending.then(() => { write.finished = performance.now(); }, () => { write.failed = true; });
      }
    }
    return pending;
  };
  let pointerDown;
  document.addEventListener('pointerdown', event => {
    if (event.isTrusted && event.target.closest('button.dice-3d-stage:enabled')) pointerDown = event.timeStamp;
  }, { capture: true });
  document.addEventListener('click', event => {
    const button = event.target.closest('button.dice-3d-stage:enabled');
    if (!event.isTrusted || !button) return;
    const start = performance.now();
    const lift = button.querySelector('.dice-lift-wrapper');
    const cube = button.querySelector('.dice-cube');
    const priorLift = lift.style.transform, priorSpin = cube.style.transform;
    const sample = { face: samples.length % 6 + 1, pointerDown, eventTime: event.timeStamp, start,
      draws: 0, checkpoints: [], frames: [] };
    current = sample;
    samples.push(sample);
    let previous;
    function frame(time) {
      const now = performance.now();
      if (button.disabled && sample.accepted === undefined) sample.accepted = now;
      if (lift.style.transform !== priorLift && sample.feedback === undefined) sample.feedback = now;
      if (cube.style.transform !== priorSpin && sample.spin === undefined) sample.spin = now;
      if (button.classList.contains('is-rolling')) {
        if (previous !== undefined) sample.frames.push(time - previous);
        previous = time;
      } else if (sample.accepted !== undefined) {
        sample.diceSettled = now;
        sample.movesAvailable = Boolean(document.querySelector('.move-choice:not(:disabled),.hopping-token-stage'));
        current = undefined;
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }, { capture: true });
}

try {
  await open();
  assert.ok(page);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.locator('.home-screen').waitFor();
  report.environment = await page.evaluate(() => ({ userAgent: navigator.userAgent, width: innerWidth,
    height: innerHeight, dpr: devicePixelRatio, platform: navigator.platform, standalone: matchMedia('(display-mode: standalone)').matches }));
  await page.locator('.home-actions button').first().click();
  await page.locator('[name=playerCount]').selectOption('6');
  await page.locator('.start-game-btn').click();
  await page.locator('app-radial-board').waitFor();
  verifyWindow();
  await page.evaluate(instrument);
  const button = page.locator('button.dice-3d-stage:enabled').first();
  const choice = page.locator('.move-choice:not(:disabled)').first();
  for (let i = 0; i < count; i++) {
    if (touch) await button.tap(); else await button.click();
    await page.waitForFunction(index => window.phase10cSamples[index]?.diceSettled !== undefined, i);
    report.samples.push(await page.evaluate(index => window.phase10cSamples[index], i));
    if (await choice.count()) await choice.click();
    await button.waitFor();
    if ((i + 1) % 10 === 0) {
      verifyWindow();
      save();
    }
  }
  let persisted;
  if (native) {
    const load = () => JSON.parse(adb('shell', 'run-as', pkg, 'cat', 'files/ludo-arena-checkpoints/ludo-arena-save.json'));
    for (let i = 0; i < 15 && !persisted; i++) {
      const snapshot = load();
      if (snapshot.engine.stats.totalRolls === count && !snapshot.engine.pendingRoll) persisted = snapshot;
      else await delay(250);
    }
  } else persisted = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
  assert.equal(persisted?.engine.stats.totalRolls, count);
  report.committedRolls = persisted.engine.stats.totalRolls;
  verifyWindow();
  assert.ok(report.samples.every(sample => sample.draws === 1 && sample.feedback !== undefined && sample.spin !== undefined));
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL';
  report.errors.push(error.stack);
  process.exitCode = 1;
} finally {
  report.elapsedMs = Date.now() - began;
  save();
  if (manifestId) await cdp.send('PWA.uninstall', { manifestId }).catch(() => {});
  await context?.close();
  await browser?.close();
  if (forwarded) adb('forward', '--remove', 'tcp:9488');
  if (airplane !== undefined) adb('shell', 'cmd', 'connectivity', 'airplane-mode', airplane === '1' ? 'enable' : 'disable');
  server?.close();
  console.log(platform, edition, report.status, report.samples.length, report.elapsedMs);
}
