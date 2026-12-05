import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { waitFor } from './verify-phase07-career.mjs';

export async function verifyAllComputerMatches({ adb, connectWebViewCdp, PKG, ACTIVITY, CDP_PORT }) {
  const edition = PKG.endsWith('.commercial') ? 'commercial' : 'personal';
  const folder = process.env.LUDO_PHASE07E_ANDROID_ARTIFACTS ?? 'phase09-android-artifacts';
  const apk = 'dist/' + folder + '/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const root = process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-09-r/evidence';
  const network = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  const read = key => {
    const text = adb(['shell', 'run-as', PKG, 'cat', `files/ludo-arena-checkpoints/${key}.json`], true);
    return text.startsWith('{') ? JSON.parse(text) : null;
  };
  const checkpoint = () => read('ludo-arena-save');
  const report = { edition, status: 'IN PROGRESS', scope: 'Two consecutive matches and one replay at default motion with all seats controlled by shipped AI.',
    actualDice: true, matches: [], errors: [] };
  const output = root + '/android/' + edition + '-all-computer.json';
  const saveReport = () => writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  mkdirSync(root + '/android', { recursive: true });
  let client;
  try {
    assert.ok(adb(['install', '-r', '-d', apk]).includes('Success'));
    const installed = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    report.apkSha256 = adb(['shell', 'sha256sum', installed]).split(/\s+/)[0];
    assert.equal(report.apkSha256, createHash('sha256').update(readFileSync(apk)).digest('hex'));
    adb(['shell', 'pm', 'clear', PKG]);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    client = await connectWebViewCdp();
    const { page, pid } = client;
    page.on('pageerror', error => report.errors.push(error.message));
    await page.click('.home-actions > button:first-child');
    await page.selectOption('select[name="playerCount"]', '2');
    await page.selectOption('#player-type-0', 'computer');
    await page.selectOption('#player-type-1', 'computer');
    await page.click('.start-game-btn');
    let previousSession;
    for (let i = 0; i < 2; i++) {
      const initial = await waitFor(checkpoint, value => value.sessionId !== previousSession);
      assert.ok(initial.configuration.players.every(player => player.type === 'computer'));
      assert.ok(initial.engine.players.every(player => player.type === 'computer'));
      const start = performance.now();
      let previousRoll = -1;
      let lastProgress = start;
      let current = initial;
      while (current.engine.phase !== 'GAME_OVER') {
        assert.ok(performance.now() - start < 40 * 60_000, 'All-computer match exceeded the deadline');
        assert.ok(performance.now() - lastProgress < 45_000, 'All-computer turn progression stopped');
        await pause(2500);
        current = await waitFor(checkpoint, value => value.sessionId === initial.sessionId);
        const rolls = current.engine.stats.totalRolls;
        if (rolls !== previousRoll) {
          previousRoll = rolls;
          lastProgress = performance.now();
        }
        assert.equal(adb(['shell', 'pidof', PKG]).split(/\s+/)[0], pid);
        assert.deepEqual(report.errors, []);
      }
      assert.equal(new Set(current.engine.ranking).size, 2);
      assert.ok(current.engine.stats.totalMoves > 0);
      assert.ok(current.engine.accounting.every(seat => seat.manual === 0 && seat.automatic === 0));
      assert.equal(current.engine.accounting.reduce((sum, seat) => sum + seat.computer, 0),
        current.engine.stats.totalMoves);
      const ledger = await waitFor(() => read('ludo-arena-career-' + edition),
        value => value.receipts.includes(current.sessionId));
      assert.equal(ledger.receipts.filter(id => id === current.sessionId).length, 1);
      assert.deepEqual(ledger.profiles, []);
      const history = ledger.history.filter(record => record.id === current.sessionId);
      assert.equal(history.length, 1);
      assert.ok(history[0].seats.every(seat =>
        seat.type === 'computer' && seat.profileId === null && seat.xp === 0 && seat.unlocks.length === 0));
      await page.waitForSelector('.winner-card');
      report.matches.push({ elapsedMs: Math.round(performance.now() - start), stats: current.engine.stats,
        ranking: current.engine.ranking, uninterrupted: true, uniqueHistoryRecord: true,
        profileRewards: 0 });
      saveReport();
      previousSession = current.sessionId;
      if (i === 0) await page.click('app-winner-celebration .primary-button');
    }
    assert.equal(adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']), '1');
    report.status = 'PASS';
  } catch (error) {
    report.status = 'FAIL';
    report.errors.push(error.message);
    throw error;
  } finally {
    saveReport();
    await client?.browser.close();
    adb(['forward', '--remove', 'tcp:' + CDP_PORT], true);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', network === '1' ? 'enable' : 'disable'], true);
  }
}
