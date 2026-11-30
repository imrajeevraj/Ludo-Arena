import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, process.env.LUDO_WEB_DIST || 'dist/ludo-arena/browser');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function startStaticServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function findChromeExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

const { server, port } = await startStaticServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({
  headless: true,
  executablePath: findChromeExecutable()
});

try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', err => consoleErrors.push(String(err)));
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('.home-screen h1');

  const statusText = (await page.textContent('.home-status-strip')) || '';
  await page.waitForTimeout(800);
  const swActive = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return Boolean(reg && (reg.active || reg.installing || reg.waiting));
  });

  await page.click('.home-actions button');
  await page.waitForSelector('.setup-screen');
  await page.click('.preset-btn');
  await page.selectOption('select[name="setupDifficulty"]', 'hard');
  await page.click('.start-game-btn');
  await page.waitForSelector('.game-screen');
  await page.click('.dice-3d-stage:not([disabled])');
  await page.waitForTimeout(1800);
  if ((await page.locator('.move-choice').count()) > 0) {
    await page.click('.move-choice:first-child');
    await page.waitForTimeout(900);
  }

  await page.click('button[aria-label="Save and exit"]');
  await page.waitForSelector('.resume-card');
  const hasBrowserLocalSave = await page.evaluate(() => Boolean(localStorage.getItem('ludo-arena-save')));
  await page.click('.continue-button');
  await page.waitForSelector('.game-screen');

  await page.click('button[aria-label="Game settings"]');
  await page.waitForSelector('.settings-modal');
  const initialDark = await page.evaluate(() =>
    Boolean(document.querySelector('main.app-shell')?.classList.contains('dark-theme'))
  );
  await page.locator('.settings-modal .setting-choice').nth(0).click();
  await page.waitForFunction(previous => document.querySelector('main.app-shell').classList.contains('dark-theme') !== previous, initialDark);
  const afterDark = await page.evaluate(() =>
    Boolean(document.querySelector('main.app-shell')?.classList.contains('dark-theme'))
  );
  const darkThemeApplied = afterDark === !initialDark;
  await page.keyboard.press('Escape');

  const viewportResults = [];
  for (const [w, h] of [[390, 844], [844, 390], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const ov = await page.evaluate(() => ({
      overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      overflowY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    }));
    viewportResults.push({ viewport: `${w}x${h}`, ...ov });
  }

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.game-screen');
  const offlineReloadOk = await page.locator('.game-screen').isVisible();
  await context.setOffline(false);

  await page.evaluate(() => {
    const raw = localStorage.getItem('ludo-arena-save');
    const snap = JSON.parse(raw);
    snap.revision += 5;
    snap.engine.players[0].tokens = Array(4).fill(snap.configuration.ruleset === 'traditional-v2' ? 56 : 57);
    snap.engine.players[0].finished = 4;
    snap.engine.ranking = snap.engine.players.map(p => p.id);
    snap.engine.phase = 'GAME_OVER';
    snap.engine.dice = null;
    delete snap.engine.pendingRoll;
    localStorage.setItem('ludo-arena-save', JSON.stringify(snap));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.winner-card');
  await page.click('.winner-card .primary-button');
  await page.waitForSelector('.game-screen');
  const replayOk = await page.locator('.game-screen').isVisible();

  const report = {
    verifiedAt: new Date().toISOString(),
    platformDetectedAsWeb: !statusText.includes('Android Offline Edition'),
    serviceWorkerRegisteredOnWeb: swActive,
    browserLocalStorageSaveVerified: hasBrowserLocalSave,
    darkThemeSwitchVerified: darkThemeApplied,
    offlinePwaReloadVerified: offlineReloadOk,
    winnerAndReplayVerified: replayOk,
    responsiveViewports: viewportResults,
    allViewportsZeroOverflow: viewportResults.every(v => v.overflowX === 0 && v.overflowY === 0),
    consoleErrorsCount: consoleErrors.length,
    consoleErrors
  };

  const outPath = path.join(ROOT, process.env.LUDO_PWA_OUTPUT || 'audit/phase-06/evidence/tests/web-pwa-compatibility-after.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log('WEB_PWA_OK=' + JSON.stringify(report));
  if (Object.values(report).includes(false) || consoleErrors.length) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
