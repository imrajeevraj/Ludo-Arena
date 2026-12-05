import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

// A debugger stop makes these sub-frame operations observable on the installed
// release JavaScript. ADB terminates the process before the paused call returns.
export async function testCriticalRecovery({ start, stop, read, write, connect, output }) {
  const key = 'ludo-arena-save';
  stop();
  const original = read(key);
  const results = [];
  let client;
  try {
    for (const phase of ['computer decision', 'save and exit']) {
      write(key, original);
      start();
      client = await connect();
      await client.page.waitForSelector('.game-screen');
      const ai = phase === 'computer decision';
      const fixture = structuredClone(original);
      fixture.sessionId = ai ? 'sess-critical-bot' : 'sess-critical-save';
      fixture.revision = 1;
      for (const players of [fixture.engine.players, fixture.configuration.players]) {
        players.forEach((player, index) => { player.type = ai && index === 0 ? 'computer' : 'human'; });
      }
      fixture.engine.players.forEach(player => {
        Object.assign(player, { tokens: [-1, -1, -1, -1], finished: 0, captured: 0 });
      });
      fixture.engine.players[0].tokens = [4, 8, -1, -1];
      Object.assign(fixture.engine, {
        phase: 'SELECTING_TOKEN', dice: 3, currentPlayerIndex: 0, consecutiveSixes: 0,
        ranking: [], history: [], stats: { totalRolls: 0, totalMoves: 0, totalCaptures: 0, totalSixes: 0 }
      });
      delete fixture.engine.pendingRoll;
      delete fixture.metadata.completedAt;
      const location = await client.page.evaluate(async isBot => {
        const url = Array.from(document.scripts, s => s.src).find(s => /\/main-[^/]+\.js$/.test(s));
        const source = await (await fetch(url)).text();
        const needle = isBot ? 'decideSync(' : 'backHome(){';
        const method = isBot ? /decideSync\(\w+\)\{/.exec(source)?.index : source.indexOf(needle);
        if (method == null || method < 0) throw new Error('Expected method missing from production bundle');
        const at = source.indexOf(isBot ? 'this.engine.decide(' : 'this.sessionFacade.pauseSession(', method);
        if (at < 0 || at - method > 600) throw new Error('Expected call missing from production method');
        const lines = source.slice(0, at).split('\n');
        return {url, lineNumber: lines.length - 1, columnNumber: lines.at(-1).length};
      }, ai);
      await client.page.send('Debugger.enable');
      const bp = await client.page.send('Debugger.setBreakpointByUrl', location);
      let hit;
      client.page.onDebuggerPause(event => { hit = event; });
      // Let the outgoing activity checkpoint first so it cannot overwrite the fixture.
      await client.page.send('Page.navigate', { url: 'about:blank' });
      await new Promise(resolve => setTimeout(resolve, 500));
      write(key, fixture);
      await client.page.send('Page.navigate', { url: 'https://localhost/' });
      if (!ai) {
        await new Promise(resolve => setTimeout(resolve, 500));
        await client.page.waitForSelector('.move-choice:not([disabled])');
        await client.page.evaluate(() => setTimeout(() => document.querySelector('button[aria-label="Save and exit"]').click(), 30));
      }
      const deadline = Date.now() + 20000;
      while (!hit && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
      assert.ok(hit?.hitBreakpoints?.includes(bp.breakpointId),
        'Expected OS kill point was not reached: ' + phase + ', last session ' + read(key).sessionId);
      const method = hit.callFrames[0].functionName;
      stop();
      await client.browser.close();
      const atDeath = read(key);
      assert.equal(atDeath.sessionId, fixture.sessionId);
      assert.equal(atDeath.engine.stats.totalMoves, 0);
      start();
      client = await connect();
      await client.page.waitForSelector(ai ? '.dice-3d-stage:not([disabled])' : '.move-choice:not([disabled])');
      let recovered;
      const settle = Date.now() + 5000;
      do {
        recovered = read(key);
        if (recovered.engine.stats.totalMoves === Number(ai)) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      } while (Date.now() < settle);
      assert.equal(recovered.sessionId, fixture.sessionId);
      assert.equal(recovered.engine.stats.totalMoves, Number(ai));
      assert.equal(recovered.engine.stats.totalRolls, Number(ai));
      assert.equal(recovered.engine.stats.totalCaptures, 0);
      if (!ai) assert.deepEqual(recovered.engine, atDeath.engine);
      results.push({phase, method, diskPhase: atDeath.engine.phase, recoveredPhase: recovered.engine.phase,
        sameSession: true, stats: recovered.engine.stats});
      writeFileSync(output, JSON.stringify(results, null, 2) + '\n');
      await client.browser.close();
      stop();
    }
  } finally {
    if (client) await client.browser.close();
    stop();
    write(key, original);
  }
}

// Run against the dedicated emulator after the four-player test. Each fixture
// starts a turn through ordinary UI controls on the exact installed APK.
export async function testAnimationRecovery({ start, stop, read, write, connect, output }) {
  const saveKey = 'ludo-arena-save';
  const prefsKey = 'ludo-arena-prefs';
  stop();
  const original = read(saveKey);
  const preferences = read(prefsKey);
  assert.deepEqual(original.engine.players.slice(0, 2).map(p => p.color), ['red', 'green']);
  const results = [];
  let client;
  try {
    write(prefsKey, { ...preferences, visualQuality: 'HIGH' });
    for (const [phase, observedSelector] of [
      ['waiting', '.dice-3d-stage:not([disabled])'],
      ['dice', '.dice-3d-stage.is-rolling'],
      ['selection', '.move-choice:not([disabled])'],
      ['hop', '.hopping-token-stage'],
      ['capture', '.captured-traveler']
    ]) {
      const selection = ['selection', 'hop', 'capture'].includes(phase);
      const fixture = structuredClone(original);
      fixture.sessionId = 'sess-android-recovery-' + phase;
      fixture.revision = 1;
      for (const player of [...fixture.configuration.players, ...fixture.engine.players]) player.type = 'human';
      for (const player of fixture.engine.players) {
        Object.assign(player, { tokens: [-1, -1, -1, -1], finished: 0, captured: 0 });
      }
      fixture.engine.players[0].tokens = [13, 26, -1, -1];
      fixture.engine.players[1].tokens[0] = 5; // Green 5 and red 18 share an unsafe square.
      Object.assign(fixture.engine, {
        currentPlayerIndex: 0, phase: selection ? 'SELECTING_TOKEN' : 'WAITING_FOR_ROLL',
        dice: selection ? 5 : null, consecutiveSixes: 0, history: [], ranking: [],
        stats: { totalRolls: 0, totalMoves: 0, totalCaptures: 0, totalSixes: 0 }
      });
      delete fixture.engine.pendingRoll;
      delete fixture.metadata.completedAt;
      write(saveKey, fixture);
      start();
      client = await connect();
      await client.page.waitForSelector('.game-screen');
      if (phase === 'dice') await client.page.click('.dice-3d-stage:not([disabled])');
      if (phase === 'hop' || phase === 'capture') await client.page.click('.move-choice:not([disabled])');
      await client.page.waitForSelector(observedSelector);
      stop();
      const atDeath = read(saveKey);
      await client.browser.close();
      start();
      client = await connect();
      const recoverSelection = Boolean(atDeath.engine.pendingRoll) || atDeath.engine.phase === 'SELECTING_TOKEN';
      await client.page.waitForSelector(recoverSelection ? '.move-choice:not([disabled])' : '.dice-3d-stage:not([disabled])');
      const recovered = read(saveKey);
      assert.equal(recovered.sessionId, fixture.sessionId);
      assert.deepEqual(recovered.engine.stats, atDeath.engine.stats);
      assert.deepEqual(recovered.engine.players, atDeath.engine.players);
      const die = atDeath.engine.pendingRoll?.dice ?? atDeath.engine.dice;
      if (recoverSelection) {
        const announcement = await client.page.textContent('.announcement');
        assert.ok(announcement?.includes(String(die)), 'Recovered announcement should contain the saved die');
      }
      let replayStats;
      if (phase === 'hop' || phase === 'capture') {
        if (recovered.engine.stats.totalMoves === 0) await client.page.click('.move-choice:not([disabled])');
        await client.page.waitForSelector('.dice-3d-stage:not([disabled])');
        const deadline = Date.now() + 5000;
        do {
          replayStats = read(saveKey).engine.stats;
          if (replayStats.totalMoves === 1) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        } while (Date.now() < deadline);
        assert.equal(replayStats.totalMoves, 1);
        assert.equal(replayStats.totalCaptures, 1);
      }
      results.push({ phase, observedSelector, checkpointPhase: atDeath.engine.phase, die,
        pendingAtDeath: Boolean(atDeath.engine.pendingRoll), revisionAtDeath: atDeath.revision,
        recoveredRevision: recovered.revision, sameSessionAndBoard: true, replayStats });
      writeFileSync(output, JSON.stringify(results, null, 2) + '\n');
      await client.browser.close();
      stop();
    }
  } finally {
    if (client) await client.browser.close();
    stop();
    write(saveKey, original);
    write(prefsKey, preferences);
  }
}
