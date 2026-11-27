import { chromium } from 'playwright-core';
import * as fs from 'node:fs';
import * as path from 'node:path';

const CANDIDATE_BROWSERS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

const executablePath = CANDIDATE_BROWSERS.find(p => p && fs.existsSync(p));
if (!executablePath) {
  console.error('No local Chrome or Edge executable found.');
  process.exit(2);
}

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4310';
const screenshotDir = path.resolve('audit/phase-02/evidence/screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });
fs.mkdirSync(path.resolve('audit/phase-02/evidence/tests'), { recursive: true });

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--disable-gpu', '--no-sandbox']
});

try {
  const browserVersion = browser.version();
  const pageErrors = [];

  // ============================================================================
  // WORKFLOW 1: Home -> Setup -> Start Game -> Roll -> Save & Exit -> Continue Game -> Play
  // + Measure Browser Resume Latency (25 cycles) & Replace-Save Confirmation Modal
  // ============================================================================
  const ctx1 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const page1 = await ctx1.newPage();
  page1.on('pageerror', err => pageErrors.push(String(err)));

  await page1.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page1.click('.home-actions .primary-button'); // Play Offline -> Setup
  await page1.waitForSelector('.setup-screen');
  await page1.click('.setup-screen .primary-button'); // Start Game
  await page1.waitForSelector('app-ludo-board');

  // Click active player's dice to roll
  await page1.click('app-player-panel.is-active app-dice-3d, app-player-panel app-dice, .dice-button, button[aria-label*="Roll"]', { timeout: 5000 }).catch(async () => {
    await page1.locator('button').filter({ hasText: /roll/i }).first().click({ timeout: 3000 }).catch(() => {});
  });
  await page1.waitForTimeout(350);

  // If a token is highlighted (rolled 6), select it
  const selectable = page1.locator('button.can-select, .yard-slot.can-select');
  if ((await selectable.count()) > 0) {
    await selectable.first().click();
    await page1.waitForTimeout(350);
  }

  // Wait until Save & Exit button is enabled and click it
  await page1.waitForSelector('button[aria-label="Save and exit"]:not([disabled])');
  await page1.click('button[aria-label="Save and exit"]');
  await page1.waitForSelector('.continue-button');
  await page1.screenshot({
    path: path.join(screenshotDir, '01-home-continue-game-card.png'),
    fullPage: true
  });

  const homeSummaryText = await page1.textContent('.resume-card');

  // Verify New Game confirmation modal protects saved match!
  await page1.click('.home-actions button:has-text("New Game")');
  await page1.waitForSelector('.setup-screen');
  await page1.click('.setup-screen .primary-button'); // Start Game while save exists -> Confirm modal!
  await page1.waitForSelector('.confirm-modal');
  await page1.screenshot({
    path: path.join(screenshotDir, '02-setup-replace-save-confirm-modal.png'),
    fullPage: true
  });
  await page1.click('.confirm-modal button:has-text("Keep Saved Match")');
  await page1.click('.setup-screen .back-button');
  await page1.waitForSelector('.continue-button');

  // Measure actual browser Continue Game latency across 25 Save & Exit <-> Continue cycles
  const resumeLatenciesMs = [];
  for (let i = 0; i < 25; i++) {
    const startResume = await page1.evaluate(async () => {
      const btn = document.querySelector('.continue-button');
      const t0 = performance.now();
      btn.click();
      await new Promise(requestAnimationFrame);
      return performance.now() - t0;
    });
    await page1.waitForSelector('app-ludo-board');
    resumeLatenciesMs.push(startResume);
    if (i < 24) {
      await page1.click('button[aria-label="Save and exit"]');
      await page1.waitForSelector('.continue-button');
    }
  }
  resumeLatenciesMs.sort((a, b) => a - b);

  // Repeated browser reload & restore verification (20 reloads)
  let reloadsRestoredToGame = 0;
  for (let r = 0; r < 20; r++) {
    await page1.reload({ waitUntil: 'domcontentloaded' });
    await page1.waitForSelector('app-ludo-board');
    reloadsRestoredToGame++;
  }
  await ctx1.close();

  // ============================================================================
  // WORKFLOW 2: Custom Match -> Save -> Reload -> Complete -> Play Again -> Verify Config
  // ============================================================================
  const ctx2 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const page2 = await ctx2.newPage();
  page2.on('pageerror', err => pageErrors.push(String(err)));

  await page2.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page2.click('.home-actions .primary-button');
  await page2.waitForSelector('.setup-screen');
  await page2.click('.preset-btn'); // Yellow (You) vs Red (Bot)
  await page2.locator('.mode-grid button').nth(1).click(); // Blue & Green Advantage
  await page2.selectOption('select[name="advantagePreset"]', 'custom');
  await page2.fill('input[name="blueSix"]', '46');
  await page2.fill('input[name="redSix"]', '12');
  await page2.click('.setup-screen .primary-button');
  await page2.waitForSelector('app-ludo-board');

  // Reload browser and confirm custom V2 match restores
  await page2.reload({ waitUntil: 'domcontentloaded' });
  await page2.waitForSelector('app-ludo-board');

  // Seed near-complete state for Yellow (You) in V2 save, reload into GAME_OVER, click Play Again, verify config!
  const beforeReplaySnap = await page2.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.players[0].tokens = [57, 57, 57, 57];
    raw.engine.players[0].finished = 4;
    raw.engine.ranking = [1, 2];
    raw.engine.phase = 'GAME_OVER';
    raw.engine.dice = null;
    delete raw.engine.pendingRoll;
    raw.metadata.completedAt = raw.metadata.updatedAt;
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
    return raw.sessionId;
  });
  await page2.reload({ waitUntil: 'domcontentloaded' });
  await page2.waitForSelector('app-winner-celebration .primary-button');
  await page2.screenshot({
    path: path.join(screenshotDir, '03-completed-custom-match-celebration.png'),
    fullPage: true
  });

  await page2.click('app-winner-celebration .primary-button'); // Play Again
  await page2.waitForSelector('app-ludo-board');
  const replayedV2 = await page2.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  await ctx2.close();

  // ============================================================================
  // WORKFLOW 3: Browser Storage Disabled (SecurityError) -> Memory-Only Play & Continue
  // ============================================================================
  const ctx3 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  await ctx3.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked storage in restricted context', 'SecurityError');
      }
    });
  });
  const page3 = await ctx3.newPage();
  page3.on('pageerror', err => pageErrors.push(String(err)));

  await page3.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page3.click('.home-actions .primary-button');
  await page3.waitForSelector('.setup-screen');
  await page3.click('.setup-screen .primary-button');
  await page3.waitForSelector('.storage-warning-banner');
  await page3.screenshot({
    path: path.join(screenshotDir, '04-memory-only-storage-warning-gameplay.png'),
    fullPage: true
  });

  const warningText = (await page3.textContent('.storage-warning-banner'))?.trim() ?? '';
  await page3.click('button[aria-label="Save and exit"]');
  await page3.waitForSelector('.continue-button');
  await page3.screenshot({
    path: path.join(screenshotDir, '05-memory-only-home-continue.png'),
    fullPage: true
  });
  const memResumeText = (await page3.textContent('.resume-card'))?.trim() ?? '';
  await page3.click('.continue-button');
  await page3.waitForSelector('app-ludo-board');
  const memContinuedInGame = (await page3.locator('app-ludo-board').count()) === 1;
  await ctx3.close();

  // ============================================================================
  // WORKFLOW 4: Legacy V1 Save -> Launch App -> Migrate to V2 -> Resume -> Save -> Reload
  // ============================================================================
  const ctx4 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const page4 = await ctx4.newPage();
  page4.on('pageerror', err => pageErrors.push(String(err)));

  await page4.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page4.evaluate(() => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'LegacyRed', color: 'red', type: 'human', tokens: [14, 0, -1, -1], finished: 0, captured: 1 },
          { id: 2, name: 'LegacyGreen', color: 'green', type: 'human', tokens: [5, -1, -1, -1], finished: 0, captured: 0 },
          { id: 3, name: 'LegacyYellow', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        phase: 'SELECTING_TOKEN',
        dice: 3,
        gameMode: 'advantage',
        advantagePreset: 'mild',
        difficulty: 'hard',
        diceDisplayByPlayer: [[1, 3]]
      })
    );
  });

  await page4.reload({ waitUntil: 'domcontentloaded' });
  await page4.waitForSelector('app-ludo-board');
  await page4.screenshot({
    path: path.join(screenshotDir, '06-legacy-v1-migrated-restored-selecting-token.png'),
    fullPage: true
  });

  const migratedStored = await page4.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  await page4.click('button[aria-label="Save and exit"]');
  await page4.waitForSelector('.continue-button');
  await page4.click('.continue-button');
  await page4.waitForSelector('app-ludo-board');
  await page4.reload({ waitUntil: 'domcontentloaded' });
  await page4.waitForSelector('app-ludo-board');
  const afterReloadStored = await page4.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  await ctx4.close();

  const report = {
    browserVersion,
    testedOrigin: BASE_URL,
    pageErrorsCount: pageErrors.length,
    pageErrors,
    workflow1_saveExitAndContinue: {
      passed: Boolean(homeSummaryText && homeSummaryText.includes('Continue Game')),
      homeSummaryText: homeSummaryText?.trim(),
      resumeLatencySamples: resumeLatenciesMs.length,
      resumeP50Ms: Number(percentile(resumeLatenciesMs, 50).toFixed(2)),
      resumeP95Ms: Number(percentile(resumeLatenciesMs, 95).toFixed(2)),
      resumeMaxMs: Number(resumeLatenciesMs[resumeLatenciesMs.length - 1].toFixed(2)),
      targetResumeP95Ms: 200,
      meetsResumeTarget: percentile(resumeLatenciesMs, 95) <= 200,
      repeatedBrowserReloadsTested: 20,
      repeatedBrowserReloadsSucceeded: reloadsRestoredToGame
    },
    workflow2_customReplayAfterReload: {
      passed:
        replayedV2.version === 2 &&
        replayedV2.sessionId !== beforeReplaySnap &&
        replayedV2.configuration.players.length === 2 &&
        replayedV2.configuration.players[0].color === 'yellow' &&
        replayedV2.configuration.players[0].name === 'You' &&
        replayedV2.configuration.players[1].color === 'red' &&
        replayedV2.configuration.players[1].type === 'computer' &&
        replayedV2.configuration.advantagePreset === 'custom' &&
        replayedV2.configuration.customProbabilities.blueGreenSixPercent === 46 &&
        replayedV2.configuration.customProbabilities.redYellowSixPercent === 12,
      replayedConfiguration: replayedV2.configuration
    },
    workflow3_storageDisabledMemoryFallback: {
      passed:
        warningText.includes(
          'Device storage is unavailable. You can continue playing, but your game may be lost when you close this app.'
        ) &&
        memResumeText.includes('Session memory only') &&
        memContinuedInGame,
      warningText,
      memResumeText
    },
    workflow4_legacyV1MigrationAndReload: {
      passed:
        migratedStored.version === 2 &&
        migratedStored.sessionId.startsWith('v1-') &&
        migratedStored.engine.phase === 'SELECTING_TOKEN' &&
        migratedStored.engine.dice === 3 &&
        afterReloadStored.version === 2 &&
        afterReloadStored.engine.players[0].tokens[0] === 14,
      migratedSessionId: migratedStored.sessionId,
      migratedVersion: migratedStored.version
    },
    screenshotsCaptured: fs.readdirSync(screenshotDir)
  };

  fs.writeFileSync(
    path.resolve('audit/phase-02/evidence/tests/browser-e2e-verification.json'),
    JSON.stringify(report, null, 2)
  );
  console.log('PHASE 02 BROWSER E2E VERIFICATION COMPLETE:');
  console.log(JSON.stringify(report, null, 2));

  if (
    pageErrors.length > 0 ||
    !report.workflow1_saveExitAndContinue.passed ||
    !report.workflow2_customReplayAfterReload.passed ||
    !report.workflow3_storageDisabledMemoryFallback.passed ||
    !report.workflow4_legacyV1MigrationAndReload.passed
  ) {
    process.exit(1);
  }
} finally {
  await browser.close();
}
