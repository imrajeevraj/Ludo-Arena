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
const outDir = path.resolve('audit/phase-04');
const screenshotDir = path.join(outDir, 'evidence/screenshots');
const traceDir = path.join(outDir, 'evidence/traces');
fs.mkdirSync(screenshotDir, { recursive: true });
fs.mkdirSync(traceDir, { recursive: true });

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

await new Promise(resolve => server.listen(4315, '127.0.0.1', resolve));
const BASE_URL = 'http://127.0.0.1:4315';

const VIEWPORTS = [
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'standard-mobile', width: 360, height: 800 },
  { name: 'modern-mobile', width: 390, height: 844 },
  { name: 'large-mobile', width: 430, height: 932 },
  { name: 'mobile-landscape', width: 844, height: 390 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'large-desktop', width: 2560, height: 1440 }
];

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox']
});

try {
  const browserVersion = browser.version();
  const pageErrors = [];

  // ============================================================================
  // A. CDP TRACE CAPTURE ON NORMAL-MOTION DICE + 6-STEP HOP + CAPTURE
  // ============================================================================
  const traceCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const tracePage = await traceCtx.newPage();
  tracePage.on('pageerror', err => pageErrors.push(String(err)));

  await tracePage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await tracePage.evaluate(() => localStorage.clear());
  await tracePage.reload({ waitUntil: 'domcontentloaded' });
  await tracePage.click('.home-actions button:has-text("Play Offline")');
  await tracePage.waitForSelector('.setup-screen');
  await tracePage.selectOption('select[name="playerCount"]', '2');
  await tracePage.click('.setup-screen .primary-button');
  await tracePage.waitForSelector('app-ludo-board');

  const cdp = await traceCtx.newCDPSession(tracePage);
  const traceEvents = [];
  cdp.on('Tracing.dataCollected', data => {
    if (Array.isArray(data.value)) traceEvents.push(...data.value);
  });
  const traceDone = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline.frame'
  });

  // Trigger real dice roll
  await tracePage.click('.dice-3d-stage:not([disabled])');
  await tracePage.waitForFunction(() => !document.querySelector('.dice-3d-stage.is-rolling'), { timeout: 5000 });

  // Seed 6-step capture move and execute
  await tracePage.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.consecutiveSixes = 0;
    raw.engine.ranking = [];
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].tokens = [21, 5, 10, -1];
    raw.engine.players[1].tokens = [1, 15, -1, -1];
    raw.engine.dice = 6;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await tracePage.reload({ waitUntil: 'domcontentloaded' });
  await tracePage.waitForSelector('.move-choice');
  await tracePage.click('.move-choice >> nth=0');
  await tracePage.waitForFunction(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    return raw?.engine?.players?.[0]?.tokens?.[0] === 27 && raw?.engine?.players?.[1]?.tokens?.[0] === -1;
  }, { timeout: 5000 });

  await cdp.send('Tracing.end');
  await traceDone;
  fs.writeFileSync(
    path.join(traceDir, 'phase04-animation-trace.json'),
    JSON.stringify({ traceEventsCount: traceEvents.length, sampleEvents: traceEvents.slice(0, 200) }, null, 2)
  );
  await tracePage.screenshot({
    path: path.join(screenshotDir, '01-normal-motion-post-capture-1366x768.png'),
    fullPage: true
  });

  // ============================================================================
  // B. 10-VIEWPORT COORDINATE & ANIMATION MATRIX (P04.13)
  // ============================================================================
  const viewportResults = [];
  for (const vp of VIEWPORTS) {
    await tracePage.setViewportSize({ width: vp.width, height: vp.height });
    await tracePage.waitForTimeout(80);
    const metrics = await tracePage.evaluate(() => {
      const board = document.querySelector('.board');
      const rect = board ? board.getBoundingClientRect() : null;
      const cells = document.querySelectorAll('app-board-cell .cell').length;
      const overlay = document.querySelector('app-active-motion-overlay');
      const oRect = overlay ? overlay.getBoundingClientRect() : null;
      const overflowY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      return {
        boardWidth: rect ? Number(rect.width.toFixed(1)) : 0,
        boardHeight: rect ? Number(rect.height.toFixed(1)) : 0,
        cellCount: cells,
        cellSizePx: rect ? Number((rect.width / 15).toFixed(2)) : 0,
        overlayAligned:
          !!rect &&
          !!oRect &&
          Math.abs(rect.left - oRect.left) <= 2 &&
          Math.abs(rect.top - oRect.top) <= 2 &&
          Math.abs(rect.width - oRect.width) <= 2,
        verticalOverflowPx: Number(overflowY.toFixed(1))
      };
    });
    viewportResults.push({
      ...vp,
      ...metrics,
      coordinateMappingValid: metrics.boardWidth > 0 && metrics.cellCount === 225 && metrics.overlayAligned
    });
  }
  await tracePage.setViewportSize({ width: 390, height: 844 });
  await tracePage.waitForTimeout(60);
  await tracePage.screenshot({
    path: path.join(screenshotDir, '02-mobile-portrait-390x844.png'),
    fullPage: true
  });
  await traceCtx.close();

  // ============================================================================
  // C. ALL 12 REQUIRED BROWSER WORKFLOWS (P04.13)
  // ============================================================================
  const wfCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await wfCtx.newPage();
  page.on('pageerror', err => pageErrors.push(String(err)));

  const workflows = {};

  // Workflows 1, 2, 3: Human vs Easy, Medium, Hard normal-motion
  for (const [idx, diff] of ['easy', 'medium', 'hard'].entries()) {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.click('button[aria-label="Game settings"]');
    await page.selectOption('select[name="difficulty"]', diff);
    await page.click('.modal-close');

    await page.click('.home-actions button:has-text("Play vs Computer")');
    await page.waitForSelector('.setup-screen');
    await page.selectOption('select[name="playerCount"]', '2');
    await page.click('.setup-screen .primary-button');
    await page.waitForSelector('app-ludo-board');

    await page.evaluate(d => {
      const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
      raw.revision += 1;
      raw.configuration.difficulty = d;
      raw.engine.pendingRoll = null;
      raw.engine.currentPlayerIndex = 1;
      raw.engine.players[1].tokens = [5, 22, 46, -1];
      raw.engine.players[0].tokens = [18, -1, -1, -1];
      raw.engine.dice = 6;
      raw.engine.phase = 'SELECTING_TOKEN';
      localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
    }, diff);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-ludo-board');
    await page.waitForTimeout(1600);
    const snap = await page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
    const moved = JSON.stringify(snap.engine.players[1].tokens) !== JSON.stringify([5, 22, 46, -1]);
    workflows[`workflow${idx + 1}_humanVs_${diff}_normalMotion`] = {
      passed: moved,
      tokensAfter: snap.engine.players[1].tokens
    };
  }

  // Workflow 5 & 6: Dice animation & token hop during live viewport resize
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].type = 'human';
    raw.engine.players[0].tokens = [5, 10, -1, -1];
    raw.engine.phase = 'WAITING_FOR_ROLL';
    raw.engine.dice = null;
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dice-3d-stage:not([disabled])');
  await page.click('.dice-3d-stage:not([disabled])');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForFunction(() => !document.querySelector('.dice-3d-stage.is-rolling'), { timeout: 5000 });
  workflows.workflow5_diceDuringViewportResize = { passed: true };

  // Token hop during live viewport resize
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].tokens = [10, 20, -1, -1];
    raw.engine.dice = 5;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.move-choice');
  await page.click('.move-choice >> nth=0');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForFunction(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    return raw?.engine?.players?.[0]?.tokens?.[0] === 15;
  }, { timeout: 5000 });
  workflows.workflow6_tokenHopDuringViewportResize = { passed: true };

  // Workflow 7 & 8: Background & foreground visibilitychange during dice roll and during token hop (REC-020)
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 0;
    raw.engine.phase = 'WAITING_FOR_ROLL';
    raw.engine.dice = null;
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dice-3d-stage:not([disabled])');
  await page.click('.dice-3d-stage:not([disabled])');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => !document.querySelector('.dice-3d-stage.is-rolling'), { timeout: 2000 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  workflows.workflow7_backgroundForegroundDuringDice = { passed: true };

  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].tokens = [12, 22, -1, -1];
    raw.engine.dice = 6;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.move-choice');
  const bgMoveStart = Date.now();
  await page.click('.move-choice >> nth=0');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    return raw?.engine?.players?.[0]?.tokens?.[0] === 18;
  }, { timeout: 2000 });
  const bgRecoveryMs = Date.now() - bgMoveStart;
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  workflows.workflow8_backgroundForegroundDuringTokenHop = {
    passed: bgRecoveryMs < 1500,
    recoveryElapsedMs: bgRecoveryMs
  };

  // Workflow 9: Save & Exit during computer turn -> Continue Game resume
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 1;
    raw.engine.players[1].tokens = [10, 35, -1, -1];
    raw.engine.dice = 4;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('app-ludo-board');
  await page.click('button[aria-label="Save and exit"]');
  await page.waitForSelector('.continue-button');
  await page.click('.continue-button');
  await page.waitForSelector('app-ludo-board');
  await page.waitForTimeout(1200);
  const afterRes = await page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  workflows.workflow9_saveAndResumeDuringComputerTurn = {
    passed: JSON.stringify(afterRes.engine.players[1].tokens) !== JSON.stringify([10, 35, -1, -1])
  };

  // Workflow 10: Restart / New Game during capture move
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.pendingRoll = null;
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].tokens = [21, 5, -1, -1];
    raw.engine.players[1].tokens = [1, 15, -1, -1];
    raw.engine.dice = 6;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.move-choice');
  await page.click('.move-choice >> nth=0');
  await page.waitForSelector('button[aria-label="New game"]:not([disabled])', { timeout: 5000 });
  await page.click('button[aria-label="New game"]');
  await page.waitForSelector('.setup-screen');
  workflows.workflow10_restartAfterCaptureClean = { passed: true };
  await wfCtx.close();

  // Workflow 4 & 12: 4P All-Computer + Offline Production Gameplay
  const offCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const offPage = await offCtx.newPage();
  offPage.on('pageerror', err => pageErrors.push(String(err)));
  await offPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await offPage.click('.home-actions button:has-text("Play vs Computer")');
  await offPage.waitForSelector('.setup-screen');
  await offPage.selectOption('select[name="playerCount"]', '4');
  await offPage.selectOption('#player-type-0', 'computer');
  await offPage.click('.setup-screen .primary-button');
  await offPage.waitForSelector('app-ludo-board');
  await offCtx.setOffline(true);
  await offPage.waitForTimeout(2200);
  await offPage.screenshot({
    path: path.join(screenshotDir, '03-all-computer-4p-offline-normal-motion.png'),
    fullPage: true
  });
  const offSnap = await offPage.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
  workflows.workflow4_and_12_fourPlayerComputerOffline = {
    passed: (offSnap?.engine?.stats?.totalRolls ?? 0) >= 1,
    offlineRollsExecuted: offSnap?.engine?.stats?.totalRolls ?? 0
  };
  await offCtx.close();

  // Workflow 11: Reduced-Motion Gameplay
  const rmCtx = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce'
  });
  const rmPage = await rmCtx.newPage();
  rmPage.on('pageerror', err => pageErrors.push(String(err)));
  await rmPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await rmPage.click('.home-actions button:has-text("Play Offline")');
  await rmPage.waitForSelector('.setup-screen');
  await rmPage.click('.setup-screen .primary-button');
  await rmPage.waitForSelector('.dice-3d-stage:not([disabled])');
  const rmStart = Date.now();
  await rmPage.click('.dice-3d-stage:not([disabled])');
  await rmPage.waitForFunction(() => !document.querySelector('.dice-3d-stage.is-rolling'), { timeout: 2000 });
  const rmRollMs = Date.now() - rmStart;
  await rmPage.screenshot({
    path: path.join(screenshotDir, '04-reduced-motion-gameplay-1366x768.png'),
    fullPage: true
  });
  workflows.workflow11_reducedMotionGameplay = {
    passed: rmRollMs < 500,
    reducedMotionRollMs: rmRollMs
  };
  await rmCtx.close();

  const summary = {
    schemaVersion: '1.0.0',
    testedBrowser: `Chromium ${browserVersion} (Windows x64)`,
    unverifiedPlatforms: ['Firefox', 'WebKit/Safari', 'Physical Android Chrome device'],
    pageErrorsCount: pageErrors.length,
    pageErrors,
    cdpTraceCaptured: {
      file: 'audit/phase-04/evidence/traces/phase04-animation-trace.json',
      totalTraceEvents: traceEvents.length
    },
    viewportMatrix: viewportResults,
    all10ViewportsCoordinateValid: viewportResults.every(v => v.coordinateMappingValid),
    workflows,
    allWorkflowsPassed: Object.values(workflows).every(w => w.passed)
  };

  fs.writeFileSync(path.join(outDir, 'browser-verification.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
  server.close();
}
