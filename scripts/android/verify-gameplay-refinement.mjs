import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';

const moves = '.move-choice:not([disabled])';
const die = '.dice-3d-stage:not([disabled])';

function fixture(seed, name, position, roll, opponents = []) {
  const snap = structuredClone(seed);
  snap.sessionId = 'refinement-' + name;
  snap.revision = 1;
  snap.configuration.ruleset = 'traditional-v2';
  snap.configuration.gameMode = 'classic';
  snap.configuration.players.forEach(p => { p.type = 'human'; });
  snap.engine.players.forEach((p, i) => {
    Object.assign(p, { type: 'human', tokens: i ? (opponents[i - 1] ?? [-1, -1, -1, -1]) : position, captured: 0 });
    p.finished = p.tokens.filter(pos => pos === 56).length;
  });
  Object.assign(snap.engine, {
    phase: roll ? 'SELECTING_TOKEN' : 'WAITING_FOR_ROLL',
    dice: roll,
    currentPlayerIndex: 0,
    consecutiveSixes: 0,
    ranking: [],
    history: [],
    stats: { totalRolls: 0, totalMoves: 0, totalCaptures: 0, totalSixes: 0 }
  });
  delete snap.engine.pendingRoll;
  delete snap.metadata.completedAt;
  return snap;
}

export async function verifyGameplay({ platform, edition, boot, seed, read, reopen, rotate, screenshot, record, output, build }) {
  const proofs = { platform, edition, build, scenarios: {} };
  const waitLimit = seed.engine.accounting && platform.startsWith('Android') ? 90_000 : 30_000;
  const saveProof = () => writeFileSync(output, JSON.stringify(proofs, null, 2) + '\n');
  const waitForRollButton = async () => {
    try {
      await reopen.page.waitForSelector(die, { timeout: waitLimit });
    } catch (error) {
      const surface = await reopen.page.evaluate(() => ({
        visibility: document.visibilityState,
        game: Boolean(document.querySelector('.game-screen')),
        announcement: document.querySelector('.announcement')?.textContent,
        dice: Array.from(document.querySelectorAll('.dice-3d-stage'), el => ({
          label: el.getAttribute('aria-label'), disabled: el.disabled
        }))
      }));
      throw new Error(`${error.message} · ${JSON.stringify(surface)}`, { cause: error });
    }
  };
  assert.equal(seed.configuration.ruleset, 'traditional-v2');
  assert.deepEqual(seed.engine.players.slice(0, 2).map(p => p.color), ['red', 'green']);
  proofs.scenarios.initialMatch = true;
  saveProof();

  const latest = async predicate => {
    const deadline = Date.now() + waitLimit;
    do {
      const snapshot = await read();
      if (snapshot && predicate(snapshot)) return snapshot;
      await new Promise(resolve => setTimeout(resolve, 80));
    } while (Date.now() < deadline);
    throw new Error('Expected checkpoint did not reach storage');
  };

  async function rollAt(fraction) {
    await waitForRollButton();
    await reopen.page.evaluate(value => {
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = array => {
        if (array instanceof Uint32Array && array.length === 1) {
          crypto.getRandomValues = original;
          array[0] = Math.floor(value * 0x100000000);
          return array;
        }
        return original(array);
      };
    }, fraction);
    await reopen.page.click(die);
  }

  await boot(fixture(seed, 'six', [56, 56, 56, 50], null));
  await rollAt(0.98);
  await reopen.page.waitForSelector(moves);
  assert.equal(await reopen.page.locator(moves).count(), 1);
  const six = await latest(snap => snap.engine.phase === 'SELECTING_TOKEN');
  assert.equal(six.engine.stats.totalMoves, 0);
  assert.equal(six.engine.dice, 6);
  await screenshot('six-manual');
  proofs.scenarios.manualSix = true;
  saveProof();

  await boot(fixture(seed, 'entry', [50, -1, -1, -1], null));
  await rollAt(0.03);
  const entry = await latest(snap => snap.engine.stats.totalMoves === 1);
  assert.equal(entry.engine.players[0].tokens[0], 51);
  assert.equal(entry.engine.currentPlayerIndex, 1);
  assert.equal(entry.engine.stats.totalMoves, 1);
  assert.equal(await reopen.page.locator('.entry-arrow').count(), 4);
  assert.equal(await reopen.page.locator('.game-topbar .mode-tag').count(), 0);
  assert.ok(await reopen.page.locator('.topbar-wordmark').isVisible());
  await screenshot('direct-home-entry');
  proofs.scenarios.automaticHomeEntry = entry.engine.stats;
  saveProof();
  await rotate(true);
  await reopen.page.waitForSelector('.game-screen');
  await screenshot('landscape');
  proofs.scenarios.portraitAndLandscape = true;
  saveProof();

  await boot(fixture(seed, 'home', [55, -1, -1, -1], 1));
  const home = await latest(snap => snap.engine.stats.totalMoves === 1);
  await waitForRollButton();
  assert.equal(home.engine.players[0].tokens[0], 56);
  assert.equal(home.engine.currentPlayerIndex, 0);
  assert.equal(home.engine.stats.totalRolls, 1);
  assert.equal(home.engine.stats.totalMoves, 1);
  proofs.scenarios.homeBonus = home.engine.stats;
  saveProof();

  // Two green tokens on the same unsafe cell, with a second red token active
  // so the user can choose the capturing token through the normal controls.
  await boot(fixture(seed, 'capture', [13, 24, -1, -1], 5, [[5, 5, -1, -1]]));
  await reopen.page.waitForSelector(moves);
  assert.equal(await reopen.page.locator(moves).count(), 2);
  const recording = record?.('reverse-capture');
  await reopen.page.click('.move-choice:first-child');
  await reopen.page.waitForSelector('.captured-traveler');
  const capture = await read();
  assert.equal(capture.engine.stats.totalMoves, 1);
  assert.equal(capture.engine.stats.totalCaptures, 2);
  assert.equal(capture.engine.currentPlayerIndex, 0);
  assert.deepEqual(capture.engine.players[1].tokens, [-1, -1, -1, -1]);
  if (capture.engine.accounting) {
    assert.equal(capture.engine.accounting[0].manual, 1);
    assert.equal(capture.engine.accounting[0].distance, 5);
    assert.equal(capture.engine.accounting[0].captures, 2);
    assert.equal(capture.engine.accounting[0].captureBonuses, 1);
    assert.equal(capture.engine.accounting[1].captured, 2);
  }
  await screenshot('reverse-capture');
  await recording;
  // Re-run without the recording overhead for a force-stop in the reverse phase.
  if (recording) {
    await boot(fixture(seed, 'capture-recovery', [13, 24, -1, -1], 5, [[5, 5, -1, -1]]));
    await reopen.page.click('.move-choice:first-child');
    await reopen.page.waitForSelector('.captured-traveler');
  }
  await reopen.restart();
  await waitForRollButton();
  const recovered = await read();
  assert.deepEqual(recovered.engine.stats, capture.engine.stats);
  assert.deepEqual(recovered.engine.accounting, capture.engine.accounting);
  assert.deepEqual(recovered.engine.players, capture.engine.players);
  assert.equal(recovered.engine.currentPlayerIndex, 0);
  proofs.scenarios.reverseCaptureAndRecovery = recovered.engine.stats;
  if (recovered.engine.accounting) proofs.scenarios.reverseCaptureAccounting = recovered.engine.accounting;
  saveProof();

  const old = fixture(seed, 'legacy', [57, 57, 57, 56], 1);
  delete old.configuration.ruleset;
  old.engine.players[0].finished = 3;
  await boot(old);
  await reopen.page.waitForSelector(moves);
  assert.equal((await read()).engine.players[0].tokens[3], 56);
  assert.equal(await reopen.page.locator(moves).count(), 1);
  proofs.scenarios.legacyRouteRetained = true;
  saveProof();

  const asymmetric = fixture(seed, 'asymmetric', [14, -1, -1, -1], null);
  asymmetric.configuration.gameMode = 'advantage';
  asymmetric.configuration.advantagePreset = 'strong';
  if (asymmetric.configuration.careerEdition) asymmetric.configuration.careerEdition = 'personal';
  await boot(asymmetric);
  if (edition === 'commercial') {
    await reopen.page.waitForSelector('.incompatible-card');
    assert.match(await reopen.page.textContent('.incompatible-card'), /needs? Personal Edition/);
    assert.deepEqual(await read(), asymmetric);
    await reopen.page.click('.home-actions button');
    await reopen.page.waitForSelector('.mode-grid');
    assert.equal(await reopen.page.locator('.mode-grid button').count(), 1);
    assert.equal(await reopen.page.locator('.advantage-settings').count(), 0);
    await screenshot('commercial-setup');
    proofs.scenarios.asymmetricSavePreserved = true;
  } else {
    await reopen.page.waitForSelector('.game-screen');
    assert.equal(await reopen.page.locator('.game-topbar .mode-tag').count(), 0);
    assert.equal((await read()).configuration.gameMode, 'advantage');
    await screenshot('personal-header');
    proofs.scenarios.advantagePreserved = true;
    saveProof();

  }
  if (edition === 'personal' && platform.startsWith('Chromium')) {
    const bots = fixture(seed, 'four-bots', [3, 15, 26, 39], null,
      [[4, 17, 28, 41], [2, 12, 34, 46], [1, 18, 31, 42]]);
    bots.configuration.difficulty = 'hard';
    for (const player of [...bots.engine.players, ...bots.configuration.players]) player.type = 'computer';
    await boot(bots);
    await reopen.page.waitForSelector('.game-screen');
    const startedAt = Date.now();
    const deadline = startedAt + 60000;
    let progressed;
    do {
      progressed = await read();
      if (progressed.engine.stats.totalRolls >= 12) break;
      await new Promise(resolve => setTimeout(resolve, 180));
    } while (Date.now() < deadline);
    assert.equal(progressed.sessionId, bots.sessionId);
    assert.ok(progressed.engine.stats.totalRolls >= 12 && progressed.engine.stats.totalMoves > 0);
    await screenshot('four-bots');
    proofs.scenarios.fourHardBots = { elapsedMs: Date.now() - startedAt, ...progressed.engine.stats };
  }
  proofs.complete = true;
  saveProof();
  return proofs;
}
