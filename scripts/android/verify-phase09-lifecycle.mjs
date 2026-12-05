import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { createProfileMatch, waitFor } from './verify-phase07-career.mjs';

export async function verifyPhase09Lifecycle({ adb, adbScreencap, connectWebViewCdp, PKG, ACTIVITY, CDP_PORT, mode }) {
  const edition = PKG.endsWith('.commercial') ? 'commercial' : 'personal';
  const root = process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-09/evidence';
  const directory = path.join(root, 'android');
  const apk = (phase) => {
    const folder = phase === 'phase09' ? process.env.LUDO_PHASE09_ANDROID_ARTIFACTS ?? 'phase09-android-artifacts'
      : `${phase}-android-artifacts`;
    return path.join('dist', folder, edition, 'LudoArena-1.0.0-beta.1-debug.apk');
  };
  const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
  const read = key => {
    const data = adb(['shell', 'run-as', PKG, 'cat', `files/ludo-arena-checkpoints/${key}.json`], true);
    return data.startsWith('{') ? JSON.parse(data) : null;
  };
  const checkpoint = () => read('ludo-arena-save');
  const career = () => read(`ludo-arena-career-${edition}`);
  const start = async () => {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    return connectWebViewCdp();
  };
  const pid = () => adb(['shell', 'pidof', PKG]).split(/\s+/)[0];
  const report = { status: 'FAIL', edition, applicationId: PKG };
  const started = performance.now();
  let client;
  let soakLog;
  let soakStarted;
  const totals = { completedMatches: 0, replays: 0, rolls: 0, captures: 0, foregrounds: 0 };
  mkdirSync(directory, { recursive: true });
  const originalAirplane = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  function log(status, extra = {}) {
    appendFileSync(soakLog, JSON.stringify({
      mode: 'android', edition, status, requiredMs: report.requiredMs,
      elapsedMs: Math.round(performance.now() - (soakStarted ?? started)), timestamp: new Date().toISOString(),
      totals, ...extra
    }) + '\n');
  }
  try {
    const from = mode === 'upgrade' && process.env.LUDO_UPGRADE_FROM_DIR
      ? path.join(process.env.LUDO_UPGRADE_FROM_DIR, edition, 'LudoArena-1.0.0-beta.1-debug.apk')
      : mode === 'upgrade' ? apk('phase08') : apk('phase09');
    // Preparing a QA fixture may replace a newer debug APK left by an earlier
    // run. The install under test below omits the downgrade flag.
    const prepareInstall = mode === 'upgrade' ? ['install', '-r', '-d', from] : ['install', '-r', from];
    assert.ok(adb(prepareInstall).includes('Success'));
    adb(['shell', 'pm', 'clear', PKG]);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    client = await start();
    const count = mode === 'upgrade' ? 6 : 8;
    const profile = await createProfileMatch(client.page, count, async surface => {
      for (let index = 1; index < count; index++) await surface.selectOption('#player-type-' + index, 'computer');
    });
    const original = await waitFor(checkpoint, save => save.configuration.profileIds[0] === profile);
    const originalCareer = await waitFor(career, data => data.profiles.some(entry => entry.id === profile));
    const installedPath = () => adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    const installedSha = () => adb(['shell', 'sha256sum', installedPath()]).split(/\s+/)[0];
    assert.equal(installedSha(), sha256(from));
    if (mode === 'upgrade') {
      await client.browser.close();
      client = null;
      adb(['shell', 'am', 'force-stop', PKG]);
      const target = apk('phase09');
      assert.ok(adb(['install', '-r', target]).includes('Success'));
      client = await start();
      await client.page.waitForSelector('.radial-field');
      const upgraded = await waitFor(checkpoint, save => save.sessionId === original.sessionId);
      assert.deepEqual(upgraded.engine, original.engine);
      assert.deepEqual(career(), originalCareer);
      assert.equal(installedSha(), sha256(target));
      report.fromSha256 = sha256(from);
      report.toSha256 = sha256(target);
      report.checkpointPreserved = true;
      report.careerPreserved = true;
      report.nativeForegroundCycles = 0;
      if (process.argv.includes('--phase09-background-cycles')) {
        const foreground = () => adb(['shell', 'dumpsys', 'activity', 'activities']).split(/\r?\n/)
          .find(line => line.includes('topResumedActivity='));
        for (let cycle = 1; cycle <= 200; cycle++) {
          if (cycle % 25 === 1) {
            adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
            adb(['shell', 'wm', 'dismiss-keyguard']);
          }
          // A key event can be lost while the previous launch is still animating.
          // Wait for ActivityManager to actually launch the home surface and then the app.
          const observe = async (transition, command, expected) => {
            try {
              adb(['shell', 'am', 'start', '-W', ...command]);
              await waitFor(foreground, expected, 30_000);
            } catch (error) {
              report.failedTransition = { cycle, transition, foreground: foreground() ?? null,
                pid: adb(['shell', 'pidof', PKG], true), sessionIdPreserved: checkpoint()?.sessionId === original.sessionId };
              throw error;
            }
          };
          await observe('background', ['-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME'],
            activity => !activity.includes(PKG + '/'));
          await observe('foreground', ['-n', ACTIVITY], activity => activity.includes(PKG + '/'));
          assert.equal(checkpoint().sessionId, original.sessionId);
          report.nativeForegroundCycles++;
        }
        await client.page.waitForSelector('.radial-field');
        assert.deepEqual(checkpoint().engine, original.engine);
        assert.deepEqual(career(), originalCareer);
      }
      if (process.argv.includes('--phase10c-pending-recovery')) {
        await client.page.evaluate(() => {
          const draw = crypto.getRandomValues.bind(crypto);
          crypto.getRandomValues = values => values instanceof Uint32Array && values.length === 1
            ? values.fill(0xf0000000) : draw(values);
          const bridge = window.Capacitor;
          const invoke = bridge.nativePromise;
          bridge.nativePromise = function (plugin, method, options) {
            const pending = invoke.apply(this, arguments);
            if (plugin !== 'DurableCheckpoint' || method !== 'setItem' || options?.key !== 'ludo-arena-save' ||
                !JSON.parse(options.value).engine.pendingRoll) return pending;
            return pending.then(() => {
              window.ludoPendingCheckpointWritten = true;
              return new Promise(() => {});
            });
          };
        });
        await client.page.click('button[aria-label^="Roll dice for Arena QA"]:not([disabled])');
        await waitFor(() => client.page.evaluate(() => window.ludoPendingCheckpointWritten), Boolean);
        const pending = checkpoint();
        assert.equal(pending.engine.pendingRoll.dice, 6);
        assert.equal(pending.engine.stats.totalRolls, 0);
        assert.equal(await client.page.evaluate(() => document.querySelector('button.dice-3d-stage.is-rolling')
          ?.getAttribute('aria-label').endsWith('showing 1')), true);
        const screenshot = path.join(directory, `${edition}-pending-roll-preview.png`);
        adbScreencap(screenshot);
        await client.browser.close();
        client = null;
        adb(['shell', 'am', 'force-stop', PKG]);
        client = await start();
        await client.page.waitForSelector('.move-choice:not([disabled])');
        const restored = await waitFor(checkpoint, save => save.engine.phase === 'SELECTING_TOKEN' && !save.engine.pendingRoll);
        assert.equal(restored.engine.dice, 6);
        assert.equal(restored.sessionId, original.sessionId);
        assert.equal(restored.engine.stats.totalRolls, original.engine.stats.totalRolls);
        await client.page.click('.move-choice:not([disabled])');
        const moved = await waitFor(checkpoint, save => save.engine.stats.totalMoves === 1);
        assert.equal(moved.engine.stats.totalRolls, 1);
        assert.equal(moved.engine.players[0].tokens[0], 0);
        assert.deepEqual(career(), originalCareer);
        report.pendingRollForceStop = { face: 6, unexposedBeforeAcknowledgment: true, committedRolls: 1, committedMoves: 1, screenshot };
      }
    } else {
      const duration = Number(process.env.LUDO_ANDROID_SOAK_SECONDS ?? 28800);
      assert.ok(Number.isSafeInteger(duration) && duration > 0);
      report.requiredMs = duration * 1000;
      soakLog = path.join('dist/phase09-soak', `native-${edition}.ndjson`);
      mkdirSync(path.dirname(soakLog), { recursive: true });
      const processId = pid();
      const page = client.page;
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.evaluate(() => {
        const play = () => {
          const control = document.querySelector(
            'button[aria-label^="Roll dice for Arena QA"]:not(:disabled), .move-choice:not(:disabled)');
          if (!document.querySelector('.winner-card')) control?.click();
          requestAnimationFrame(play);
        };
        requestAnimationFrame(play);
      });
      soakStarted = performance.now();
      let lastSeenState;
      let lastProgress = soakStarted;
      let lastLog = 0;
      while (performance.now() - soakStarted < report.requiredMs) {
        assert.equal(pid(), processId);
        assert.deepEqual(pageErrors, []);
        assert.equal(adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']), '1');
        const state = checkpoint();
        const key = `${state.sessionId}:${state.engine.stats.totalRolls}`;
        if (key !== lastSeenState) {
          lastSeenState = key;
          lastProgress = performance.now();
        }
        assert.ok(performance.now() - lastProgress < 120_000, 'No durable progress for two minutes');
        if (state.engine.phase === 'GAME_OVER') {
          await page.waitForSelector('.winner-card');
          assert.equal(new Set(state.engine.ranking).size, count);
          const ledger = await waitFor(career, data => data.receipts.includes(state.sessionId));
          assert.equal(ledger.receipts.filter(id => id === state.sessionId).length, 1);
          totals.completedMatches++;
          totals.rolls += state.engine.stats.totalRolls;
          totals.captures += state.engine.stats.totalCaptures;
          await page.click('app-winner-celebration .primary-button');
          await waitFor(checkpoint, saved => saved.sessionId !== state.sessionId);
          totals.replays++;
        }
        if (performance.now() - lastLog > 60_000) {
          assert.doesNotMatch(adb(['shell', 'dumpsys', 'window', 'windows']), /Application Not Responding:|Application Error:/);
          log('RUNNING', { currentRolls: state.engine.stats.totalRolls, apkSha256: installedSha() });
          lastLog = performance.now();
        }
        await pause(5000);
      }
      assert.ok(totals.completedMatches > 0, 'No full match finished during the elapsed workload');
      report.totals = totals;
      report.soakElapsedMs = Math.round(performance.now() - soakStarted);
      log('PASS');
    }
    report.status = 'PASS';
  } catch (error) {
    report.error = error.message;
    if (soakLog) log('FAIL', { error: error.message });
    throw error;
  } finally {
    report.elapsedMs = Math.round(performance.now() - started);
    writeFileSync(path.join(directory, `${edition}-phase09-${mode}.json`), JSON.stringify(report, null, 2) + '\n');
    await client?.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', originalAirplane === '1' ? 'enable' : 'disable'], true);
  }
}
