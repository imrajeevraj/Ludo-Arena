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
  console.error('No Chrome or Edge executable found.');
  process.exit(2);
}

const distDir = path.resolve('dist/ludo-arena/browser');
const beforeDir = path.resolve('audit/phase-05/evidence/before');
fs.mkdirSync(beforeDir, { recursive: true });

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

await new Promise(resolve => server.listen(4320, '127.0.0.1', resolve));
const BASE_URL = 'http://127.0.0.1:4320';

const MANDATORY_14_VIEWPORTS = [
  { category: 'Extra-small mobile', name: 'xs-mobile-320x568', width: 320, height: 568 },
  { category: 'Standard mobile', name: 'std-mobile-360x800', width: 360, height: 800 },
  { category: 'Modern mobile', name: 'modern-mobile-390x844', width: 390, height: 844 },
  { category: 'Large mobile', name: 'large-mobile-430x932', width: 430, height: 932 },
  { category: 'Small landscape', name: 'small-landscape-568x320', width: 568, height: 320 },
  { category: 'Mobile landscape', name: 'mobile-landscape-667x375', width: 667, height: 375 },
  { category: 'Modern landscape', name: 'modern-landscape-844x390', width: 844, height: 390 },
  { category: 'Large mobile landscape', name: 'large-landscape-932x430', width: 932, height: 430 },
  { category: 'Tablet portrait', name: 'tablet-portrait-768x1024', width: 768, height: 1024 },
  { category: 'Tablet landscape', name: 'tablet-landscape-1024x768', width: 1024, height: 768 },
  { category: 'Desktop minimum', name: 'desktop-min-1280x720', width: 1280, height: 720 },
  { category: 'Laptop', name: 'laptop-1366x768', width: 1366, height: 768 },
  { category: 'Full HD', name: 'fullhd-1920x1080', width: 1920, height: 1080 },
  { category: 'QHD desktop', name: 'qhd-2560x1440', width: 2560, height: 1440 }
];

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox']
});

try {
  // Part A: Capture all 16 required BEFORE screenshots from untouched Phase 04 build
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // 1. Home Light
  await page.screenshot({ path: path.join(beforeDir, '01-home-light-1366x768.png') });

  // 2. Rules Modal
  await page.click('.home-links button >> nth=0');
  await page.waitForSelector('.settings-modal');
  await page.screenshot({ path: path.join(beforeDir, '02-rules-modal-light-1366x768.png') });
  await page.click('.modal-close');

  // 3. Settings Modal + Dark Theme
  await page.click('.home-links button >> nth=1');
  await page.waitForSelector('.settings-modal');
  await page.screenshot({ path: path.join(beforeDir, '03-settings-modal-light-1366x768.png') });
  await page.click('.setting-choice >> nth=0'); // Switch to Dark theme
  await page.click('.modal-close');
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(beforeDir, '04-home-dark-1366x768.png') });

  // Switch back to Light for Setup comparison, then capture Dark Setup too
  await page.click('.home-links button >> nth=1');
  await page.click('.setting-choice >> nth=0');
  await page.click('.modal-close');
  await page.waitForTimeout(150);

  // 5. Mode selection & Player setup
  await page.click('.home-actions button >> nth=0');
  await page.waitForSelector('.setup-screen');
  await page.screenshot({ path: path.join(beforeDir, '05-setup-classic-players-light-1366x768.png') });

  // 6. Custom probability configuration
  await page.click('.mode-grid button >> nth=1');
  await page.selectOption('select[name="advantagePreset"]', 'custom');
  await page.screenshot({ path: path.join(beforeDir, '06-setup-custom-probability-1366x768.png') });

  // 7. Start active 4P match with tokens in play
  await page.click('.mode-grid button >> nth=0');
  await page.click('.setup-screen .primary-button');
  await page.waitForSelector('app-ludo-board');
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.engine.players[0].tokens = [0, 14, 53, -1];
    raw.engine.players[0].captured = 1;
    raw.engine.players[1].tokens = [8, 22, -1, 57];
    raw.engine.players[1].finished = 1;
    raw.engine.players[2].tokens = [-1, 3, -1, -1];
    raw.engine.players[3].tokens = [19, -1, -1, -1];
    raw.engine.dice = 6;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('app-ludo-board');
  await page.screenshot({ path: path.join(beforeDir, '07-active-gameplay-1366x768.png') });

  // 8. Save and exit -> Continue Game on Home
  await page.click('.game-topbar > .game-icon-btn');
  await page.waitForSelector('.continue-button');
  await page.screenshot({ path: path.join(beforeDir, '08-save-exit-continue-home-1366x768.png') });

  // Resume back into Game for viewport matrix measurement
  await page.click('.continue-button');
  await page.waitForSelector('app-ludo-board');

  const viewportBaseline = [];
  for (const vp of MANDATORY_14_VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(120);
    const m = await page.evaluate(() => {
      const doc = document.documentElement;
      const board = document.querySelector('.board')?.getBoundingClientRect();
      const pods = [...document.querySelectorAll('app-player-panel')].map(el => el.getBoundingClientRect());
      const diceBoxes = [...document.querySelectorAll('.dice-box')].map(el => el.getBoundingClientRect());
      const footer = document.querySelector('.game-footer')?.getBoundingClientRect();
      let diceOverlap = false;
      for (let i = 0; i < diceBoxes.length; i++) {
        for (let j = i + 1; j < diceBoxes.length; j++) {
          const a = diceBoxes[i];
          const b = diceBoxes[j];
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ix > 1 && iy > 1) diceOverlap = true;
        }
      }
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        horizontalOverflowPx: Math.max(0, doc.scrollWidth - window.innerWidth),
        scrollHeight: doc.scrollHeight,
        clientHeight: doc.clientHeight,
        verticalOverflowPx: Math.max(0, doc.scrollHeight - window.innerHeight),
        boardWidth: board ? Number(board.width.toFixed(2)) : 0,
        boardHeight: board ? Number(board.height.toFixed(2)) : 0,
        cellSizePx: board ? Number((board.width / 15).toFixed(2)) : 0,
        dicePodsOverlapping: diceOverlap,
        footerClipped: footer ? footer.bottom > window.innerHeight + 0.5 : false,
        podCount: pods.length
      };
    });
    viewportBaseline.push({ ...vp, ...m });

    if (vp.name === 'modern-mobile-390x844') {
      await page.screenshot({ path: path.join(beforeDir, '09-mobile-portrait-390x844.png') });
    } else if (vp.name === 'modern-landscape-844x390') {
      await page.screenshot({ path: path.join(beforeDir, '10-mobile-landscape-844x390-overflow.png') });
    } else if (vp.name === 'small-landscape-568x320') {
      await page.screenshot({ path: path.join(beforeDir, '11-small-landscape-568x320-overflow.png') });
    } else if (vp.name === 'tablet-portrait-768x1024') {
      await page.screenshot({ path: path.join(beforeDir, '12-tablet-portrait-768x1024.png') });
    } else if (vp.name === 'tablet-landscape-1024x768') {
      await page.screenshot({ path: path.join(beforeDir, '13-tablet-landscape-1024x768-overflow.png') });
    } else if (vp.name === 'fullhd-1920x1080') {
      await page.screenshot({ path: path.join(beforeDir, '14-desktop-fullhd-1920x1080.png') });
    }
  }

  // 15. Winner screen screenshot at 1366x768 (trigger genuine final move 56 + 1 -> 57 -> GAME_OVER)
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
    raw.revision += 1;
    raw.lifecycle = 'ACTIVE';
    raw.engine.currentPlayerIndex = 0;
    raw.engine.players[0].tokens = [57, 57, 57, 56];
    raw.engine.players[0].finished = 3;
    raw.engine.players[0].captured = 2;
    raw.engine.players[1].tokens = [57, 57, 57, 57];
    raw.engine.players[1].finished = 4;
    raw.engine.players[2].tokens = [57, 57, 57, 57];
    raw.engine.players[2].finished = 4;
    raw.engine.players[3].tokens = [19, -1, -1, -1];
    raw.engine.players[3].finished = 0;
    raw.engine.ranking = [2, 3];
    raw.engine.dice = 1;
    raw.engine.phase = 'SELECTING_TOKEN';
    localStorage.setItem('ludo-arena-save', JSON.stringify(raw));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.cell.can-select');
  await page.click('.cell.can-select');
  await page.waitForSelector('.winner-card');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(beforeDir, '15-winner-screen-1366x768.png') });

  // Part B: Diagnose Phase 04 p99 (cold reload +AudioContext init vs warm steady-state hop+capture)
  const p99Ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const p99Page = await p99Ctx.newPage();
  await p99Page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await p99Page.evaluate(() => localStorage.clear());
  await p99Page.reload({ waitUntil: 'networkidle' });
  await p99Page.click('.home-actions button >> nth=0');
  await p99Page.selectOption('select[name="playerCount"]', { label: '2 Players' });
  await p99Page.click('.setup-screen .primary-button');
  await p99Page.waitForSelector('app-ludo-board');

  async function sampleHopCapture({ coldReload, muteAudio }) {
    await p99Page.evaluate(({ mute }) => {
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
      if (mute) {
        localStorage.setItem('ludo-arena-prefs', JSON.stringify({
          version: 1,
          theme: 'light',
          muted: true,
          defaultDifficulty: 'medium',
          defaultMaxConsecutiveSixes: 3
        }));
      } else {
        localStorage.setItem('ludo-arena-prefs', JSON.stringify({
          version: 1,
          theme: 'light',
          muted: false,
          defaultDifficulty: 'medium',
          defaultMaxConsecutiveSixes: 3
        }));
      }
    }, { mute: muteAudio });

    await p99Page.reload({ waitUntil: coldReload ? 'domcontentloaded' : 'networkidle' });
    await p99Page.waitForSelector('.move-choice');

    if (!coldReload) {
      // Warm up AudioContext & lazy chunks via a quick sound/idle settle, as occurs after Turn 1 in real gameplay
      await p99Page.click('.topbar-actions .game-icon-btn >> nth=0'); // open rules
      await p99Page.click('.modal-close');
      // Trigger one roll/audio warmup if unmuted by pre-resuming AudioContext on first user gesture
      await p99Page.evaluate(() => {
        if (typeof AudioContext !== 'undefined') {
          const ctx = new AudioContext();
          void ctx.close();
        }
      });
      await p99Page.waitForTimeout(250);
    }

    await p99Page.evaluate(() => {
      window.__deltas = [];
      window.__stop = false;
      let last = performance.now();
      const tick = now => {
        if (window.__stop) return;
        window.__deltas.push(now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    await p99Page.click('.move-choice >> nth=0');
    await p99Page.waitForTimeout(1850);
    const deltas = await p99Page.evaluate(() => {
      window.__stop = true;
      return window.__deltas.slice(1);
    });
    const sorted = [...deltas].sort((a, b) => a - b);
    const dropped = sorted.filter(d => d > 25).length;
    return {
      samples: sorted.length,
      p50Ms: Number(percentile(sorted, 50).toFixed(2)),
      p95Ms: Number(percentile(sorted, 95).toFixed(2)),
      p99Ms: Number(percentile(sorted, 99).toFixed(2)),
      maxMs: Number((sorted[sorted.length - 1] || 0).toFixed(2)),
      droppedRatioPct: Number(((dropped / Math.max(1, sorted.length)) * 100).toFixed(2))
    };
  }

  const coldWithAudio = await sampleHopCapture({ coldReload: true, muteAudio: false });
  const coldMuted = await sampleHopCapture({ coldReload: true, muteAudio: true });
  const warmWithAudio = await sampleHopCapture({ coldReload: false, muteAudio: false });

  const baselineReport = {
    schemaVersion: '1.0.0',
    browserVersion: browser.version(),
    capturedScreenshotsCount: 15,
    viewportMatrix14Before: viewportBaseline,
    p99Investigation: {
      coldReloadWithColdAudioContext: coldWithAudio,
      coldReloadWithAudioMuted: coldMuted,
      warmSteadyStateWithAudio: warmWithAudio
    }
  };

  fs.writeFileSync(
    path.join(beforeDir, 'before-baseline-14vp-and-p99.json'),
    JSON.stringify(baselineReport, null, 2)
  );
  console.log(JSON.stringify(baselineReport.p99Investigation, null, 2));
  console.log(
    'OVERFLOW_VIEWPORTS_BEFORE=' +
      JSON.stringify(
        viewportBaseline
          .filter(v => v.verticalOverflowPx > 0 || v.horizontalOverflowPx > 0 || v.dicePodsOverlapping)
          .map(v => ({
            name: v.name,
            vertOverflow: v.verticalOverflowPx,
            horizOverflow: v.horizontalOverflowPx,
            cellPx: v.cellSizePx,
            diceOverlap: v.dicePodsOverlapping
          }))
      )
  );
  await p99Ctx.close();
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
