import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { createProfileMatch, prepareTableFinish, waitFor } from './verify-phase07-career.mjs';

const run = promisify(execFile);
const corrected = process.env.LUDO_BOARD_CORRECTION === '1';
const root = process.env.LUDO_QA_EVIDENCE ?? (corrected ? 'audit/board-correction/evidence' : 'audit/phase-07e/evidence');

export async function verifyExpandedAndroid({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY }) {
  const edition = PKG.endsWith('.commercial') ? 'commercial' : 'personal';
  const artifactFolder = process.env.LUDO_PHASE07E_ANDROID_ARTIFACTS ?? 'phase07e-android-artifacts';
  const apk = 'dist/' + artifactFolder + '/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const fileRoot = 'files/ludo-arena-checkpoints/';
  const saveFile = fileRoot + 'ludo-arena-save.json';
  const archiveFile = fileRoot + 'ludo-arena-career-' + edition + '.json';
  const currentMode = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  const currentRotation = adb(['shell', 'wm', 'user-rotation']);
  const evidence = { edition, applicationId: PKG, status: 'failed', completed: [], errors: [] };
  let client;
  let recording;

  for (const folder of ['android', 'recordings', 'screenshots']) mkdirSync(root + '/' + folder, { recursive: true });
  const read = (file = saveFile) => {
    const raw = adb(['shell', 'run-as', PKG, 'cat', file], true);
    return raw.startsWith('{') ? JSON.parse(raw) : null;
  };
  async function restart(snapshot) {
    await client?.browser.close();
    adb(['shell', 'am', 'force-stop', PKG]);
    if (snapshot) execFileSync(ADB, ['shell', '-T', 'run-as', PKG, 'tee', saveFile], { env, input: JSON.stringify(snapshot) });
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    client = await connectWebViewCdp();
    client.page.on('pageerror', error => evidence.errors.push(error));
    return client.page;
  }
  function record(name) {
    const filename = edition + '-' + name + '.mp4';
    const remote = '/sdcard/ludo-phase07e-' + filename;
    return run(ADB, ['shell', 'screenrecord', '--size', '540x960', '--time-limit', '14', remote], { env })
      .then(() => {
        adb(['pull', remote, root + '/recordings/' + filename]);
        adb(['shell', 'rm', remote]);
        return filename;
      });
  }
  async function watchMotion(page, face) {
    await page.evaluate(value => {
      const random = crypto.getRandomValues.bind(crypto);
      const draw = Math.floor(((value - .5) / 6) * 0x100000000);
      crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
        ? (array.fill(draw), array) : random(array);
      const selectors = {
        dice: '.dice-rolling', forward: '.hopping-token-stage', reverse: '.captured-traveler',
        home: '.home-celebration-anchor', rank: '.rank-banner-stage'
      };
      const timings = window.ludoQAMotion = {};
      new MutationObserver(() => {
        for (const [effect, selector] of Object.entries(selectors)) {
          const element = document.querySelector(selector);
          if (element && !timings[effect]) {
            timings[effect] = { startMs: performance.now(), label: element.getAttribute('aria-label') };
          }
          if (!element && timings[effect] && timings[effect].endMs === undefined) {
            timings[effect].endMs = performance.now();
          }
        }
      }).observe(document.body, { subtree: true, childList: true, attributes: true });
    }, face);
    await page.click('button[aria-label^="Roll dice for Arena QA"]:not([disabled])');
  }
  const motion = page => page.evaluate(() => window.ludoQAMotion ?? {});

  try {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    assert.equal(adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']), '1');
    evidence.airplaneMode = true;
    adb(['install', '-r', '-d', apk]);
    const packagePath = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    evidence.installedSha256 = adb(['shell', 'sha256sum', packagePath]).split(/\s+/)[0];
    assert.equal(evidence.installedSha256, createHash('sha256').update(readFileSync(apk)).digest('hex'));
    for (const [count, board, finish] of [
      [4, 'classic-square', 56], [6, 'hexagonal-arena', corrected ? 82 : 83], [8, 'octagonal-arena', corrected ? 108 : 109]
    ]) {
      console.log(edition, count, 'offline native setup');
      await client?.browser.close();
      adb(['shell', 'pm', 'clear', PKG]);
      let page = await restart();
      const profile = await createProfileMatch(page, count);
      const active = await waitFor(read, save => save.configuration.profileIds?.[0] === profile);
      assert.equal(active.configuration.boardId, board);
      if (corrected && count > 4) assert.equal(active.configuration.boardVersion, 2);
      const field = count === 4 ? 'app-ludo-board' : '.radial-field';
      await page.waitForSelector(field);
      page = await restart();
      await page.waitForSelector(field);
      assert.equal(read().sessionId, active.sessionId);
      adbScreencap(root + '/screenshots/' + edition + '-android-' + count + '-portrait.png');
      adb(['shell', 'wm', 'user-rotation', 'lock', '1']);
      await waitFor(() => page.evaluate(() => innerWidth > innerHeight), Boolean);
      await page.waitForSelector(field);
      adbScreencap(root + '/screenshots/' + edition + '-android-' + count + '-landscape.png');
      adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
      await waitFor(() => page.evaluate(() => innerHeight > innerWidth), Boolean);

      const samples = {};
      if (count === 6) {
        const travel = structuredClone(active);
        travel.revision++;
        travel.engine.players[0].tokens[0] = 12;
        page = await restart(travel);
        await page.waitForSelector(field);
        recording = record('six-step-forward');
        recording.catch(() => {});
        await watchMotion(page, 6);
        await page.click('.move-choice');
        await waitFor(read, save => save.engine.players[0].tokens[0] === 18);
        const normal = await waitFor(() => motion(page), timing => timing.forward?.endMs && timing.dice?.endMs);
        samples.diceMs = normal.dice.endMs - normal.dice.startMs;
        samples.sixStepMs = normal.forward.endMs - normal.forward.startMs;
        assert.ok(samples.diceMs > 800);
        assert.ok(samples.sixStepMs > 900);
        samples.forwardRecording = await recording;
        recording = undefined;

        if (process.argv.includes('--phase09r-interruptions')) {
          samples.interruptions = evidence.motionInterruptionChecks = [];
          const rollUncommitted = save => save.engine.stats.totalRolls === active.engine.stats.totalRolls;
          const rolledOnce = save => save.engine.stats.totalRolls === active.engine.stats.totalRolls + 1;
          for (const scenario of [{ stage: 'dice', face: 1, position: 13 },
            { stage: 'forward', face: 6, position: 18 }]) {
            console.log(edition, count, 'force-stop during', scenario.stage);
            page = await restart({ ...travel, revision: read().revision + 1 });
            await page.waitForSelector(field);
            await watchMotion(page, scenario.face);
            const retainedSelection = save => rollUncommitted(save) && save.engine.phase === 'SELECTING_TOKEN' &&
              save.engine.dice === scenario.face && save.engine.players[0].tokens[0] === 12;
            if (scenario.stage === 'forward') {
              await waitFor(read, retainedSelection);
              await page.click('.move-choice');
            }
            await waitFor(() => motion(page), effects => effects[scenario.stage]?.startMs);
            const beforeStop = await waitFor(read, save => scenario.stage === 'dice'
              ? save.engine.pendingRoll?.dice === scenario.face && rollUncommitted(save)
              : retainedSelection(save));
            assert.equal((await motion(page))[scenario.stage].endMs, undefined);
            page = await restart();
            await page.waitForSelector(field);
            if (scenario.stage === 'forward') {
              await waitFor(read, retainedSelection);
              await page.click('.move-choice');
            }
            const restored = await waitFor(read, save => save.engine.players[0].tokens[0] === scenario.position);
            assert.equal(restored.sessionId, beforeStop.sessionId);
            assert.ok(rolledOnce(restored));
            assert.equal(restored.engine.stats.totalMoves, active.engine.stats.totalMoves + 1);
            assert.equal(restored.engine.stats.totalCaptures, active.engine.stats.totalCaptures);
            samples.interruptions.push({ ...scenario, exactOnce: true });
          }
        }

        const capture = structuredClone(active);
        capture.revision = read().revision + 1;
        const order = corrected ? ['red', 'green', 'orange', 'blue', 'yellow', 'purple'] :
          ['red', 'green', 'yellow', 'blue', 'purple', 'orange'];
        const attacker = capture.engine.players[0];
        const defender = capture.engine.players.find(player => player.color === order[(order.indexOf(attacker.color) + 2) % 6]);
        attacker.tokens[0] = 63;
        defender.tokens[0] = 38;
        page = await restart(capture);
        await page.waitForSelector(field);
        recording = record('reverse-capture-and-recovery');
        recording.catch(() => {});
        await watchMotion(page, 1);
        await waitFor(() => motion(page), timing => timing.reverse?.endMs);
        const reverse = (await motion(page)).reverse;
        samples.reverseMs = reverse.endMs - reverse.startMs;
        assert.ok(samples.reverseMs > 1000);
        const committed = await waitFor(read, save => save.engine.players[0].captured === 1);
        assert.equal(committed.engine.players.find(player => player.id === defender.id).tokens[0], -1);
        page = await restart({ ...capture, revision: committed.revision + 1 });
        await page.waitForSelector(field);
        await watchMotion(page, 1);
        await waitFor(() => motion(page), timing => timing.reverse?.startMs);
        page = await restart();
        await page.waitForSelector(field);
        const recovered = read();
        assert.equal(recovered.engine.players[0].captured, 1);
        assert.equal(recovered.engine.players.find(player => player.id === defender.id).tokens[0], -1);
        assert.equal(recovered.engine.accounting[0].captures, 1);
        samples.captureRecovery = true;
        samples.reverseRecording = await recording;
        recording = undefined;

        await page.click('.game-topbar button[aria-label="Game settings"]');
        await page.selectOption('select[name="animationSpeed"]', 'cinematic');
        await page.click('button[aria-label="Close dialog"]');
        samples.podiumAnnouncements = [];
        for (const rank of [1, 2, 3]) {
          const seededRank = prepareTableFinish(active, finish);
          seededRank.revision = read().revision + 1;
          delete seededRank.engine.pendingRoll;
          const priorPlayers = seededRank.engine.players.slice(1, rank);
          seededRank.engine.ranking = priorPlayers.map(player => player.id);
          for (const player of seededRank.engine.players.slice(rank)) {
            player.tokens.fill(-1);
            player.finished = 0;
          }
          page = await restart(seededRank);
          await page.waitForSelector(field);
          recording = record('rank-' + rank);
          recording.catch(() => {});
          await watchMotion(page, 1);
          const observed = await waitFor(() => motion(page), effects => effects.home && effects.rank);
          const stoppedDuringRankBanner = await page.evaluate(() => Boolean(document.querySelector('.banner-card')));
          assert.ok(stoppedDuringRankBanner);
          page = await restart();
          await page.waitForSelector(field);
          assert.equal(await page.evaluate(() => document.querySelectorAll('.yard-rank-emblem').length), rank);
          assert.equal(await page.evaluate(() => Boolean(document.querySelector('.banner-card'))), false);
          assert.deepEqual(read().engine.ranking, [...seededRank.engine.ranking, seededRank.engine.players[0].id]);
          adbScreencap(root + '/screenshots/' + edition + '-android-yard-rank-' + rank + '.png');
          samples.podiumAnnouncements.push({ rank, label: observed.rank.label, stoppedDuringRankBanner, recording: await recording });
          recording = undefined;
        }
        await page.click('.game-topbar button[aria-label="Game settings"]');
        await page.selectOption('select[name="animationSpeed"]', 'relaxed');
        await page.click('button[aria-label="Close dialog"]');
      }

      console.log(edition, count, 'completing a prepared exact-home roll');
      const terminalSeed = prepareTableFinish(active, finish);
      terminalSeed.revision = read().revision + 1;
      delete terminalSeed.engine.pendingRoll;
      page = await restart(terminalSeed);
      await page.waitForSelector(field);
      recording = record(count + '-finish');
      recording.catch(() => {});
      await watchMotion(page, 1);
      await waitFor(() => motion(page), effects => effects.home);
      const terminal = await waitFor(read, save => save.engine.phase === 'GAME_OVER');
      assert.equal(terminal.engine.players.filter(player => player.finished === 4).length, count - 1);
      assert.equal(new Set(terminal.engine.ranking).size, count);
      assert.equal(terminal.engine.ranking.at(-1), terminal.engine.players.at(-1).id);
      page = await restart();
      await page.waitForSelector('.winner-card');
      const ledger = await waitFor(() => read(archiveFile), archive => archive.receipts.includes(active.sessionId));
      assert.equal(ledger.receipts.filter(id => id === active.sessionId).length, 1);
      const match = ledger.history.find(entry => entry.id === active.sessionId);
      assert.equal(match.boardId, board);
      assert.equal(match.seats.find(seat => seat.profileId === profile)?.rank, count - 1);
      assert.equal(match.seats.at(-1).xp, 0);
      assert.equal(match.seats.length, count);
      adbScreencap(root + '/screenshots/' + edition + '-android-' + count + '-podium.png');
      await page.click('.winner-card .primary-button:not([disabled])');
      const replay = await waitFor(read, save => save.sessionId !== active.sessionId);
      assert.equal(replay.configuration.boardId, board);
      assert.equal(replay.configuration.profileIds[0], profile);
      assert.deepEqual(read(archiveFile), ledger);
      evidence.completed.push({ count, board, offlineLaunch: true, portrait: true, landscape: true, nativeRestore: true,
        observedHomeCelebration: true, replay: true, careerExactlyOnce: true, samples,
        ranking: terminal.engine.ranking, scenario: 'Game set up in UI and completed from a prepared final checkpoint',
        recording: await recording });
      recording = undefined;
    }
    assert.deepEqual(evidence.errors, []);
    evidence.status = 'passed';
  } catch (error) {
    evidence.error = error.stack;
    throw error;
  } finally {
    await recording?.catch(() => {});
    writeFileSync(root + '/android/' + edition + '-expanded-runtime.json', JSON.stringify(evidence, null, 2) + '\n');
    await client?.browser.close();
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', currentMode === '1' ? 'enable' : 'disable'], true);
    adb(['shell', 'wm', 'user-rotation', ...currentRotation.trim().split(/\s+/)], true);
  }
}
