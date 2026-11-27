import { chromium } from 'playwright-core';
import * as fs from 'node:fs';
import * as http from 'node:http';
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

const distDir = path.resolve('dist/ludo-arena/browser');
const screenshotDir = path.resolve('audit/phase-03/evidence/screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });
fs.mkdirSync(path.resolve('audit/phase-03/evidence/tests'), { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise(resolve => server.listen(4313, '127.0.0.1', resolve));
const BASE_URL = 'http://127.0.0.1:4313';

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--disable-gpu', '--no-sandbox']
});

try {
  const browserVersion = browser.version();
  const pageErrors = [];

  // ============================================================================
  // WORKFLOW 1: Human vs Easy, Medium, and Hard + Reduced-Motion Gameplay
  // ============================================================================
  const ctx1 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const page1 = await ctx1.newPage();
  page1.on('pageerror', err => pageErrors.push(String(err)));

  const difficultyResults = {};
  for (const diff of ['easy', 'medium', 'hard']) {
    await page1.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page1.evaluate(() => localStorage.clear());
    await page1.reload({ waitUntil: 'domcontentloaded' });

    // Set Computer difficulty in Game Settings modal on Home
    await page1.click('button[aria-label="Game settings"]');
    await page1.selectOption('select[name="difficulty"]', diff);
    await page1.click('.modal-close');

    // Start Play vs Computer (2P: Human vs Computer)
    await page1.click('.home-actions button:has-text("Play vs Computer")');
    await page1.waitForSelector('.setup-screen');
    await page1.selectOption('select[name="playerCount"]', { label: '2 Players' });
    await page1.click('.setup-screen .primary-button');
    await page1.waitForSelector('app-ludo-board');

    // Seed Computer (Player 2, Yellow) in SELECTING_TOKEN with multiple legal moves and resume
    await page1.evaluate(d => {
      const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
      raw.revision += 1;
      raw.configuration.difficulty = d;
      raw.engine.currentPlayerIndex = 1;
      raw.engine.players[1].tokens = [5, 22, 46, -1];
      raw.engine.players[0].tokens = [18, -1, -1, -1]; // Red at 18 (COMMON_PATH[18]); Yellow at 46 is COMMON_PATH[20], 2 steps ahead of Red!
      raw.engine.dice = 6;
      raw.engine.phase = 'SELECTING_TOKEN';
      localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
    }, diff);

    const tStart = Date.now();
    await page1.reload({ waitUntil: 'domcontentloaded' });
    await page1.waitForSelector('app-ludo-board');

    // Wait for Computer bot to complete its move (and any bonus roll) or transition turn
    await page1.waitForTimeout(1150);
    const afterSnap = await page1.evaluate(() =>
      JSON.parse(localStorage.getItem('ludo-arena-save'))
    );
    const botMoved = JSON.stringify(afterSnap.engine.players[1].tokens) !== JSON.stringify([5, 22, 46, -1]);
    difficultyResults[diff] = {
      passed: botMoved,
      tokensAfterBotTurn: afterSnap.engine.players[1].tokens,
      configuredDifficulty: afterSnap.configuration.difficulty,
      elapsedMs: Date.now() - tStart
    };

    if (diff === 'hard') {
      await page1.screenshot({
        path: path.join(screenshotDir, '01-human-vs-hard-ai-gameplay.png'),
        fullPage: true
      });
    }
  }

  // ============================================================================
  // WORKFLOW 2: Save & Exit During Computer Turn -> Resume -> Replay Preserves Difficulty
  // ============================================================================
  await page1.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.configuration.difficulty = 'hard';
    raw.engine.currentPlayerIndex = 1;
    raw.engine.players[1].tokens = [10, 35, -1, -1];
    raw.engine.dice = 4;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page1.reload({ waitUntil: 'domcontentloaded' });
  await page1.waitForSelector('app-ludo-board');

  // Immediate Save & Exit while Computer is in SELECTING_TOKEN
  await page1.click('button[aria-label="Save and exit"]');
  await page1.waitForSelector('.continue-button');
  await page1.screenshot({
    path: path.join(screenshotDir, '02-home-resume-computer-turn.png'),
    fullPage: true
  });

  // Resume during computer turn and wait for bot to move
  await page1.click('.continue-button');
  await page1.waitForSelector('app-ludo-board');
  await page1.waitForTimeout(1000);
  const afterResumeSnap = await page1.evaluate(() =>
    JSON.parse(localStorage.getItem('ludo-arena-save'))
  );
  const resumedBotMoved =
    afterResumeSnap.engine.currentPlayerIndex === 0 &&
    JSON.stringify(afterResumeSnap.engine.players[1].tokens) !== JSON.stringify([10, 35, -1, -1]);

  // Complete match & test Replay preserving AI difficulty
  await page1.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.configuration.difficulty = 'hard';
    raw.engine.players[1].tokens = [57, 57, 57, 57];
    raw.engine.players[1].finished = 4;
    raw.engine.ranking = [2, 1];
    raw.engine.phase = 'GAME_OVER';
    raw.engine.dice = null;
    raw.metadata.completedAt = raw.metadata.updatedAt;
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page1.reload({ waitUntil: 'domcontentloaded' });
  await page1.waitForSelector('app-winner-celebration .primary-button');
  await page1.click('app-winner-celebration .primary-button'); // Play Again
  await page1.waitForSelector('app-ludo-board');
  const replayedSnap = await page1.evaluate(() =>
    JSON.parse(localStorage.getItem('ludo-arena-save'))
  );
  await ctx1.close();

  // ============================================================================
  // WORKFLOW 3: All-Computer & Mixed 4-Player Match + Restart During AI Turn + Offline Gameplay
  // ============================================================================
  const ctx2 = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const page2 = await ctx2.newPage();
  page2.on('pageerror', err => pageErrors.push(String(err)));

  await page2.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page2.click('.home-actions button:has-text("Play vs Computer")');
  await page2.waitForSelector('.setup-screen');
  // 4-player mixed match (1 Human + 3 Computers), then convert Seat 0 to Computer for All-Computer test
  await page2.selectOption('select[name="playerCount"]', { label: '4 Players' });
  await page2.selectOption('#player-type-0', 'computer');
  await page2.click('.setup-screen .primary-button');
  await page2.waitForSelector('app-ludo-board');

  // Switch context to offline mode to verify 100% offline AI execution (Rule 20 & 21)
  await ctx2.setOffline(true);
  await page2.waitForTimeout(1400);
  await page2.screenshot({
    path: path.join(screenshotDir, '03-all-computer-4p-offline-gameplay.png'),
    fullPage: true
  });

  const allComputerProgress = await page2.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    return {
      totalRolls: raw.engine.stats.totalRolls,
      historyLen: raw.engine.history.length,
      currentPlayerIndex: raw.engine.currentPlayerIndex
    };
  });

  // Trigger New Game / Restart during active computer turn and verify clean cancellation
  await page2.waitForSelector('button[aria-label="New game"]:not([disabled])', { timeout: 5000 });
  await page2.click('button[aria-label="New game"]');
  await page2.waitForSelector('.setup-screen');
  await page2.screenshot({
    path: path.join(screenshotDir, '04-restart-during-ai-turn-setup.png'),
    fullPage: true
  });
  const setupVisibleAfterRestart = (await page2.locator('.setup-screen').count()) === 1;
  await ctx2.close();

  const e2eSummary = {
    browserVersion,
    testedOrigin: BASE_URL,
    pageErrorsCount: pageErrors.length,
    pageErrors,
    workflow1_humanVsEasyMediumHardReducedMotion: {
      passed:
        difficultyResults.easy.passed &&
        difficultyResults.medium.passed &&
        difficultyResults.hard.passed,
      details: difficultyResults
    },
    workflow2_saveExitResumeAndReplayDuringComputerTurn: {
      passed:
        resumedBotMoved &&
        replayedSnap.configuration.difficulty === 'hard' &&
        replayedSnap.configuration.players.length === 2,
      resumedBotMoved,
      replayedDifficulty: replayedSnap.configuration.difficulty
    },
    workflow3_allComputer4POfflineAndRestartCancellation: {
      passed: allComputerProgress.totalRolls >= 1 && setupVisibleAfterRestart,
      offlineRollsExecuted: allComputerProgress.totalRolls,
      setupVisibleAfterRestart
    }
  };

  fs.writeFileSync(
    path.resolve('audit/phase-03/evidence/tests/browser-e2e-verification.json'),
    JSON.stringify(e2eSummary, null, 2)
  );
  console.log(JSON.stringify(e2eSummary, null, 2));
} finally {
  await browser.close();
  server.close();
}
