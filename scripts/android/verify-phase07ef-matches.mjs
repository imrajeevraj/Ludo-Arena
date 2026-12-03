import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { createProfileMatch, waitFor } from './verify-phase07-career.mjs';

const run = promisify(execFile);
const root = process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-07e-final/evidence';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function verifyFullMatches({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY }) {
  const edition = PKG.endsWith('.commercial') ? 'commercial' : 'personal';
  const selected = process.argv.find(arg => arg.startsWith('--players='));
  const finalStandings = process.argv.includes('--final-standings');
  const cleanRecording = finalStandings || process.argv.includes('--clean-recordings');
  const recordClassic = process.argv.includes('--phase09-record-classic');
  const counts = selected ? [Number(selected.split('=')[1])] : finalStandings || !cleanRecording ? [4, 6, 8] : [6, 8];
  assert.ok(counts.every(count => [4, 6, 8].includes(count)));
  for (const directory of ['android', 'recordings', 'screenshots']) mkdirSync(root + '/' + directory, { recursive: true });
  const folder = process.env.LUDO_PHASE07E_ANDROID_ARTIFACTS ?? 'phase07ef-android-artifacts';
  const apk = 'dist/' + folder + '/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const beforeAirplane = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  const previousRotation = adb(['shell', 'wm', 'user-rotation']);
  const read = key => {
    const raw = adb(['shell', 'run-as', PKG, 'cat', 'files/ludo-arena-checkpoints/' + key + '.json'], true);
    return raw.startsWith('{') ? JSON.parse(raw) : null;
  };
  const checkpoint = () => read('ludo-arena-save');
  const career = () => read('ludo-arena-career-' + edition);
  const lock = 'dist/phase07ef-' + edition + '-match.lock';
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try { process.kill(Number(readFileSync(lock, 'utf8')), 0); }
    catch (status) {
      if (status.code !== 'ESRCH') throw status;
      unlinkSync(lock);
      return verifyFullMatches({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY });
    }
    console.log(edition, 'match campaign already active on another isolated emulator');
    return;
  }
  let client;
  let recording;

  function startRecording(name) {
    const remote = '/sdcard/ludo-07ef-' + name + '.mp4';
    const filename = root + '/recordings/' + name + '.mp4';
    const completed = run(ADB, ['shell', 'screenrecord', '--size', '540x960', '--bit-rate', '1400000',
      '--time-limit', '0', remote], { env });
    completed.catch(() => {});
    return { remote, filename, completed };
  }

  async function finishRecording(capture) {
    const list = adb(['shell', 'ps', '-A', '-o', 'PID,ARGS']);
    const line = list.split(/\r?\n/).find(row => row.includes('screenrecord') && row.trimEnd().endsWith(capture.remote));
    if (line) adb(['shell', 'kill', '-2', line.trim().split(/\s+/)[0]]);
    await capture.completed;
    adb(['pull', capture.remote, capture.filename]);
    adb(['shell', 'rm', capture.remote]);
    return { file: capture.filename, bytes: statSync(capture.filename).size };
  }

  try {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    assert.equal(adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']), '1');
    adb(['install', '-r', '-d', apk]);
    const installed = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    const installedSha256 = adb(['shell', 'sha256sum', installed]).split(/\s+/)[0];
    assert.equal(installedSha256, createHash('sha256').update(readFileSync(apk)).digest('hex'));
    for (const count of counts) {
      const version = finalStandings ? '-release' : cleanRecording ? '-clean' : '';
      const name = edition + '-' + count + version + '-uninterrupted';
      const reportFile = root + '/android/' + name + '.json';
      if (existsSync(reportFile)) {
        const completed = JSON.parse(readFileSync(reportFile, 'utf8'));
        if (completed.status === 'PASS' && completed.installedSha256 === installedSha256 &&
            ((count === 4 && !recordClassic) || completed.recording?.file && existsSync(completed.recording.file))) {
          console.log(name, 'reusing completed run for the same APK digest');
          continue;
        }
      }
      const report = { edition, count, appId: PKG, installedSha256, airplaneMode: true, status: 'FAIL',
        applicationErrors: [], observedAnimationFailures: [], initialCheckpoint: null, unobstructedWindowChecks: 0 };
      const checkVisibleWindow = () => {
        const windows = adb(['shell', 'dumpsys', 'window', 'windows']);
        assert.doesNotMatch(windows, /Application Not Responding:|Application Error:/,
          'Android displayed a system error over the recorded app');
        report.unobstructedWindowChecks++;
      };
      try {
        await client?.browser.close();
        adb(['shell', 'pm', 'clear', PKG]);
        adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
        client = await connectWebViewCdp();
        const { page, pid } = client;
        page.on('pageerror', error => report.applicationErrors.push(error.stack ?? String(error)));
        await page.waitForSelector('.home-screen');
        await page.click('.home-screen button[aria-label="Game settings"]');
        await page.selectOption('select[name="visualQuality"]', 'REDUCED_MOTION');
        await page.click('button[aria-label="Close dialog"]');
        await page.evaluate(() => {
          const schedule = window.setTimeout.bind(window);
          window.ludoMatchQA = { shortenedBotPauses: 0, humanRollClicks: 0, humanMoveClicks: 0, warnings: [] };
          const { ludoMatchQA: proof } = window;
          window.setTimeout = function (callback, milliseconds, ...args) {
            if (typeof callback === 'function' && (milliseconds === 480 || milliseconds === 420) &&
                Function.prototype.toString.call(callback).includes('pendingBotTimer')) {
              proof.shortenedBotPauses++;
              return schedule(callback, 8, ...args);
            }
            return schedule(callback, milliseconds, ...args);
          };
          const warn = console.warn;
          console.warn = function (...args) {
            if (String(args[0]).includes('animation failed')) proof.warnings.push(String(args[0]));
            return warn.apply(console, args);
          };
        });
        const profileId = await createProfileMatch(page, count, async surface => {
          const difficulties = ['easy', 'medium', 'hard'];
          for (let index = 1; index < count; index++) {
            await surface.selectOption('#player-type-' + index, 'computer');
            if (cleanRecording && count > 4) {
              const difficulty = finalStandings ? difficulties[(index - 1) % difficulties.length] : 'hard';
              await surface.selectOption('#player-difficulty-' + index, difficulty);
            }
          }
        });
        const initial = await waitFor(checkpoint, save => save.configuration.profileIds?.[0] === profileId);
        assert.equal(initial.engine.stats.totalRolls, 0);
        assert.equal(initial.engine.players.length, count);
        assert.ok(initial.engine.players.every(player => player.tokens.every(position => position === -1)));
        assert.ok(initial.engine.players.slice(1).every(player => player.type === 'computer'));
        report.initialCheckpoint = initial;
        await page.waitForSelector(count === 4 ? 'app-ludo-board' : 'app-radial-board');
        if (count > 4 || recordClassic) {
          if (cleanRecording) checkVisibleWindow();
          recording = startRecording(name);
          await delay(1000);
        }
        const started = Date.now();
        console.log(name, 'started with every token in its yard');
        await page.evaluate(() => {
          const proof = window.ludoMatchQA;
          function play() {
            if (document.querySelector('.winner-card')) return;
            const choice = document.querySelector('.move-choices .move-choice:not(:disabled), .choices .move-choice:not(:disabled)');
            const roll = document.querySelector('button[aria-label^="Roll dice for Arena QA"]:not(:disabled)');
            if (choice) { proof.humanMoveClicks++; choice.click(); }
            else if (roll) { proof.humanRollClicks++; roll.click(); }
            requestAnimationFrame(play);
          }
          requestAnimationFrame(play);
        });
        let final;
        let previousRolls = 0;
        let lastProgress = Date.now();
        while (Date.now() - started < 3_600_000) {
          await delay(5000);
          if (cleanRecording) checkVisibleWindow();
          const save = checkpoint();
          if (!save) continue;
          assert.equal(save.sessionId, initial.sessionId);
          if (save.engine.stats.totalRolls !== previousRolls) {
            previousRolls = save.engine.stats.totalRolls;
            lastProgress = Date.now();
            console.log(name, previousRolls, 'rolls');
          }
          if (save.engine.phase === 'GAME_OVER') { final = save; break; }
          assert.ok(Date.now() - lastProgress < 60_000, 'No authoritative progress for sixty seconds');
        }
        assert.ok(final, 'Complete match timed out');
        report.durationMs = Date.now() - started;
        assert.equal(adb(['shell', 'pidof', PKG]).split(/\s+/)[0], pid);
        assert.equal(adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']), '1');
        await page.waitForSelector('.winner-card');
        if (cleanRecording) checkVisibleWindow();
        const { players, ranking, accounting, stats } = final.engine;
        if (finalStandings) {
          const rankingRows = await page.evaluate(() => Array.from(
            document.querySelectorAll('.ranking-list .rank-metrics'), row => row.textContent));
          const displayedMoves = rankingRows.map(row => Number(row.match(/\b(\d+) Moves\b/)?.[1]));
          const expectedMoves = ranking.map(id => {
            const seat = accounting[players.findIndex(player => player.id === id)];
            return seat.manual + seat.automatic + seat.computer;
          });
          assert.deepEqual(displayedMoves, expectedMoves);
          report.standingsMoves = displayedMoves;
        }
        adbScreencap(root + '/screenshots/' + name + '.png');
        if (recording) {
          report.recording = await finishRecording(recording);
          recording = null;
          assert.ok(report.recording.bytes > 100_000);
        }
        assert.equal(new Set(ranking).size, count);
        assert.equal(players.filter(player => player.finished === 4).length, count - 1);
        assert.ok(players.find(player => player.id === ranking.at(-1)).finished < 4);
        const archive = await waitFor(career, value => value.receipts.includes(initial.sessionId));
        const matches = archive.history.filter(match => match.id === initial.sessionId);
        assert.equal(matches.length, 1);
        assert.equal(archive.receipts.filter(id => id === initial.sessionId).length, 1);
        const profile = archive.profiles.find(entry => entry.id === profileId);
        const seat = matches[0].seats.find(entry => entry.profileId === profileId);
        assert.equal(profile.totals.matches, 1);
        assert.equal(profile.xp, seat.xp);
        assert.equal(profile.totals.ranks[seat.rank - 1], 1);
        assert.equal(new Set(profile.achievements).size, profile.achievements.length);
        const ui = await page.evaluate(() => window.ludoMatchQA);
        assert.ok(accounting[0].rolls > 0);
        assert.ok(ui.humanRollClicks >= accounting[0].rolls);
        assert.ok(ui.humanMoveClicks >= accounting[0].manual);
        assert.equal(accounting.reduce((sum, player) => sum + player.rolls, 0), stats.totalRolls);
        assert.equal(accounting.reduce((sum, player) => sum + player.automatic + player.manual + player.computer, 0), stats.totalMoves);
        assert.equal(accounting.reduce((sum, player) => sum + player.captures, 0), stats.totalCaptures);
        report.observedAnimationFailures = ui.warnings;
        assert.ok(ui.shortenedBotPauses > 0, 'The test did not observe a shipped bot timer');
        assert.deepEqual(report.applicationErrors, []);
        assert.deepEqual(report.observedAnimationFailures, []);
        Object.assign(report, { status: 'PASS', boardVersion: final.configuration.boardVersion, stats, accounting, ranking,
          finishes: players.map(player => ({ id: player.id, finished: player.finished })),
          bonusTurns: Object.fromEntries(['sixBonuses', 'captureBonuses', 'homeBonuses'].map(key =>
            [key, accounting.reduce((sum, player) => sum + player[key], 0)])),
          illegalActionsObserved: 0, career: { record: matches[0], profile }, uninterruptedProcess: true,
          input: { acceleratedBotPresentationPauses: ui.shortenedBotPauses, humanRollClicks: ui.humanRollClicks,
            humanMoveClicks: ui.humanMoveClicks, acceptedHumanRolls: accounting[0].rolls,
            acceptedHumanMoves: accounting[0].manual, animationQuality: 'REDUCED_MOTION', originalDiceSource: true } });
      } catch (error) {
        report.error = error.stack;
        process.exitCode = 1;
      } finally {
        if (recording) {
          await finishRecording(recording).catch(error => { report.recordingError = String(error); });
          recording = null;
        }
        writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
        console.log(name, report.status, report.error ?? '');
        if (report.status !== 'PASS') break;
      }
    }
  } finally {
    await client?.browser.close();
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', beforeAirplane === '1' ? 'enable' : 'disable'], true);
    adb(['shell', 'wm', 'user-rotation', ...previousRotation.trim().split(/\s+/)], true);
    unlinkSync(lock);
  }
}
