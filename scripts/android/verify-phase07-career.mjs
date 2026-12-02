import assert from 'node:assert/strict';

export const name = 'Arena QA';

export async function createProfileMatch(page, playerCount = 2, configure = async () => {}) {
  await page.waitForSelector('.home-screen');
  await page.click('.home-links button:nth-child(3)');
  await page.waitForSelector('.career-screen');
  await page.evaluate(value => {
    const field = document.querySelector('.career-card input');
    field.value = value;
  }, name);
  await page.click('.career-card button[type="submit"]');
  await page.waitForSelector('#profile-title');
  assert.equal((await page.textContent('#profile-title')).trim(), name);
  await page.click('.career-header button');
  await page.click('.home-actions > button:first-child');
  await page.selectOption('select[name="playerCount"]', String(playerCount));
  const profileId = await waitFor(
    () => page.evaluate(() => document.querySelector('#player-profile-0 option:nth-child(2)')?.value),
    Boolean
  );
  await page.selectOption('#player-profile-0', profileId);
  await configure(page);
  await page.click('.start-game-btn');
  await page.waitForSelector('.game-screen');
  return profileId;
}

export function prepareFinish(seed, finish = 56) {
  const snapshot = structuredClone(seed);
  snapshot.revision++;
  assert.equal(snapshot.configuration.ruleset, 'traditional-v2');
  const [winner] = snapshot.engine.players;
  winner.tokens = [finish, finish, finish, finish - 1];
  winner.finished = 3;
  snapshot.engine.pendingRoll = { playerId: winner.id, dice: 1 };
  return snapshot;
}

export function prepareTableFinish(seed, finish) {
  const snapshot = prepareFinish(seed, finish);
  snapshot.engine.phase = 'WAITING_FOR_ROLL';
  snapshot.engine.dice = null;
  snapshot.engine.consecutiveSixes = 0;
  snapshot.engine.ranking = snapshot.engine.players.slice(1, -1).map(player => {
    player.tokens.fill(finish);
    player.finished = 4;
    return player.id;
  });
  return snapshot;
}

export async function waitFor(read, predicate, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await read();
    if (value && predicate(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  throw new Error('Expected persisted state did not arrive');
}

export function verifyRecorded(ledger, id, profileId, edition) {
  assert.equal(ledger.edition, edition);
  const history = ledger.history.filter(match => match.id === id);
  assert.equal(ledger.receipts.filter(receipt => receipt === id).length, 1);
  assert.equal(history.length, 1);
  const [match] = history;
  assert.equal(match.ruleset, 'traditional-v2');
  assert.equal(match.mode, 'classic');
  assert.equal(match.rolls, 1);
  assert.equal(match.seats[0].events.automatic, 1);
  assert.equal(match.seats[0].events.distance, 1);
  assert.equal(match.seats[0].events.homeBonuses, 0);
  assert.equal(match.seats[0].xp, 70);
  const player = ledger.profiles.find(profile => profile.id === profileId);
  assert.equal(player.xp, 70);
  assert.equal(player.totals.matches, 1);
  assert.equal(player.totals.wins, 1);
  assert.equal(player.achievements.length, new Set(player.achievements).size);
}

export async function verifyHistoryUi(page) {
  await page.click('.career-tabs button:nth-child(2)');
  await page.waitForSelector('.match-list button');
  await page.click('.match-list button');
  await page.waitForSelector('#match-detail-title');
  assert.match(await page.textContent('[aria-labelledby="match-detail-title"]'), /Traditional rules/);
  assert.match(await page.textContent('[aria-labelledby="match-detail-title"]'), /1 automatic/);
  await page.click('[aria-labelledby="match-detail-title"] button');
}
