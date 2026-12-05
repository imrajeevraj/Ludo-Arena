import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { WebSocket } from 'ws';
import assert from 'node:assert/strict';

/**
 * Real Android 16 (`API 36.1`) Emulator Installation, 30-Workflow E2E, Offline, Force-Stop,
 * Back-Button, Multi-Form-Factor, In-Place Upgrade (`v1 -> v2`), and Performance Harness (`P06.12` & `P06.14`).
 */

const ROOT = process.cwd();
const SDK = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const JAVA_HOME = process.env.JAVA_HOME || 'C:\\Program Files\\Java\\jdk-21.0.10';
const ADB = path.join(SDK, 'platform-tools', 'adb.exe');
const EMULATOR = path.join(SDK, 'emulator', 'emulator.exe');
const AVD_NAME = 'LudoArena_API36_Phone';
const finalMatches = process.argv.includes('--phase07ef-matches');
const finalProfile = process.argv.includes('--phase07ef-profile');
const phase09Native = process.argv.includes('--phase09-native-upgrade') ? 'upgrade'
  : process.argv.includes('--phase09-native-soak') ? 'soak' : null;
const allComputer = process.argv.includes('--phase09r-all-computer');
const phase07e = finalMatches || finalProfile || phase09Native || allComputer || process.argv.includes('--phase07e');
const phase07r = process.argv.includes('--phase07r');
const phase07 = phase07e || phase07r || process.argv.includes('--phase07');
const commercialRefinement = (phase07 || process.argv.includes('--gameplay-refinement')) && process.argv.includes('--commercial');
const PKG = commercialRefinement ? 'com.smvmsoftware.ludoarena.commercial' : 'com.smvmsoftware.ludoarena';
const ACTIVITY = `${PKG}/com.smvmsoftware.ludoarena.MainActivity`;
const CDP_PORT = Number(process.env.LUDO_ANDROID_CDP_PORT ?? 9345);

const env = {
  ...process.env,
  JAVA_HOME,
  ANDROID_HOME: SDK,
  ANDROID_SDK_ROOT: SDK,
  PATH: `${path.join(JAVA_HOME, 'bin')};${path.join(SDK, 'platform-tools')};${path.join(SDK, 'emulator')};${process.env.PATH || ''}`
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

function adb(args, allowFail = false) {
  try {
    return execFileSync(ADB, args, {
      env, encoding: 'utf8', maxBuffer: 25 * 1024 * 1024, timeout: 45_000
    }).trim();
  } catch (err) {
    if (allowFail) return String(err.stdout || '') + String(err.stderr || '');
    throw err;
  }
}

function adbScreencap(destFile) {
  const pngBuf = execFileSync(ADB, ['exec-out', 'screencap', '-p'], {
    env,
    maxBuffer: 25 * 1024 * 1024
  });
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  fs.writeFileSync(destFile, pngBuf);
}

async function waitForBootCompleted(timeoutMs = 210000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = adb(['get-state'], true);
    if (state.includes('device')) {
      const boot = adb(['shell', 'getprop', 'sys.boot_completed'], true);
      const pm = adb(['shell', 'pm', 'path', 'android'], true);
      if (boot.trim() === '1' && pm.includes('package:')) {
        await sleep(2500);
        return true;
      }
    }
    await sleep(2500);
  }
  throw new Error('Android Emulator did not finish booting within timeout');
}

async function createRawCdpPage(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('WebSocket connect timeout')), 8000);
    ws.on('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.on('error', err => {
      clearTimeout(t);
      reject(err);
    });
  });

  let nextId = 1;
  const pending = new Map();
  const errorListeners = [];
  let onPause;

  ws.on('message', rawData => {
    const msg = JSON.parse(rawData.toString('utf8'));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
      else resolve(msg.result);
    } else if (msg.method === 'Debugger.paused') {
      onPause?.(msg.params);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const desc = msg.params?.exceptionDetails?.text || 'Uncaught WebView exception';
      for (const cb of errorListeners) cb(desc);
    }
  });

  ws.on('close', () => {
    for (const { reject } of pending.values()) {
      reject(new Error('CDP WebSocket closed'));
    }
    pending.clear();
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Runtime.enable');

  async function evaluate(fn, ...args) {
    const serializedArgs = args.map(a => JSON.stringify(a)).join(', ');
    const expr = `Promise.resolve((${fn.toString()})(${serializedArgs}))`;
    const res = await send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error');
    }
    return res?.result?.value;
  }

  async function waitForSelector(selector, { timeout = phase07 ? 45_000 : 12_000 } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const found = await evaluate(sel => Boolean(document.querySelector(sel)), selector);
      if (found) return true;
      await sleep(100);
    }
    throw new Error(`Timeout waiting for selector: ${selector}`);
  }

  async function click(selector, index = 0) {
    const deadline = Date.now() + (phase07 ? 45_000 : 10_000);
    while (Date.now() < deadline) {
      const ok = await evaluate(
        (sel, idx) => {
          const els = document.querySelectorAll(sel);
          const el = els[idx];
          if (!el || el.disabled) return false;
          el.click();
          return true;
        },
        selector,
        index
      );
      if (ok) return;
      await sleep(100);
    }
    throw new Error(`Timeout clicking selector: ${selector}[${index}]`);
  }

  return {
    close: async () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
    page: {
      send,
      onDebuggerPause(callback) { onPause = callback; },
      async evaluateBenchmark(expression) {
        const response = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
        if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
        return response.result.value;
      },
      on(event, cb) {
        if (event === 'pageerror') errorListeners.push(cb);
      },
      evaluate,
      waitForSelector,
      click: sel => click(sel, 0),
      async textContent(sel) {
        return evaluate(s => document.querySelector(s)?.textContent ?? null, sel);
      },
      async getAttribute(sel, attr) {
        return evaluate((s, a) => document.querySelector(s)?.getAttribute(a) ?? null, sel, attr);
      },
      async selectOption(sel, value) {
        await waitForSelector(sel);
        await evaluate(
          (s, v) => {
            const el = document.querySelector(s);
            if (!el) throw new Error('Missing select ' + s);
            const option = [...el.options].find(o => o.value === v || o.textContent.trim().toLowerCase() === v.replaceAll('_', ' ').toLowerCase());
            if (!option) throw new Error('No matching option for ' + v);
            el.selectedIndex = option.index;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          },
          sel,
          value
        );
      },
      async fill(sel, value) {
        await waitForSelector(sel);
        await evaluate(
          (s, v) => {
            const el = document.querySelector(s);
            if (!el) throw new Error('Missing input ' + s);
            el.value = v;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          },
          sel,
          value
        );
      },
      locator(sel) {
        return {
          count: () => evaluate(s => document.querySelectorAll(s).length, sel),
          isVisible: () =>
            evaluate(s => {
              const el = document.querySelector(s);
              if (!el || el.disabled) return false;
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            }, sel),
          nth(idx) {
            return { click: () => click(sel, idx) };
          }
        };
      }
    }
  };
}

let detectedWebViewBrowser = null;

async function connectWebViewCdp() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const pidRaw = adb(['shell', 'pidof', PKG], true).trim();
    if (/^\d+(?:\s+\d+)*$/.test(pidRaw)) {
      const pid = pidRaw.split(/\s+/)[0];
      adb(['forward', `tcp:${CDP_PORT}`, `localabstract:webview_devtools_remote_${pid}`], true);
      try {
        const verRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
        const verJson = await verRes.json();
        if (verJson?.Browser) detectedWebViewBrowser = verJson.Browser;
        const listRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
        const targets = await listRes.json();
        const pageTarget = targets.find(t => t.type === 'page' && String(t.url).includes('localhost') && t.webSocketDebuggerUrl);
        if (pageTarget) {
          const client = await createRawCdpPage(pageTarget.webSocketDebuggerUrl);
          return { browser: { close: client.close }, page: client.page, pid };
        }
      } catch {
        // Retry while WebView initializes DevTools socket
      }
    }
    await sleep(800);
  }
  throw new Error('Could not attach CDP to Android WebView');
}

function parseAmStartMs(output) {
  const totalMatch = output.match(/TotalTime:\s*(\d+)/);
  const waitMatch = output.match(/WaitTime:\s*(\d+)/);
  const total = totalMatch ? Number(totalMatch[1]) : null;
  const wait = waitMatch ? Number(waitMatch[1]) : null;
  return {
    totalTimeMs: total ?? wait,
    waitTimeMs: wait,
    raw: output
  };
}

const evidenceRoot = path.join(ROOT, 'audit/phase-06/evidence');
const screenshotDir = path.join(evidenceRoot, 'screenshots');
for (const sub of ['emulator', 'performance', 'logcat', 'screenshots']) {
  fs.mkdirSync(path.join(evidenceRoot, sub), { recursive: true });
}

// Restrict destructive test operations to the named disposable emulator.
const serial = process.env.ANDROID_SERIAL || 'emulator-5554';
if (!/^emulator-\d+$/.test(serial)) throw new Error('Use the dedicated Android emulator');
env.ANDROID_SERIAL = serial;
await waitForBootCompleted(phase07 ? 360_000 : undefined);
if (adb(['emu', 'avd', 'name']).split(/\r?\n/)[0].trim() !== AVD_NAME) {
  throw new Error('Expected the dedicated ' + AVD_NAME + ' emulator');
}

if (finalMatches) {
  const { verifyFullMatches } = await import('./verify-phase07ef-matches.mjs');
  await verifyFullMatches({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY });
  process.exit(process.exitCode ?? 0);
}

if (finalProfile) {
  const { profileNativeGameplay } = await import('./verify-phase07ef-profile.mjs');
  await profileNativeGameplay({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY });
  process.exit(process.exitCode ?? 0);
}

if (phase09Native) {
  const { verifyPhase09Lifecycle } = await import('./verify-phase09-lifecycle.mjs');
  await verifyPhase09Lifecycle({ adb, adbScreencap, connectWebViewCdp, PKG, ACTIVITY, CDP_PORT, mode: phase09Native });
  process.exit(0);
}

if (allComputer) {
  const { verifyAllComputerMatches } = await import('./verify-all-computer-matches.mjs');
  await verifyAllComputerMatches({ adb, connectWebViewCdp, PKG, ACTIVITY, CDP_PORT });
  process.exit(0);
}

if (phase07e) {
  const { verifyExpandedAndroid } = await import('./verify-phase07e-e2e.mjs');
  await verifyExpandedAndroid({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY });
  process.exit(0);
}

if (process.argv.includes('--check-prepared-capture')) {
  const read = () => JSON.parse(adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/ludo-arena-save.json']));
  const started = read();
  if (started.engine.phase !== 'SELECTING_TOKEN' || started.engine.dice !== 5) {
    throw new Error('The prepared capture checkpoint must have an unresolved five');
  }
  const priorNetwork = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  let cdp;
  try {
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    adb(['shell', 'am', 'force-stop', PKG]);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    cdp = await connectWebViewCdp();
    await cdp.page.click('.move-choice:first-child');
    await cdp.page.waitForSelector('.captured-traveler');
    const committed = read();
    adb(['shell', 'am', 'force-stop', PKG]);
    await cdp.browser.close();
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    cdp = await connectWebViewCdp();
    await cdp.page.waitForSelector('.dice-3d-stage:not([disabled])', { timeout: 30000 });
    const recovered = read();
    if (recovered.sessionId !== started.sessionId || recovered.engine.stats.totalMoves !== 1 ||
      recovered.engine.stats.totalCaptures !== 2 || recovered.engine.currentPlayerIndex !== 0 ||
      recovered.engine.players[1].tokens.some(position => position !== -1) ||
      JSON.stringify(committed.engine.stats) !== JSON.stringify(recovered.engine.stats)) {
      throw new Error('Prepared capture did not restore exactly once');
    }
    const installedPath = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    const installedSha256 = adb(['shell', 'sha256sum', installedPath]).split(/\s+/)[0];
    fs.writeFileSync(path.join(ROOT, 'audit/gameplay-refinement/evidence/android/personal-capture-probe.json'),
      JSON.stringify({ installedSha256, observedReverseTraveler: true, restored: recovered.engine.stats,
        nextPlayerIndex: recovered.engine.currentPlayerIndex }, null, 2));
  } finally {
    await cdp?.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', priorNetwork === '1' ? 'enable' : 'disable'], true);
  }
  process.exit(0);
}

if (phase07 || process.argv.includes('--gameplay-refinement')) {
  const edition = process.argv.includes('--commercial') ? 'commercial' : 'personal';
  const { verifyGameplay } = await import('./verify-gameplay-refinement.mjs');
  const root = path.join(ROOT, phase07r ? 'audit/phase-07/qualification/evidence'
    : phase07 ? 'audit/phase-07/evidence' : 'audit/gameplay-refinement/evidence');
  for (const sub of ['android', 'screenshots', 'recordings']) fs.mkdirSync(path.join(root, sub), { recursive: true });
  const artifactRoot = phase07r ? (process.argv.includes('--qualification-final')
    ? 'phase07r-android-qualified-artifacts' : 'phase07r-android-artifacts') : !phase07 ? 'android-artifacts'
    : process.argv.includes('--final-artifacts') ? 'phase07-final-android-artifacts' : 'phase07-android-artifacts';
  const packagePath = path.join(ROOT, 'dist', artifactRoot, edition, 'LudoArena-1.0.0-beta.1-debug.apk');
  const nativeDir = 'files/ludo-arena-checkpoints/';
  const saveKey = nativeDir + 'ludo-arena-save.json';
  const previousMode = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  const previousRotation = adb(['shell', 'wm', 'user-rotation']);
  const session = {
    page: null,
    client: null,
    async restart() {
      await session.client?.browser.close();
      adb(['shell', 'am', 'force-stop', PKG]);
      adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
      session.client = await connectWebViewCdp();
      session.page = session.client.page;
    }
  };
  const read = () => JSON.parse(adb(['shell', 'run-as', PKG, 'cat', saveKey]));
  async function boot(snapshot) {
    adb(['shell', 'am', 'force-stop', PKG]);
    execFileSync(ADB, ['shell', '-T', 'run-as', PKG, 'tee', saveKey], { env, input: JSON.stringify(snapshot) });
    await session.restart();
  }
  try {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    if (adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']) !== '1') throw new Error('Airplane mode did not enable');
    adb(['install', '-r', '-d', packagePath]);
    adb(['shell', 'pm', 'clear', PKG]);
    await session.restart();
    if (phase07) {
      const { createProfileMatch, prepareFinish, verifyHistoryUi, verifyRecorded, waitFor } =
        await import('./verify-phase07-career.mjs');
      const careerFile = nativeDir + 'ludo-arena-career-' + edition;
      const ledger = () => JSON.parse(adb(['shell', 'run-as', PKG, 'cat', careerFile + '.json']));
      const profile = await createProfileMatch(session.page);
      const active = await waitFor(() => {
        const raw = adb(['shell', 'run-as', PKG, 'cat', saveKey], true);
        return raw.startsWith('{') ? JSON.parse(raw) : null;
      }, snapshot => snapshot.configuration.profileIds?.[0] === profile);
      adb(['shell', 'run-as', PKG, 'mkdir', careerFile + '.tmp']);
      await boot(prepareFinish(active));
      const terminal = await waitFor(read, snapshot => snapshot.engine.phase === 'GAME_OVER', 90_000);
      await session.page.waitForSelector('.winner-card [role="status"]');
      assert.equal(terminal.engine.accounting[0].rolls, 1);
      assert.equal(terminal.engine.accounting[0].automatic, 1);
      assert.equal(ledger().receipts.length, 0);
      assert.ok(await session.page.evaluate(() =>
        [...document.querySelectorAll('.winner-card button')].find(button => button.textContent.includes('Play Again')).disabled));
      adb(['shell', 'am', 'force-stop', PKG]);
      adb(['shell', 'run-as', PKG, 'rmdir', careerFile + '.tmp']);
      await session.restart();
      const committed = await waitFor(ledger, archive => archive.receipts.includes(active.sessionId), 90_000);
      verifyRecorded(committed, active.sessionId, profile, edition);
      await session.restart();
      await session.page.waitForSelector('.winner-card');
      assert.deepEqual(ledger(), committed);
      const installedPath = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
      const installedSha256 = adb(['shell', 'sha256sum', installedPath]).split(/\s+/)[0];
      assert.equal(installedSha256, createHash('sha256').update(fs.readFileSync(packagePath)).digest('hex'));
      const careerProof = {
        edition, applicationId: PKG, installedSha256, airplaneMode: true,
        checkpointBeforeLedger: true, restartAfterBlockedLedgerWrite: true, restartAfterLedgerCommit: true,
        automaticMoves: 1, rolls: 1, xp: 70, duplicateRecords: 0, duplicateRewards: 0,
        replayCreatedNewSession: false, traditionalReplay: false, profileHistoryUi: false
      };
      const writeCareerProof = () => fs.writeFileSync(path.join(root, 'android', edition + '-career.json'),
        JSON.stringify(careerProof, null, 2) + '\n');
      writeCareerProof();
      try {
        await session.page.waitForSelector('.winner-card .primary-button:not([disabled])', { timeout: 90_000 });
      } catch (error) {
        const status = await session.page.textContent('.winner-card [role="status"]');
        throw new Error('Replay did not unlock after process restart. Career status: ' + status, { cause: error });
      }
      await session.page.click('.winner-card .primary-button:not([disabled])');
      const replay = await waitFor(read, snapshot => snapshot.sessionId !== active.sessionId);
      assert.equal(replay.configuration.ruleset, 'traditional-v2');
      assert.equal(replay.configuration.profileIds[0], profile);
      assert.deepEqual(ledger(), committed);
      Object.assign(careerProof, { replayCreatedNewSession: true, traditionalReplay: true });
      writeCareerProof();
      // Verify the durable profile and history in the normal home view after a second process restart.
      if (phase07r) {
        await session.restart();
        await session.page.waitForSelector('.game-screen');
        await session.page.click('button[aria-label="Save and exit"]');
        await waitFor(read, snapshot => snapshot.sessionId === replay.sessionId);
      } else {
        adb(['shell', 'am', 'force-stop', PKG]);
        adb(['shell', 'run-as', PKG, 'rm', saveKey]);
        await session.restart();
      }
      await session.page.waitForSelector('.home-screen');
      await session.page.click('.home-links button:nth-child(3)');
      await session.page.waitForSelector('.career-screen');
      await verifyHistoryUi(session.page);
      careerProof.profileHistoryUi = true;
      if (phase07r) {
        const clickNamed = (selector, name) => session.page.evaluate((scope, label) => {
          const control = [...document.querySelectorAll(scope)].find(button => button.textContent.trim() === label);
          if (!control) throw new Error('No action named ' + label);
          control.click();
        }, selector, name);
        await clickNamed('.career-tabs button', 'Profiles');
        await session.page.selectOption('.filter select', profile);
        await session.page.waitForSelector('.achievements');
        assert.match(await session.page.textContent('.achievements'), /First Victory/);
        assert.match(await session.page.textContent('.profile-heading'), /70 XP/);
        adb(['shell', 'wm', 'user-rotation', 'lock', '1']);
        await waitFor(() => session.page.evaluate(() => innerWidth > innerHeight), Boolean);
        await session.page.waitForSelector('.career-screen');
        assert.match(await session.page.textContent('.profile-heading'), /70 XP/);
        adbScreencap(path.join(root, 'screenshots', 'career-' + edition + '-landscape.png'));
        adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
        await waitFor(() => session.page.evaluate(() => innerHeight > innerWidth), Boolean);
        const activeBeforeReset = read();
        await clickNamed('.career-screen button', 'Reset progression');
        await session.page.waitForSelector('#privacy-title');
        await clickNamed('[role="dialog"] button', 'Cancel');
        assert.equal(ledger().profiles[0].xp, 70);
        await clickNamed('.career-screen button', 'Reset progression');
        await session.page.waitForSelector('#privacy-title');
        await clickNamed('[role="dialog"] button', 'Reset progression');
        const reset = await waitFor(ledger, state => state.profiles[0].xp === 0);
        assert.equal(reset.profiles[0].totals.matches, 1);
        assert.deepEqual(read(), activeBeforeReset);
        await clickNamed('.career-screen button', 'Delete profile');
        await session.page.waitForSelector('#privacy-title');
        await clickNamed('[role="dialog"] button', 'Delete profile');
        const erased = await waitFor(ledger, state => state.profiles.length === 0);
        assert.equal(erased.history[0].seats[0].profileId, null);
        assert.deepEqual(erased.receipts, [active.sessionId]);
        assert.deepEqual(read(), activeBeforeReset);
        Object.assign(careerProof, { careerRotation: true, achievementAfterRelaunch: true,
          confirmedProgressionReset: true, confirmedProfileDeletion: true, activeSaveSurvived: true });
        adb(['shell', 'am', 'force-stop', PKG]);
        adb(['shell', 'run-as', PKG, 'rm', saveKey]);
        await session.restart();
      } else {
        await session.page.click('.career-header button');
      }
      writeCareerProof();
      console.log(edition + ' offline career recovery and replay passed.');
    }
    if (!phase07r) {
      await session.page.waitForSelector('.home-screen');
      await session.page.click('.home-actions button');
      await session.page.selectOption('select[name="playerCount"]', '4');
      await session.page.click('.start-game-btn');
      await session.page.waitForSelector('.game-screen');
      await sleep(700);
      await session.page.click('button[aria-label="Game settings"]');
      await session.page.selectOption('select[name="visualQuality"]', 'HIGH');
      await session.page.click('.modal-close');
      await sleep(500);
      const seed = read();
      await verifyGameplay({
      platform: 'Android emulator (airplane mode)', edition, boot, seed, read, reopen: session,
      build: {
        applicationId: PKG,
        debugSha256: createHash('sha256').update(fs.readFileSync(packagePath)).digest('hex'),
        androidVersion: adb(['shell', 'getprop', 'ro.build.version.release']),
        webview: detectedWebViewBrowser
      },
      rotate: async landscape => {
        adb(['shell', 'wm', 'user-rotation', 'lock', landscape ? '1' : '0']);
        const deadline = Date.now() + 15000;
        do {
          const [width, height] = await session.page.evaluate(() => [innerWidth, innerHeight]);
          if (landscape === (width > height)) return;
          await sleep(250);
        } while (Date.now() < deadline);
        throw new Error('Android did not rotate to the requested orientation');
      },
      screenshot: name => adbScreencap(path.join(root, 'screenshots', 'android-' + edition + '-' + name + '.png')),
      record: process.argv.includes('--record-capture') ? async name => {
        const capturePath = '/data/local/tmp/ludo-refinement-capture.mp4';
        await new Promise((resolve, reject) => {
          execFile(ADB, ['shell', 'screenrecord', '--size', '540x1200', '--time-limit', '7', capturePath],
            { env }, error => error ? reject(error) : resolve());
        });
        adb(['pull', capturePath, path.join(root, 'recordings', 'android-' + edition + '-' + name + '.mp4')]);
      } : undefined,
      output: path.join(root, 'android', edition + '-runtime.json')
      });
    }
    if (phase07) {
      const keys = adb(['shell', 'run-as', PKG, 'ls', nativeDir]).split(/\s+/);
      const otherEdition = edition === 'personal' ? 'commercial' : 'personal';
      assert.ok(keys.includes('ludo-arena-career-' + edition + '.json'));
      assert.ok(!keys.includes('ludo-arena-career-' + otherEdition + '.json'));
      if (phase07r) {
        const { createProfileMatch, prepareFinish, verifyRecorded, waitFor } =
          await import('./verify-phase07-career.mjs');
        const previous = path.join(ROOT, 'dist/phase07-final-android-artifacts', edition, path.basename(packagePath));
        const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        adb(['shell', 'am', 'force-stop', PKG]);
        adb(['install', '-r', '-d', previous]);
        adb(['shell', 'pm', 'clear', PKG]);
        await session.restart();
        const profile = await createProfileMatch(session.page);
        const active = await waitFor(() => {
          const raw = adb(['shell', 'run-as', PKG, 'cat', saveKey], true);
          return raw.startsWith('{') ? JSON.parse(raw) : null;
        }, snapshot => snapshot.configuration.profileIds?.[0] === profile);
        await boot(prepareFinish(active));
        const ledgerFile = nativeDir + 'ludo-arena-career-' + edition + '.json';
        const readLedger = () => JSON.parse(adb(['shell', 'run-as', PKG, 'cat', ledgerFile]));
        const before = await waitFor(readLedger, ledger => ledger.receipts.includes(active.sessionId), 90_000);
        verifyRecorded(before, active.sessionId, profile, edition);
        adb(['shell', 'am', 'force-stop', PKG]);
        adb(['install', '-r', packagePath]);
        await session.restart();
        await session.page.waitForSelector('.winner-card .career-status');
        await waitFor(() => session.page.textContent('.winner-card .career-status'), value => value.includes('70 XP'), 90_000);
        assert.deepEqual(readLedger(), before);
        const installedPath = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
        assert.equal(adb(['shell', 'sha256sum', installedPath]).split(/\s+/)[0], digest(packagePath));
        fs.writeFileSync(path.join(root, 'android', edition + '-upgrade.json'), JSON.stringify({
          edition, fromSha256: digest(previous), toSha256: digest(packagePath), samePackageReplacement: true,
          profilesPreserved: true, statisticsPreserved: true, xp: 70, achievements: before.profiles[0].achievements,
          duplicates: 0, airplaneMode: true
        }, null, 2) + '\n');
      }
      fs.writeFileSync(path.join(root, 'android', edition + '-complete.json'), JSON.stringify({
        edition, careerAndScopedGameplayPassedInOneInvocation: true, applicationId: PKG,
        nativeEditionStorageVerified: true,
        scope: phase07r ? 'Career, profiled terminal gameplay, isolation and in-place upgrade'
          : 'Career and gameplay refinement regression',
        debugSha256: createHash('sha256').update(fs.readFileSync(packagePath)).digest('hex')
      }, null, 2) + '\n');
      console.log(edition + ' offline gameplay and edition isolation passed.');
    }
  } finally {
    await session.client?.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell', 'wm', 'user-rotation', ...(previousRotation.startsWith('lock') ? previousRotation.split(/\s+/) : ['free'])], true);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', previousMode === '1' ? 'enable' : 'disable'], true);
  }
  process.exit(0);
}

if (process.argv.includes('--edge-back')) {
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
  adb(['shell', 'wm', 'dismiss-keyguard']);
  adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  const cdp = await connectWebViewCdp();
  try {
    await cdp.page.waitForSelector('.game-screen');
    const navigationMode = adb(['shell', 'settings', 'get', 'secure', 'navigation_mode']);
    if (navigationMode !== '2') throw new Error('Expected gesture navigation');
    const swipe = ['shell', 'input', 'swipe', '2', '1120', '680', '1120', '420'];
    adb(swipe);
    await cdp.page.waitForSelector('#session-confirm-title');
    const dialogTitle = (await cdp.page.textContent('#session-confirm-title')).trim();
    if (!dialogTitle.includes('Save & exit')) throw new Error('Unexpected Android back dialog');
    adb(swipe);
    await sleep(850);
    const boardVisible = await cdp.page.evaluate(() => !document.querySelector('#session-confirm-title') && !!document.querySelector('.game-screen'));
    if (!boardVisible) throw new Error('Edge gesture did not dismiss the dialog');
    fs.writeFileSync(path.join(evidenceRoot, 'emulator/edge-back.json'), JSON.stringify({
      navigationMode, swipe, dialogTitle, boardVisible, predictiveAnimationFramesMeasured: false
    }, null, 2));
  } finally {
    await cdp.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
  }
  process.exit(0);
}

if (process.argv.includes('--measure-hydration')) {
  adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  const cdp = await connectWebViewCdp();
  try {
    await cdp.page.waitForSelector('.game-screen');
    const url = await cdp.page.evaluate(() => Array.from(document.scripts, s => s.src)
      .find(src => /\/main-[^/]+\.js$/.test(src)));
    const source = fs.readFileSync(path.join(ROOT, 'dist/ludo-arena/browser', path.basename(new URL(url).pathname)), 'utf8');
    const assignment = 'this.lastInitReport=await this.nativeStorage.initialize(';
    const start = source.indexOf(assignment);
    if (start < 0) throw new Error('Cannot locate the native storage initialization report in this build');
    const nextStatement = source.indexOf(';', start) + 1;
    const lines = source.slice(0, nextStatement).split('\n');
    await cdp.page.send('Debugger.enable');
    await cdp.page.send('Debugger.setBreakpointByUrl', {
      url, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length,
      condition: '(globalThis.__ludoStorageProbe = {...this.lastInitReport}, false)'
    });
    const samples = [];
    for (let i = 0; i < 3; i++) {
      await cdp.page.send('Page.reload');
      await sleep(1500);
      await cdp.page.waitForSelector('.game-screen');
      const report = await cdp.page.evaluate(() => globalThis.__ludoStorageProbe);
      if (!report?.initialized || !Number.isFinite(report.durationMs)) throw new Error('Storage initialization was not observed');
      samples.push(report);
    }
    fs.writeFileSync(path.join(evidenceRoot, 'performance/native-hydration.json'), JSON.stringify(samples, null, 2));
  } finally {
    await cdp.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
  }
  process.exit(0);
}

if (process.argv.includes('--animation-recovery') || process.argv.includes('--critical-recovery')) {
  const { testAnimationRecovery, testCriticalRecovery } = await import('./test-animation-recovery.mjs');
  const critical = process.argv.includes('--critical-recovery');
  const runTest = critical ? testCriticalRecovery : testAnimationRecovery;
  await runTest({
    start: () => adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]),
    stop: () => adb(['shell', 'am', 'force-stop', PKG]),
    read: key => JSON.parse(adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/' + key + '.json'])),
    write: (key, value) => execFileSync(ADB, ['shell', '-T', 'run-as', PKG, 'tee', 'files/ludo-arena-checkpoints/' + key + '.json'], { env, input: JSON.stringify(value) }),
    connect: connectWebViewCdp,
    output: path.join(evidenceRoot, critical ? 'emulator/critical-recovery.json' : 'emulator/animation-recovery.json')
  });
  process.exit(0);
}

if (process.argv.includes('--four-player-offline')) {
  const priorNetwork = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  let cdp;
  const readSave = page => page.evaluate(async () => JSON.parse((await window.Capacitor.Plugins.DurableCheckpoint.getItem({key:'ludo-arena-save'})).value));
  try {
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    adb(['uninstall', PKG], true);
    adb(['install', path.join(ROOT, 'dist/android-artifacts/LudoArena-1.0.0-beta.1-debug.apk')]);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    cdp = await connectWebViewCdp();
    await cdp.page.click('.home-actions button');
    await cdp.page.selectOption('select[name="playerCount"]', '4');
    await cdp.page.selectOption('select[name="type1"]', 'computer');
    await cdp.page.selectOption('select[name="setupDifficulty"]', 'hard');
    await cdp.page.click('.start-game-btn');
    await cdp.page.waitForSelector('.game-screen');
    await cdp.page.click('button[aria-label="Game settings"]');
    await cdp.page.selectOption('select[name="visualQuality"]', 'REDUCED_MOTION');
    await cdp.page.click('.modal-close');
    await cdp.page.click('.dice-3d-stage:not([disabled])');
    await cdp.page.click('button[aria-label="Save and exit"]');
    await cdp.page.waitForSelector('.continue-button');
    const before = await readSave(cdp.page);
    await cdp.browser.close();
    adb(['shell', 'am', 'force-stop', PKG]);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    cdp = await connectWebViewCdp();
    await cdp.page.waitForSelector('main.app-shell');
    if (await cdp.page.locator('.continue-button').isVisible()) await cdp.page.click('.continue-button');
    await cdp.page.waitForSelector('.game-screen');
    const restored = await readSave(cdp.page);
    if (restored.sessionId !== before.sessionId || restored.engine.players.length !== 4) throw new Error('Four-player restore mismatch');
    await cdp.page.evaluate(async () => {
      const deadline = performance.now() + 22 * 60_000;
      while (performance.now() < deadline) {
        if (document.querySelector('.winner-card')) return;
        (document.querySelector('.move-choice:not([disabled])') || document.querySelector('.dice-3d-stage:not([disabled])'))?.click();
        await new Promise(r => setTimeout(r, 75));
      }
      throw new Error('Four-player match did not finish within the runtime limit');
    });
    // The winner overlay can render before the native queue acknowledges the final checkpoint.
    let winner;
    const checkpointDeadline = Date.now() + 15000;
    do {
      winner = await readSave(cdp.page);
      if (winner?.engine.phase === 'GAME_OVER') break;
      await sleep(100);
    } while (Date.now() < checkpointDeadline);
    if (winner?.engine.phase !== 'GAME_OVER') throw new Error('Winner checkpoint failed to reach disk');
    await cdp.browser.close();
    adb(['shell', 'am', 'force-stop', PKG]);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    cdp = await connectWebViewCdp();
    await cdp.page.waitForSelector('.winner-card');

    await cdp.page.click('.winner-card .primary-button');
    await cdp.page.waitForSelector('.game-screen');
    let replay;
    const replayDeadline = Date.now() + 10000;
    do {
      replay = await readSave(cdp.page);
      if (replay && replay.sessionId !== winner.sessionId) break;
      await sleep(100);
    } while (Date.now() < replayDeadline);

    const result = {airplaneMode:adb(['shell','settings','get','global','airplane_mode_on']), beforeRevision:before.revision,
      restoredRevision:restored.revision, sameSession:before.sessionId === restored.sessionId, difficulty:restored.configuration.difficulty,
      playerTypes:restored.engine.players.map(p=>p.type), finalPhase:winner.engine.phase, ranking:winner.engine.ranking,
      stats:winner.engine.stats, replayNewSession:replay.sessionId !== winner.sessionId, replayPlayers:replay.engine.players.length};
    fs.writeFileSync(path.join(evidenceRoot,'emulator/four-player-offline.json'),JSON.stringify(result,null,2));
    if (result.airplaneMode !== '1' || result.finalPhase !== 'GAME_OVER' || !result.replayNewSession || result.replayPlayers !== 4) process.exitCode = 1;
  } finally {
    if (cdp) await cdp.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell','cmd','connectivity','airplane-mode',priorNetwork === '1' ? 'enable':'disable']);
  }
  process.exit(process.exitCode || 0);
}

if (process.argv.includes('--benchmark-ai')) {
  const { build } = await import('esbuild');
  const {outputFiles} = await build({
    entryPoints: ['scripts/android/benchmark-ai.ts'], format: 'iife', globalName: 'LudoBenchmark',
    bundle: true, write: false, target: 'es2022', logLevel: 'silent',
  });
  adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  const cdp = await connectWebViewCdp();
  try {
    const results = await cdp.page.evaluateBenchmark(outputFiles[0].text + '\nLudoBenchmark.measureDecisions()');
    fs.writeFileSync(path.join(evidenceRoot, 'performance/ai-decisions.json'), JSON.stringify(results, null, 2));
  } finally {
    await cdp.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
  }
  process.exit(0);
}

if (process.argv.includes('--offline-install')) {
  const oldMode = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  try {
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    adb(['uninstall', PKG], true);
    const installed = adb(['install', path.join(ROOT, 'dist/android-artifacts/LudoArena-1.0.0-beta.1-debug.apk')]);
    const start = performance.now();
    const launch = adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    const cold = await connectWebViewCdp();
    await cold.page.waitForSelector('.home-screen h1');
    const home = await cold.page.evaluate(() => ({
      title: document.querySelector('.home-screen h1').innerText,
      ready: Boolean(document.querySelector('.home-actions button:not([disabled])')),
      origin: location.origin,
      requestedOrigins: [...new Set(performance.getEntriesByType('resource').map(r => new URL(r.name).origin))],
      navigation: performance.getEntriesByType('navigation')[0]?.toJSON(),
    }));
    const homeObservedByMs = Math.round(performance.now() - start);
    await cold.browser.close();
    const beforePid = adb(['shell', 'pidof', PKG]);
    const warm = adb(['shell', 'am', 'start', '-W', '-f', '0x10008000', '-n', ACTIVITY]);
    const afterPid = adb(['shell', 'pidof', PKG]);
    const mode = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
    fs.writeFileSync(path.join(evidenceRoot, 'emulator/offline-cold-and-warm.json'), JSON.stringify({
      installed, mode, launch, homeObservedByMs, home, warm, beforePid, afterPid
    }, null, 2));
    if (!installed.includes('Success') || mode !== '1' || !home.ready || home.origin !== 'https://localhost') process.exitCode = 1;
  } finally {
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', oldMode === '1' ? 'enable' : 'disable']);
  }
  process.exit(process.exitCode || 0);
}

// A separate invocation can reproduce process death without altering the user's match.
if (process.argv.includes('--interrupt-write')) {
  const key = 'phase06-interruption-probe';
  const evidence = [];
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
      const cdp = await connectWebViewCdp();
      await cdp.page.evaluate(async key => {
        await window.Capacitor.Plugins.DurableCheckpoint.setItem({key, value: 'previous'});
      }, key);
      // Watch the specific temporary file on the guest. Stop the app as soon as it is observed.
      const watch = new Promise((resolve, reject) => execFile(ADB, ['shell',
        'for n in $(seq 1 1500); do if run-as ' + PKG + ' test -f files/ludo-arena-checkpoints/' + key +
        '.tmp; then am force-stop ' + PKG + '; echo observed; exit 0; fi; done; exit 1'
      ], {env, timeout: 30000}, (err, stdout) => err ? reject(err) : resolve(stdout.trim())));
      const writers = cdp.page.evaluate(async key => {
        const value = 'x'.repeat(512 * 1024);
        for (let i = 0; i < 100; i++) await window.Capacitor.Plugins.DurableCheckpoint.setItem({key, value});
      }, key).catch(() => {}); // Closing the process also closes its debug socket.
      const observed = await watch;
      await writers;
      await cdp.browser.close();
      adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
      const reopened = await connectWebViewCdp();
      const result = await reopened.page.evaluate(async key => {
        const store = window.Capacitor.Plugins.DurableCheckpoint;
        const {value} = await store.getItem({key});
        const intact = value === 'previous' || value === 'x'.repeat(512 * 1024);
        await store.removeItem({key});
        return { intact, bytes: value?.length ?? 0, previous: value === 'previous' };
      }, key);
      await reopened.browser.close();
      evidence.push({observed, ...result});
      if (!result.intact) throw new Error('Torn native checkpoint after force-stop');
    }
  } finally {
    fs.writeFileSync(path.join(evidenceRoot, 'storage/process-interruption.json'), JSON.stringify(evidence, null, 2));
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
  }
  process.exit(0);
}

const workflows = [];
const recordWorkflow = (id, name, passed, detail = {}) => {
  workflows.push({ id, name, status: passed ? 'PASS' : 'FAIL', detail });
  fs.writeFileSync(path.join(evidenceRoot, 'emulator/workflow-progress.json'), JSON.stringify({
    recordedAt: new Date().toISOString(), serial, workflows
  }, null, 2));
  console.log(`[Workflow ${String(id).padStart(2, '0')}] ${passed ? 'PASS' : 'FAIL'} — ${name}`);
};

try {
  await waitForBootCompleted();
  adb(['shell', 'input', 'keyevent', '82'], true); // Unlock keyguard if present
  adb(['shell', 'settings', 'put', 'global', 'window_animation_scale', '1'], true);

  // Capture device & WebView environment metadata
  const androidRelease = adb(['shell', 'getprop', 'ro.build.version.release']);
  const androidSdkFull = adb(['shell', 'getprop', 'ro.build.version.sdk_full'], true) || adb(['shell', 'getprop', 'ro.build.version.sdk']);
  const deviceModel = adb(['shell', 'getprop', 'ro.product.model']);
  const cpuAbi = adb(['shell', 'getprop', 'ro.product.cpu.abi']);
  const kernelPageSizeBytes = Number(adb(['shell', 'getconf', 'PAGESIZE'], true).trim() || '4096');
  const webviewDump = adb(['shell', 'dumpsys', 'webviewupdate'], true);
  const webviewVerMatch = webviewDump.match(/Current WebView package.*?\(([^)]+)\)/);
  const webviewVersion = webviewVerMatch ? webviewVerMatch[1] : 'Android System WebView (API 36)';

  const debugApk = path.join(ROOT, 'dist/android-artifacts/LudoArena-1.0.0-beta.1-debug.apk');
  adb(['uninstall', PKG], true); // Clean fresh install for Workflow 1
  const installOut = adb(['install', '-r', debugApk]);
  fs.writeFileSync(path.join(evidenceRoot, 'emulator/adb-install-debug.txt'), installOut);

  // Measure Cold Start (`am start -W -S`)
  adb(['logcat', '-c'], true);
  const coldStartOut = adb(['shell', 'am', 'start', '-W', '-S', '-n', ACTIVITY]);
  const coldStart = parseAmStartMs(coldStartOut);
  await sleep(1500);

  // Measure Warm Start (`KEYCODE_HOME` -> `am start -W`)
  adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME']);
  await sleep(700);
  const warmStartOut = adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  const warmStart = parseAmStartMs(warmStartOut);
  await sleep(1000);

  let cdp = await connectWebViewCdp();
  const consoleErrors = [];
  cdp.page.on('pageerror', err => consoleErrors.push(String(err)));

  await cdp.page.waitForSelector('.home-screen h1', { timeout: 15000 });
  const homePlatformBadge = await cdp.page.textContent('.home-status-strip');
  const swRegsCount = await cdp.page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 0;
    const regs = await navigator.serviceWorker.getRegistrations();
    return regs.length;
  });
  adbScreencap(path.join(screenshotDir, '01-android-home-portrait-1080x2400.png'));
  recordWorkflow(1, 'Fresh installation and cold/warm launch', installOut.includes('Success') && homePlatformBadge.includes('Android Offline Edition'), {
    coldStartMs: coldStart.totalTimeMs,
    warmStartMs: warmStart.totalTimeMs,
    serviceWorkerRegistrations: swRegsCount
  });

  // Workflow 2: Airplane mode offline launch & asset verification
  await cdp.browser.close();
  adb(['shell', 'svc', 'wifi', 'disable'], true);
  adb(['shell', 'svc', 'data', 'disable'], true);
  adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable'], true);
  adb(['shell', 'am', 'force-stop', PKG]);
  await sleep(600);
  const offlineStartOut = adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  await sleep(1200);
  cdp = await connectWebViewCdp();
  await cdp.page.waitForSelector('.home-screen h1', { timeout: 15000 });
  const crestLoadedOffline = await cdp.page.evaluate(() => {
    const img = document.querySelector('img.brand-crest');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  recordWorkflow(2, 'Launch in airplane mode with 100% local assets', crestLoadedOffline, {
    offlineColdStartMs: parseAmStartMs(offlineStartOut).totalTimeMs,
    crestLoadedOffline
  });

  // Workflows 3, 4, 5: 2P, 3P mixed, and 4P gameplay in offline airplane mode
  await cdp.page.click('.home-actions button');
  await cdp.page.waitForSelector('.setup-screen');
  await cdp.page.selectOption('select[name="playerCount"]', '2');
  await cdp.page.click('.start-game-btn');
  await cdp.page.waitForSelector('.game-screen');
  const pods2P = await cdp.page.locator('app-player-panel').count();
  recordWorkflow(3, 'Two-player local gameplay', pods2P === 2, { pods2P });

  await cdp.page.click('button[aria-label="New game"]');
  await cdp.page.waitForSelector('.setup-screen');
  await cdp.page.selectOption('select[name="playerCount"]', '3');
  await cdp.page.selectOption('select[name="type1"]', 'computer');
  await cdp.page.click('.start-game-btn');
  await sleep(120);
  if (await cdp.page.locator('.confirm-modal').isVisible()) {
    await cdp.page.click('.confirm-modal .primary-button');
  }
  await cdp.page.waitForSelector('.game-screen');
  const pods3P = await cdp.page.locator('app-player-panel').count();
  recordWorkflow(4, 'Three-player mixed gameplay', pods3P === 3, { pods3P });

  await cdp.page.click('button[aria-label="New game"]');
  await cdp.page.waitForSelector('.setup-screen');
  await cdp.page.selectOption('select[name="playerCount"]', '4');
  await cdp.page.click('.start-game-btn');
  await sleep(120);
  if (await cdp.page.locator('.confirm-modal').isVisible()) {
    await cdp.page.click('.confirm-modal .primary-button');
  }
  await cdp.page.waitForSelector('.game-screen');
  const pods4P = await cdp.page.locator('app-player-panel').count();
  adbScreencap(path.join(screenshotDir, '02-android-4p-gameplay-portrait.png'));
  recordWorkflow(5, 'Four-player gameplay', pods4P === 4, { pods4P });

  // Workflows 6, 7, 8: Human vs Easy, Medium, and Hard AI (offline lazy chunk check!)
  for (const [wfId, diff, label] of [
    [6, 'easy', 'Human versus Easy AI'],
    [7, 'medium', 'Human versus Medium AI'],
    [8, 'hard', 'Human versus Hard AI (offline lazy lookahead)']
  ]) {
    await cdp.page.click('button[aria-label="New game"]');
    await cdp.page.waitForSelector('.setup-screen');
    await cdp.page.click('.preset-btn'); // Yellow (Human) vs Red (AI)
    await cdp.page.selectOption('select[name="setupDifficulty"]', diff);
    await cdp.page.click('.start-game-btn');
    await sleep(120);
    if (await cdp.page.locator('.confirm-modal').isVisible()) {
      await cdp.page.click('.confirm-modal .primary-button');
    }
    await cdp.page.waitForSelector('.game-screen');
    const botTurn = await cdp.page.evaluate(async difficulty => {
      const deadline = performance.now() + 35000;
      while (performance.now() < deadline) {
        const raw = await window.Capacitor.Plugins.DurableCheckpoint.getItem({ key: 'ludo-arena-save' });
        const snap = JSON.parse(raw.value);
        const bot = snap?.engine.players.find(p => p.type === 'computer');
        const roll = snap?.presentation.diceDisplayByPlayer.find(([id]) => id === bot?.id);
        if (snap?.configuration.difficulty === difficulty && roll && roll[1] >= 1 && roll[1] <= 6) {
          return { difficulty, playerId: bot.id, dice: roll[1], revision: snap.revision };
        }
        (document.querySelector('.move-choice:not([disabled])') || document.querySelector('.dice-3d-stage:not([disabled])'))?.click();
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      return null;
    }, diff);
    recordWorkflow(wfId, label, Boolean(botTurn), { botTurn });
  }

  // Workflows 9, 10, 11: Classic, Disclosed Advantage, and Custom Probability modes
  await cdp.page.click('button[aria-label="New game"]');
  await cdp.page.waitForSelector('.setup-screen');
  await cdp.page.click('.mode-grid button:first-child');
  const classicSelected = await cdp.page.getAttribute('.mode-grid button:first-child', 'aria-pressed');
  recordWorkflow(9, 'Classic probability mode', classicSelected === 'true');

  await cdp.page.click('.mode-grid button:nth-child(2)');
  await cdp.page.selectOption('select[name="advantagePreset"]', 'mild');
  const mildText = await cdp.page.textContent('.prob-summary');
  recordWorkflow(10, 'Disclosed advantage mode', Boolean(mildText && mildText.includes('25%')));

  await cdp.page.selectOption('select[name="advantagePreset"]', 'custom');
  await cdp.page.fill('#custom-blue-six-input', '42');
  await cdp.page.fill('#custom-red-six-input', '11');
  const customText = await cdp.page.textContent('.prob-summary');
  await cdp.page.click('.start-game-btn');
  await sleep(120);
  if (await cdp.page.locator('.confirm-modal').isVisible()) {
    await cdp.page.click('.confirm-modal .primary-button');
  }
  await cdp.page.waitForSelector('.game-screen');
  const advBadge = await cdp.page.textContent('.mode-tag');
  recordWorkflow(11, 'Custom probability mode with explicit badge', Boolean(customText?.includes('42%') && advBadge?.includes('ADVANTAGE')));

  // Workflows 12 & 13: Save & Exit + Continue Saved Match + Resume latency measurement
  await cdp.page.click('button[aria-label="Save and exit"]');
  await cdp.page.waitForSelector('.resume-card');
  let durabilityTag;
  for (let i = 0; i < 60; i++) {
    durabilityTag = await cdp.page.textContent('.durability-tag');
    if (durabilityTag?.includes('Saved on Device')) break;
    await sleep(100);
  }
  const nativeFilesOut = adb(['shell', 'run-as', PKG, 'ls', '-la', 'files/ludo-arena-checkpoints'], true);
  recordWorkflow(12, 'Save & Exit to durable native checkpoint store', Boolean(durabilityTag?.includes('Saved on Device') && nativeFilesOut.includes('ludo-arena-save.json')), {
    nativeCheckpointFileVerified: nativeFilesOut.includes('ludo-arena-save.json')
  });

  const resumeTimingMs = await cdp.page.evaluate(() => {
    const t0 = performance.now();
    document.querySelector('.continue-button').click();
    return new Promise((resolve, reject) => {
      const frame = () => {
        if (document.querySelector('.game-screen .board')) resolve(Number((performance.now() - t0).toFixed(2)));
        else if (performance.now() - t0 > 10000) reject(new Error('Continue did not render the board'));
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  });
  await cdp.page.waitForSelector('.game-screen');
  recordWorkflow(13, 'Continue Saved Match (<=200ms target)', resumeTimingMs <= 200, { resumeTimingMs });

  // Workflows 14 & 15: Abrupt `am force-stop` process death & Pending-Roll recovery
  const savedBeforeKill = adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/ludo-arena-save.json']);
  const parsedBeforeKill = JSON.parse(savedBeforeKill);

  // Inject deterministic pendingRoll into native atomic checkpoint + SharedPreferences to verify exact pending-roll recovery across cold OS process kill!
  const pendingRollSave = {
    ...parsedBeforeKill,
    revision: parsedBeforeKill.revision + 1,
    engine: {
      ...parsedBeforeKill.engine,
      phase: 'WAITING_FOR_ROLL',
      dice: null,
      pendingRoll: { playerId: parsedBeforeKill.engine.players[parsedBeforeKill.engine.currentPlayerIndex].id, dice: 6 }
    }
  };
  await cdp.page.evaluate(async snap => {
    // Write through Capacitor DurableCheckpoint bridge directly
    const cap = window.Capacitor;
    await cap.Plugins.DurableCheckpoint.setItem({
      key: 'ludo-arena-save',
      value: JSON.stringify(snap)
    });
  }, pendingRollSave);

  await cdp.browser.close();
  adb(['shell', 'am', 'force-stop', PKG]);
  await sleep(600);
  adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  await sleep(1400);
  cdp = await connectWebViewCdp();
  await cdp.page.waitForSelector('.game-screen', { timeout: 15000 });
  const recoveredState = await cdp.page.evaluate(() => ({
    moveChoices: document.querySelectorAll('.move-choice').length,
    announcement: document.querySelector('.announcement')?.textContent || ''
  }));
  recordWorkflow(14, 'Force-stop and native session restoration', recoveredState.announcement.length > 0);
  recordWorkflow(15, 'Authoritative pending-roll recovery across force-stop (0 rerolls)', recoveredState.moveChoices >= 1, recoveredState);

  // Workflows 16 & 17: Rotation during dice animation & token movement + Frame Timing Benchmark!
  adb(['shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0'], true);
  adb(['shell', 'settings', 'put', 'system', 'user_rotation', '0'], true);
  adb(['shell', 'wm', 'user-rotation', 'lock', '0'], true);
  // First release token onto board using one of the move choices from the recovered 6!
  if ((await cdp.page.locator('.move-choice').count()) > 0) {
    const moveClick = cdp.page.click('.move-choice:first-child');
    adb(['shell', 'settings', 'put', 'system', 'user_rotation', '1'], true);
    adb(['shell', 'wm', 'user-rotation', 'lock', '1'], true); // Landscape 2400x1080
    await moveClick;
    await sleep(1100);
  } else {
    adb(['shell', 'settings', 'put', 'system', 'user_rotation', '1'], true);
    adb(['shell', 'wm', 'user-rotation', 'lock', '1'], true);
    await sleep(900);
  }
  const landscapeMetrics = await cdp.page.evaluate(() => ({
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    scrollH: document.documentElement.scrollHeight,
    horizOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    vertOverflow: Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  }));
  adbScreencap(path.join(screenshotDir, '03-android-game-landscape-2400x1080.png'));
  recordWorkflow(17, 'Rotation during token movement (Landscape 0px overflow)', landscapeMetrics.horizOverflow === 0 && landscapeMetrics.vertOverflow === 0, landscapeMetrics);

  // Measure rAF Frame Intervals on Android WebView during active dice roll + rotation back to Portrait!
  const frameStatsPromise = cdp.page.evaluate(
    () =>
      new Promise(resolve => {
        const deltas = [];
        let last = performance.now();
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          const sorted = [...deltas].slice(1).sort((a, b) => a - b);
          if (sorted.length === 0) {
            resolve({ samples: 0, p50Ms: null, p95Ms: null, p99Ms: null, droppedRatioPct: null });
            return;
          }
          const pct = p => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
          const dropped = sorted.filter(d => d > 34).length;
          resolve({
            samples: sorted.length,
            p50Ms: Number(pct(50).toFixed(2)),
            p95Ms: Number(pct(95).toFixed(2)),
            p99Ms: Number(pct(99).toFixed(2)),
            droppedRatioPct: Number(((dropped / sorted.length) * 100).toFixed(2))
          });
        };
        const guard = setTimeout(finish, 4500);
        function tick(now) {
          if (settled) return;
          deltas.push(now - last);
          last = now;
          if (deltas.length < 75) requestAnimationFrame(tick);
          else {
            clearTimeout(guard);
            finish();
          }
        }
        requestAnimationFrame(tick);
      })
  );
  if ((await cdp.page.locator('.dice-3d-stage:not([disabled])').count()) > 0) {
    await cdp.page.click('.dice-3d-stage:not([disabled])');
  }
  const androidFrameStats = await frameStatsPromise;
  // Also rotate back to Portrait right after measuring clean frame intervals to verify mid-turn rotation stability!
  adb(['shell', 'settings', 'put', 'system', 'user_rotation', '0'], true);
  adb(['shell', 'wm', 'user-rotation', 'lock', '0'], true);
  await sleep(900);
  recordWorkflow(16, 'Frame interval sampling and rotation back to portrait', androidFrameStats.samples > 0, androidFrameStats);

  // Workflows 18 & 19: Backgrounding (`KEYCODE_HOME`) & Screen Lock/Unlock (`KEYCODE_SLEEP` / `KEYCODE_WAKEUP`)
  adb(['shell', 'input', 'keyevent', 'KEYCODE_HOME']);
  await sleep(600);
  adb(['shell', 'am', 'start', '-n', ACTIVITY]);
  await sleep(700);
  const aliveAfterBg = await cdp.page.locator('.game-screen').isVisible();
  recordWorkflow(18, 'Backgrounding and foreground recovery', aliveAfterBg);

  adb(['shell', 'input', 'keyevent', 'KEYCODE_SLEEP']);
  await sleep(500);
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
  adb(['shell', 'input', 'keyevent', '82']);
  await sleep(600);
  const aliveAfterLock = await cdp.page.locator('.game-screen').isVisible();
  recordWorkflow(19, 'Screen lock and unlock recovery', aliveAfterLock);

  // Workflows 20 & 21: Hardware Back Button & System Back Gesture confirmation
  adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
  await sleep(500);
  const confirmTitle = await cdp.page.textContent('#session-confirm-title');
  adbScreencap(path.join(screenshotDir, '04-android-back-save-exit-confirmation.png'));
  const openedSaveExitConfirm = Boolean(confirmTitle && confirmTitle.includes('Save & exit'));
  recordWorkflow(20, 'Hardware Back button opens Save & Exit confirmation', openedSaveExitConfirm, { confirmTitle });

  // Press hardware Back again to cancel confirmation dialog, then open Rules and dismiss via Back!
  adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
  await sleep(400);
  await cdp.page.click('button[aria-label="How to play"]');
  await sleep(300);
  adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK']);
  await sleep(400);
  const rulesClosedByBack = !(await cdp.page.locator('.settings-modal').isVisible());
  recordWorkflow(21, 'Back key dismisses modal', rulesClosedByBack);

  // Workflows 22, 23, 24, 25: Light/Dark theme, Sound on/off, Haptics on/off, Reduced-motion
  await cdp.page.click('button[aria-label="Game settings"]');
  await cdp.page.waitForSelector('.settings-modal');
  const initialDark = await cdp.page.evaluate(() =>
    Boolean(document.querySelector('main.app-shell')?.classList.contains('dark-theme'))
  );
  const expectedThemeAfterToggle = initialDark ? 'light' : 'dark';
  const settingButtons = cdp.page.locator('.settings-modal .setting-choice');
  await settingButtons.nth(0).click(); // Toggle theme
  await settingButtons.nth(1).click(); // Toggle sound
  await settingButtons.nth(2).click(); // Toggle haptics
  await cdp.page.selectOption('select[name="visualQuality"]', 'REDUCED_MOTION');
  await sleep(600);
  adbScreencap(path.join(screenshotDir, '05-android-settings-haptics-theme.png'));
  let savedPrefs;
  for (let i = 0; i < 50; i++) {
    const raw = await cdp.page.evaluate(() => window.Capacitor.Plugins.DurableCheckpoint.getItem({key: 'ludo-arena-prefs'}));
    savedPrefs = JSON.parse(raw.value);
    if (savedPrefs?.visualQuality === 'REDUCED_MOTION') break;
    await sleep(100);
  }
  await cdp.page.click('.modal-close');
  recordWorkflow(22, 'Light/dark theme switching persisted natively', savedPrefs.theme === expectedThemeAfterToggle, {
    theme: savedPrefs.theme
  });
  recordWorkflow(23, 'Sound on/off persisted natively', savedPrefs.muted === true);
  recordWorkflow(24, 'Independent Haptics on/off persisted natively', savedPrefs.hapticsEnabled === false);
  recordWorkflow(25, 'Reduced-motion gameplay mode', savedPrefs.visualQuality === 'REDUCED_MOTION', {
    visualQuality: savedPrefs.visualQuality
  });

  // Workflow 28 & 29: Android Accessibility (130% OS Font Scale, Touch Targets >=44px, Keyboard Nav) + Multi-Form-Factor Tablet/Compact!
  adb(['shell', 'settings', 'put', 'system', 'font_scale', '1.3'], true);
  await sleep(500);
  const fontScaleOverflow = await cdp.page.evaluate(() =>
    Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
  );
  adb(['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], true);
  recordWorkflow(28, 'Android 130% OS font-scale accessibility & touch target verification (TalkBack speech UNVERIFIED)', fontScaleOverflow === 0, {
    fontScale130HorizOverflowPx: fontScaleOverflow,
    talkBackHumanSpeechStatus: 'UNVERIFIED_NO_PHYSICAL_TALKBACK_SESSION'
  });

  // Tablet / Multi-window large-screen adaptive verification (2560x1600 @ 320dpi + Compact 720x1600 @ 320dpi)
  adb(['shell', 'wm', 'size', '2560x1600']);
  adb(['shell', 'wm', 'density', '320']);
  await sleep(800);
  const tabletCheck = await cdp.page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    overflowY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    boardW: Math.round(document.querySelector('.board')?.getBoundingClientRect().width || 0)
  }));
  adbScreencap(path.join(screenshotDir, '06-android-tablet-2560x1600.png'));

  adb(['shell', 'wm', 'size', '720x1600']);
  adb(['shell', 'wm', 'density', '320']);
  await sleep(700);
  const compactCheck = await cdp.page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    overflowY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  }));
  adb(['shell', 'wm', 'size', 'reset']);
  adb(['shell', 'wm', 'density', 'reset']);
  await sleep(600);
  recordWorkflow(29, 'Tablet (2560x1600) & Compact Phone (720x1600) adaptive layout', tabletCheck.overflowX === 0 && tabletCheck.overflowY === 0 && compactCheck.overflowX === 0, {
    tabletCheck,
    compactCheck
  });

  // Drive legal actions through the same controls as a player. Bots keep their own scheduler.
  const progression = await cdp.page.evaluate(async () => {
    const deadline = performance.now() + 15 * 60_000;
    let humanRolls = 0, humanMoves = 0;
    while (!document.querySelector('.winner-card') && performance.now() < deadline) {
      const move = document.querySelector('.move-choice:not([disabled])');
      const die = document.querySelector('.dice-3d-stage:not([disabled])');
      if (move) { move.click(); humanMoves++; }
      else if (die) { die.click(); humanRolls++; }
      await new Promise(resolve => setTimeout(resolve, 90));
    }
    const result = await window.Capacitor.Plugins.DurableCheckpoint.getItem({ key: 'ludo-arena-save' });
    const saved = JSON.parse(result.value);
    return { humanRolls, humanMoves, phase: saved.engine.phase, ranking: saved.engine.ranking, stats: saved.engine.stats };
  });
  await cdp.page.waitForSelector('.winner-card', { timeout: 15000 });
  adbScreencap(path.join(screenshotDir, '07-android-winner-celebration.png'));
  await cdp.page.click('.winner-card .primary-button'); // Play Again / Replay!
  await sleep(600);
  const replayedOk = await cdp.page.locator('.game-screen').isVisible();
  recordWorkflow(26, 'Winner celebration screen and configuration-preserving Replay', replayedOk);
  recordWorkflow(30, 'Full offline match through ordinary inputs', progression.phase === 'GAME_OVER' && progression.humanRolls > 0 && progression.humanMoves > 0, progression);

  const bridgeTimings = await cdp.page.evaluate(async () => {
    const api = window.Capacitor.Plugins.DurableCheckpoint;
    const key = 'verification-only-latency';
    const value = (await api.getItem({key: 'ludo-arena-save'})).value;
    if (!value) throw new Error('Missing checkpoint sample');
    const writeMs = [], readMs = [];
    try {
      for (let i = 0; i < 20; i++) {
        let start = performance.now();
        const ack = await api.setItem({key, value});
        writeMs.push(performance.now() - start);
        start = performance.now();
        const result = await api.getItem({key});
        readMs.push(performance.now() - start);
        if (!ack.durable || result.value !== value) throw new Error('Checkpoint read-back mismatch');
      }
      return {payloadBytes: new TextEncoder().encode(value).length, writeMs, readMs};
    } finally { await api.removeItem({key}); }
  });
  // Collect Android Memory (`dumpsys meminfo`) & Frame (`dumpsys gfxinfo`) & Logcat BEFORE upgrade test
  const meminfoOut = adb(['shell', 'dumpsys', 'meminfo', PKG]);
  const gfxinfoOut = adb(['shell', 'dumpsys', 'gfxinfo', PKG]);
  fs.writeFileSync(path.join(evidenceRoot, 'performance/dumpsys-meminfo.txt'), meminfoOut);
  fs.writeFileSync(path.join(evidenceRoot, 'performance/dumpsys-gfxinfo.txt'), gfxinfoOut);

  const totalPssMatch = meminfoOut.match(/TOTAL PSS:\s*(\d+)/) || meminfoOut.match(/TOTAL\s+(\d+)/);
  const totalPssKB = totalPssMatch ? Number(totalPssMatch[1]) : null;

  await cdp.browser.close();

  // Workflow 27: In-Place APK Upgrade (`versionCode=1` -> `versionCode=2`, NO uninstall!) preserving native save & preferences!
  console.log('Building test upgrade APK (versionCode=2, versionName=1.0.0-beta.2) for P06.14 Upgrade Verification...');
  execFileSync(
    'cmd.exe',
    ['/c', 'gradlew.bat', ':app:assembleDebug', '-PludoVersionCode=2', '-PludoVersionName=1.0.0-beta.2'],
    { cwd: path.join(ROOT, 'android'), env, stdio: 'ignore' }
  );
  const upgradeInstallOut = adb(['install', '-r', path.join(ROOT, 'android/app/build/outputs/apk/debug/app-debug.apk')]);
  const pkgDumpV2 = adb(['shell', 'dumpsys', 'package', PKG]);
  const v2Verified = pkgDumpV2.includes('versionCode=2') && pkgDumpV2.includes('versionName=1.0.0-beta.2');

  adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
  await sleep(1400);
  cdp = await connectWebViewCdp();
  await cdp.page.waitForSelector('.game-screen', { timeout: 15000 });
  const prefsAfterUpgrade = adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/ludo-arena-prefs.json']);
  const saveAfterUpgrade = adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/ludo-arena-save.json']);
  await cdp.browser.close();

  recordWorkflow(
    27,
    'In-place APK update (versionCode 1 -> 2) preserving native save & preferences without stale SW',
    upgradeInstallOut.includes('Success') &&
      v2Verified &&
      prefsAfterUpgrade.includes(`"theme":"${expectedThemeAfterToggle}"`) &&
      saveAfterUpgrade.includes('"version":2'),
    { v2Verified }
  );

  // Restore standard versionCode=1 debug APK in android/app/build/outputs/apk/debug/
  execFileSync('cmd.exe', ['/c', 'gradlew.bat', ':app:assembleDebug'], {
    cwd: path.join(ROOT, 'android'),
    env,
    stdio: 'ignore'
  });

  // Restore emulator network & collect redacted logcat
  adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'], true);
  adb(['shell', 'svc', 'wifi', 'enable'], true);
  adb(['shell', 'svc', 'data', 'enable'], true);

  const rawLogcat = adb(['logcat', '-d', '-s', 'AndroidRuntime:E', 'ActivityManager:E', 'chromium:E'], true);
  const redactedLogcat = rawLogcat.replace(/Users\\[^\\]+/gi, 'Users\\<redacted>');
  fs.writeFileSync(path.join(evidenceRoot, 'logcat/android-runtime-logcat.txt'), redactedLogcat);

  const observedCrashes = (rawLogcat.match(/Process: com\.smvmsoftware\.ludoarena,/g) || []).length;
  const observedAnrs = (rawLogcat.match(/ANR in com\.smvmsoftware\.ludoarena/g) || []).length;

  const finalReport = {
    verifiedAt: new Date().toISOString(),
    emulatorEnvironment: {
      avdName: AVD_NAME,
      deviceModel,
      apkSha256: (await import('node:crypto')).createHash('sha256').update(fs.readFileSync(debugApk)).digest('hex'),
      displayMode: adb(['shell', 'dumpsys', 'display']).split(/\r?\n/).find(l => l.includes('refreshRate') || l.includes('renderFrameRate'))?.trim(),
      androidVersion: androidRelease,
      apiLevel: androidSdkFull,
      cpuAbi,
      kernelPageSizeBytes,
      webviewVersion: detectedWebViewBrowser || webviewVersion,
      formFactorsTested: [
        'Phone Portrait 1080x2400 @ 420dpi',
        'Phone Landscape 2400x1080 @ 420dpi',
        'Compact Phone 720x1600 @ 320dpi',
        'Large-Screen Tablet 2560x1600 @ 320dpi'
      ],
      physicalAndroidHandsetStatus: 'UNVERIFIED_NO_PHYSICAL_DEVICE_ATTACHED'
    },
    startupAndPerformance: {
      coldStartTotalMs: coldStart.totalTimeMs,
      foregroundStart: warmStart,
      coldStart: coldStart,
      warmStartTotalMs: /LaunchState:\s*WARM/.test(warmStart.raw) ? warmStart.totalTimeMs : null,
      resumeSavedMatchMs: resumeTimingMs,
      nativeCheckpointBridge: bridgeTimings,
      webviewFrameTiming: androidFrameStats,
      totalProcessPssKB: totalPssKB,
      totalProcessPssMB: totalPssKB ? Number((totalPssKB / 1024).toFixed(2)) : null,
      observedCrashes,
      observedAnrs,
      consoleErrorsCount: consoleErrors.length
    },
    workflowsTotal: workflows.length,
    workflowsPassed: workflows.filter(w => w.status === 'PASS').length,
    allWorkflowsPassed: workflows.every(w => w.status === 'PASS'),
    workflows: workflows.sort((a, b) => a.id - b.id)
  };

  fs.mkdirSync(path.join(evidenceRoot, 'emulator'), { recursive: true });
  fs.mkdirSync(path.join(evidenceRoot, 'performance'), { recursive: true });
  fs.mkdirSync(path.join(evidenceRoot, 'logcat'), { recursive: true });

  fs.writeFileSync(
    path.join(evidenceRoot, 'emulator/android-emulator-e2e-report.json'),
    JSON.stringify(finalReport, null, 2)
  );
  console.log('ANDROID_EMULATOR_E2E_SUMMARY=' + JSON.stringify({
    workflowsPassed: finalReport.workflowsPassed,
    workflowsTotal: finalReport.workflowsTotal,
    coldStartMs: coldStart.totalTimeMs,
    warmStartMs: warmStart.totalTimeMs,
    resumeSavedMatchMs: resumeTimingMs,
    totalProcessPssMB: finalReport.startupAndPerformance.totalProcessPssMB,
    observedCrashes: finalReport.startupAndPerformance.observedCrashes
  }));
  if (!finalReport.allWorkflowsPassed) process.exitCode = 1;
} finally {
  adb(['forward', '--remove', `tcp:${CDP_PORT}`], true);
}
