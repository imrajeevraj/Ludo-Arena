import { chromium } from 'playwright-core';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

const mode = process.argv[2] || 'before';
const outPath =
  process.argv[3] ||
  path.resolve(`audit/phase-04/evidence/${mode}/animation-profile-${mode}.json`);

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
fs.mkdirSync(path.dirname(outPath), { recursive: true });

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

await new Promise(resolve => server.listen(4314, '127.0.0.1', resolve));
const BASE_URL = 'http://127.0.0.1:4314';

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
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(String(err)));

  await page.addInitScript(() => {
    window.__animProfile = {
      frameDeltas: [],
      longTasks: [],
      domMutations: 0,
      setTimeoutCallsDuringAnim: 0,
      rafCallsDuringAnim: 0,
      recording: false
    };
    const origSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = (...args) => {
      if (window.__animProfile.recording) window.__animProfile.setTimeoutCallsDuringAnim++;
      return origSetTimeout(...args);
    };
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => {
      if (window.__animProfile.recording) window.__animProfile.rafCallsDuringAnim++;
      return origRaf(cb);
    };
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        const obs = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.duration > 50) {
              window.__animProfile.longTasks.push(Number(entry.duration.toFixed(2)));
            }
          }
        });
        obs.observe({ entryTypes: ['longtask'] });
      } catch {}
    }
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });

  // Start a 2P Human vs Human game so we can trigger deterministic dice roll, 6-step hop, and capture
  await page.click('.home-actions button:has-text("Play Offline")');
  await page.waitForSelector('.setup-screen');
  await page.selectOption('select[name="playerCount"]', { label: '2 Players' });
  await page.click('.setup-screen .primary-button');
  await page.waitForSelector('app-ludo-board');

  // Helper to measure frame loop while an action runs
  async function measureWindow(durationMs, actionFn) {
    await page.evaluate(() => {
      window.__animProfile.frameDeltas = [];
      window.__animProfile.longTasks = [];
      window.__animProfile.setTimeoutCallsDuringAnim = 0;
      window.__animProfile.rafCallsDuringAnim = 0;
      window.__animProfile.recording = true;
      const deltas = window.__animProfile.frameDeltas;
      let last = performance.now();
      window.__stopFrameSampler = false;
      const sample = now => {
        if (window.__stopFrameSampler) return;
        deltas.push(now - last);
        last = now;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const t0 = Date.now();
    const actionDurationMs = await actionFn();
    const remaining = Math.max(0, durationMs - (Date.now() - t0));
    if (remaining > 0) await page.waitForTimeout(remaining);
    const data = await page.evaluate(() => {
      window.__stopFrameSampler = true;
      window.__animProfile.recording = false;
      return {
        frameDeltas: window.__animProfile.frameDeltas.slice(1),
        longTasks: window.__animProfile.longTasks,
        setTimeoutCalls: window.__animProfile.setTimeoutCallsDuringAnim,
        rafCalls: window.__animProfile.rafCallsDuringAnim,
        domNodes: document.querySelectorAll('*').length,
        heapUsedBytes: performance.memory ? performance.memory.usedJSHeapSize : null
      };
    });
    const sorted = [...data.frameDeltas].sort((a, b) => a - b);
    const p50 = percentile(sorted, 50);
    const p95 = percentile(sorted, 95);
    const p99 = percentile(sorted, 99);
    const droppedCount = sorted.filter(d => d > 25).length;
    return {
      actionDurationMs: typeof actionDurationMs === 'number' ? Number(actionDurationMs.toFixed(1)) : null,
      samples: sorted.length,
      medianFps: p50 > 0 ? Number((1000 / p50).toFixed(2)) : 0,
      p50Ms: Number(p50.toFixed(2)),
      p95Ms: Number(p95.toFixed(2)),
      p99Ms: Number(p99.toFixed(2)),
      maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
      droppedFrameRatioPct: sorted.length ? Number(((droppedCount / sorted.length) * 100).toFixed(2)) : 0,
      longTaskCount: data.longTasks.length,
      longTasksMs: data.longTasks,
      setTimeoutCalls: data.setTimeoutCalls,
      rafCalls: data.rafCalls,
      domNodes: data.domNodes,
      heapUsedBytes: data.heapUsedBytes
    };
  }

  // 1. Dice roll measurement
  const diceProfile = await measureWindow(1100, async () => {
    const startWall = performance.now();
    await page.click('.dice-3d-stage:not([disabled])');
    await page.waitForFunction(() => !document.querySelector('.dice-3d-stage.is-rolling'), { timeout: 5000 });
    return performance.now() - startWall;
  });

  // 2. Seed a 6-step token move that captures Yellow (Red pos 21 -> 27, Yellow pos 1 = COMMON_PATH[27] non-safe)
  await page.evaluate(() => {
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
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('app-ludo-board');
  await page.waitForSelector('.move-choice');

  const hopAndCaptureProfile = await measureWindow(1900, async () => {
    const startWall = performance.now();
    await page.click('.move-choice >> nth=0'); // Token 1 (pos 21 -> 27, 6 hops + capture!)
    await page.waitForFunction(() => {
      const raw = JSON.parse(localStorage.getItem('ludo-arena-save'));
      return raw?.engine?.players?.[0]?.tokens?.[0] === 27 && raw?.engine?.players?.[1]?.tokens?.[0] === -1;
    }, { timeout: 5000 });
    return performance.now() - startWall;
  });

  // 3. Idle frame check (verify 0 rAF / setTimeout spin when idle)
  const idleProfile = await measureWindow(600, async () => {});

  const cdpMetricsRaw = await cdp.send('Performance.getMetrics');
  const cdpMetrics = Object.fromEntries(cdpMetricsRaw.metrics.map(m => [m.name, m.value]));

  const report = {
    schemaVersion: '1.0.0',
    mode,
    browserVersion: browser.version(),
    viewport: { width: 1366, height: 768 },
    pageErrorsCount: pageErrors.length,
    pageErrors,
    diceRollProfile: diceProfile,
    sixStepHopAndCaptureProfile: hopAndCaptureProfile,
    idleProfile: {
      setTimeoutCallsWhenIdle: idleProfile.setTimeoutCalls,
      rafCallsWhenIdleExcludingSampler: Math.max(0, idleProfile.rafCalls - idleProfile.samples - 2),
      domNodes: idleProfile.domNodes,
      heapUsedBytes: idleProfile.heapUsedBytes
    },
    cdpMetrics: {
      LayoutCount: cdpMetrics.LayoutCount,
      RecalcStyleCount: cdpMetrics.RecalcStyleCount,
      LayoutDuration: Number((cdpMetrics.LayoutDuration || 0).toFixed(4)),
      RecalcStyleDuration: Number((cdpMetrics.RecalcStyleDuration || 0).toFixed(4)),
      ScriptDuration: Number((cdpMetrics.ScriptDuration || 0).toFixed(4)),
      TaskDuration: Number((cdpMetrics.TaskDuration || 0).toFixed(4)),
      Nodes: cdpMetrics.Nodes,
      JSHeapUsedSize: cdpMetrics.JSHeapUsedSize
    }
  };

  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server.close();
}
