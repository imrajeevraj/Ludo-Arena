import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { chromium } from 'playwright-core';

/**
 * Phase 08 Production CSP, Trusted Types, Zero-Telemetry & PWA Isolation Verifier
 * (`P08.02`, `P08.03`, `P08.04`, `P08.05`, `P08.12`).
 */

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, process.env.LUDO_WEB_DIST || 'dist/ludo-arena/browser');
const EDITION = process.env.LUDO_EDITION || 'personal';
const OUT_FILE = path.join(
  ROOT,
  process.env.LUDO_CSP_OUT || `audit/phase-08/evidence/csp/csp-runtime-${EDITION}.json`
);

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

function parseHeadersFile(headersPath) {
  const raw = fs.readFileSync(headersPath, 'utf8');
  const rules = [];
  let current = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      current = { pattern: line.trim(), headers: {} };
      rules.push(current);
    } else if (current) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        current.headers[k] = v;
      }
    }
  }
  return rules;
}

function matchPattern(pattern, urlPath) {
  if (pattern === '/*') return true;
  if (!pattern.includes('*')) return pattern === urlPath;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(urlPath);
}

function resolveHeadersForPath(rules, urlPath, reportOnlyMode = false) {
  const merged = {};
  for (const r of rules) {
    if (matchPattern(r.pattern, urlPath)) {
      Object.assign(merged, r.headers);
    }
  }
  if (reportOnlyMode && merged['Content-Security-Policy']) {
    merged['Content-Security-Policy-Report-Only'] = merged['Content-Security-Policy'];
    delete merged['Content-Security-Policy'];
  }
  return merged;
}

function startProdHeadersServer(rules, reportOnlyMode = false) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let urlPath;
      try {
        urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
      } catch {
        res.writeHead(400).end();
        return;
      }
      if (urlPath === '/__csp-probe.js') {
        const secHeaders = resolveHeadersForPath(rules, urlPath, reportOnlyMode);
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', ...secHeaders });
        res.end(`
          window.__pageWorldProbe = (() => {
            let evalBlocked = false;
            let newFunctionBlocked = false;
            try { eval('window.__evalRan = true'); } catch (e) { evalBlocked = !window.__evalRan; }
            try { (new Function('window.__fnRan = true'))(); } catch (e) { newFunctionBlocked = !window.__fnRan; }
            return { evalBlocked, newFunctionBlocked };
          })();
        `);
        return;
      }
      let servedUrlPath = urlPath === '/' ? '/index.html' : urlPath;
      let filePath = path.resolve(DIST_DIR, '.' + servedUrlPath);
      if (!filePath.startsWith(DIST_DIR + path.sep)) {
        res.writeHead(404).end();
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        servedUrlPath = '/index.html';
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const secHeaders = resolveHeadersForPath(rules, servedUrlPath, reportOnlyMode);
      let body = fs.readFileSync(filePath);
      // In report-only discovery pass, strip the <meta> tag temporarily so report-only header is tested cleanly
      if (reportOnlyMode && servedUrlPath === '/index.html') {
        body = Buffer.from(
          body
            .toString('utf8')
            .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, ''),
          'utf8'
        );
      }
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        ...secHeaders
      });
      res.end(body);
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

const headerRules = parseHeadersFile(path.join(ROOT, 'public/_headers'));
const ngswJson = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'ngsw.json'), 'utf8'));
const indexHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');

const browser = await chromium.launch({
  headless: true,
  executablePath: findChromeExecutable()
});

async function attachViolationRecorder(context) {
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => {
      window.__cspViolations.push({
        effectiveDirective: e.effectiveDirective,
        violatedDirective: e.violatedDirective,
        blockedURI: e.blockedURI,
        disposition: e.disposition,
        sourceFile: e.sourceFile,
        lineNumber: e.lineNumber,
        sample: e.sample
      });
    });
  });
}

let reportOnlyViolations = [];
let enforcedResult = null;

try {
  // Pass 1: Report-Only discovery check
  {
    const { server, port } = await startProdHeadersServer(headerRules, true);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
      await attachViolationRecorder(ctx);
      const page = await ctx.newPage();
      await page.goto(`http://127.0.0.1:${port}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.home-screen h1');
      await page.click('.home-actions button');
      await page.waitForSelector('.setup-screen');
      await page.click('.start-game-btn');
      await page.waitForSelector('.game-screen');
      reportOnlyViolations = await page.evaluate(() => window.__cspViolations || []);
      await ctx.close();
    } finally {
      server.close();
    }
  }

  // Pass 2: Full Enforced CSP + Trusted Types + Offline PWA + All 5 Player Modes + Attack Probes
  {
    const { server, port } = await startProdHeadersServer(headerRules, false);
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
      await attachViolationRecorder(ctx);
      const page = await ctx.newPage();

      const consoleErrors = [];
      const pageErrors = [];
      const networkRequests = [];
      let rootResponseHeaders = {};

      page.on('pageerror', err => pageErrors.push(String(err)));
      page.on('console', msg => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('request', req => {
        networkRequests.push({ url: req.url(), method: req.method(), resourceType: req.resourceType() });
      });

      const navRes = await page.goto(baseUrl, { waitUntil: 'networkidle' });
      rootResponseHeaders = navRes ? navRes.headers() : {};
      await page.waitForSelector('.home-screen h1');

      // Wait for Service Worker registration & activation
      await page.waitForTimeout(800);
      const swStatus = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) return { registered: false, active: false };
        await navigator.serviceWorker.ready;
        return {
          registered: true,
          active: Boolean(reg.active),
          scope: reg.scope
        };
      });

      // Verify Rules & Settings modals + Light/Dark theme switch
      await page.click('button[aria-label="How to play"]');
      await page.waitForSelector('[role="dialog"]');
      await page.keyboard.press('Escape');
      await page.click('button[aria-label="Switch to dark theme"], button[aria-label="Switch to light theme"]');
      await page.click('button[aria-label="Switch to dark theme"], button[aria-label="Switch to light theme"]');

      // Verify Career lazy chunk + XSS input sanitization on Profile creation
      await page.click('.home-links >> text=Career');
      await page.waitForSelector('.career-screen');
      const xssPayload = '<strong>Profile & name</strong>';
      await page.fill('.career-screen form input[maxlength="40"]', xssPayload);
      await page.click('.career-screen form button[type="submit"]');
      await page.waitForSelector('#profile-title');
      const careerProfileRenderedText = await page.textContent('#profile-title');
      // Verify destructive confirmation dialog
      await page.click('button:has-text("Clear Career data")');
      await page.waitForSelector('#privacy-title');
      await page.click('button:has-text("Cancel")');
      await page.click('.career-header button');
      await page.waitForSelector('.home-screen');

      // Verify all 5 player-count modes (2, 3, 4, 6, 8) + animations + reverse capture + celebrations + offline
      const modeVerification = {};
      for (const count of [2, 3, 4, 6, 8]) {
        await page.click('.home-actions button:first-child');
        await page.waitForSelector('.setup-screen');
        await page.selectOption('select[name="playerCount"]', String(count));
        // Inject XSS string in Player 1 name on 2P to verify safe binding across board & panels
        if (count === 2) {
          await page.fill('#player-name-0', '<b>Hero</b>');
        }
        // Set fast animation speed via settings on first match so all 5 modes run swiftly while exercising real rAF
        await page.click('.start-game-btn');
        await Promise.race([
          page.waitForSelector('.game-screen', { timeout: 5000 }),
          page.waitForSelector('.confirm-modal .primary-button', { timeout: 5000 })
        ]);
        if (await page.locator('.confirm-modal .primary-button').isVisible()) {
          await page.click('.confirm-modal .primary-button');
        }
        await page.waitForSelector('.game-screen', { timeout: 10000 });
        if (count <= 4) {
          await page.waitForSelector('app-ludo-board');
        } else {
          await page.waitForSelector('app-radial-board');
        }

        if (count === 2) {
          await page.click('button[aria-label="Game settings"]');
          await page.waitForSelector('.settings-modal');
          if (await page.locator('select[name="animationSpeed"]').count()) {
            await page.selectOption('select[name="animationSpeed"]', 'fast');
          }
          await page.keyboard.press('Escape');
        }

        // Roll dice & exercise 3D dice transform + token movement if legal
        const diceBtn = page.locator('.dice-3d-stage:not([disabled])').first();
        if (await diceBtn.count()) {
          await diceBtn.click();
          await page.waitForTimeout(1050);
          if ((await page.locator('.move-choice').count()) > 0) {
            await page.click('.move-choice:first-child');
            await page.waitForTimeout(700);
          }
        }

        modeVerification[`${count}P`] = {
          boardRendered:
            count <= 4
              ? await page.locator('app-ludo-board').isVisible()
              : await page.locator('app-radial-board').isVisible()
        };

        await page.waitForFunction(() => {
          const btn = document.querySelector('button[aria-label="Save and exit"]');
          return Boolean(btn && !btn.hasAttribute('disabled'));
        });
        await page.click('button[aria-label="Save and exit"]');
        if (await page.locator('button:has-text("Save & Exit")').count()) {
          await page.click('button:has-text("Save & Exit")');
        }
        await page.waitForSelector('.home-screen');
      }

      // Exercise Reverse Capture + Home Celebration + Winner Podium + Replay on 4P
      await page.evaluate(() => {
        const cfg = {
          boardId: 'classic-square',
          boardVersion: 1,
          ruleset: 'traditional-v2',
          players: [
            { id: 1, name: 'Alpha', color: 'red', type: 'human' },
            { id: 2, name: 'Bravo', color: 'green', type: 'human' },
            { id: 3, name: 'Charlie', color: 'yellow', type: 'human' },
            { id: 4, name: 'Delta', color: 'blue', type: 'human' }
          ],
          gameMode: 'classic',
          advantagePreset: 'strong',
          difficulty: 'medium',
          maxConsecutiveSixes: 3,
          extraTurnOnCapture: true
        };
        // Step A: Red token at 1, Blue token at 41 (same shared square as Red pos 2!) with dice = 1 -> automatic capture + reverse return!
        const captureState = {
          version: 2,
          sessionId: 'sess-csp-capture-001',
          revision: 60,
          metadata: { createdAt: Date.now() - 8000, updatedAt: Date.now() },
          configuration: cfg,
          engine: {
            players: [
              { id: 1, name: 'Alpha', color: 'red', type: 'human', tokens: [1, -1, -1, -1], finished: 0, captured: 0 },
              { id: 2, name: 'Bravo', color: 'green', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
              { id: 3, name: 'Charlie', color: 'yellow', type: 'human', tokens: [-1, -1, -1, -1], finished: 0, captured: 0 },
              { id: 4, name: 'Delta', color: 'blue', type: 'human', tokens: [15, -1, -1, -1], finished: 0, captured: 0 }
            ],
            currentPlayerIndex: 0,
            phase: 'SELECTING_TOKEN',
            dice: 1,
            consecutiveSixes: 0,
            ranking: [],
            history: []
          },
          presentation: { diceDisplayByPlayer: [[1, 1]] }
        };
        localStorage.setItem('ludo-arena-save', JSON.stringify(captureState));
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('.game-screen');
      await page.waitForFunction(() => {
        const raw = localStorage.getItem('ludo-arena-save');
        return raw && JSON.parse(raw).engine.players[0].captured === 1;
      }, null, { timeout: 8000 });

      // Step B: Final token Home Celebration + Rank Celebration + Winner Podium + Replay
      await page.evaluate(() => {
        const raw = localStorage.getItem('ludo-arena-save');
        const snap = JSON.parse(raw);
        snap.sessionId = 'sess-csp-fixture-002';
        snap.revision = 90;
        snap.engine.players = [
          { id: 1, name: 'Alpha', color: 'red', type: 'human', tokens: [56, 56, 56, 55], finished: 3, captured: 2 },
          { id: 2, name: 'Bravo', color: 'green', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 1 },
          { id: 3, name: 'Charlie', color: 'yellow', type: 'human', tokens: [56, 56, 56, 56], finished: 4, captured: 0 },
          { id: 4, name: 'Delta', color: 'blue', type: 'human', tokens: [12, -1, -1, -1], finished: 0, captured: 0 }
        ];
        snap.engine.currentPlayerIndex = 0;
        snap.engine.phase = 'SELECTING_TOKEN';
        snap.engine.dice = 1;
        snap.engine.ranking = [2, 3];
        localStorage.setItem('ludo-arena-save', JSON.stringify(snap));
      });
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('.winner-card', { timeout: 8000 });
      const winnerPodiumVisible = await page.locator('.winner-card').isVisible();
      await page.click('.winner-card .primary-button');
      await page.waitForSelector('.game-screen');

      // Test Offline Reload + Offline Lazy Modules (PWA Service Worker verification)
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.game-screen');
      await page.click('button[aria-label="Save and exit"]');
      await page.waitForSelector('.home-screen');
      await page.click('.home-links >> text=Career');
      await page.waitForSelector('.career-screen');
      const offlineCareerLoaded = await page.locator('.career-screen').isVisible();
      await page.click('.career-header button');
      await page.waitForSelector('.home-screen');
      await ctx.setOffline(false);

      const legitimateViolations = await page.evaluate(() => window.__cspViolations || []);
      const xssExecutedValue = await page.evaluate(() => window.__xssExecuted ?? null);

      // Separate isolated context for Active Security Attack Probes (so intentional blocked attacks are counted cleanly)
      const attackCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await attachViolationRecorder(attackCtx);
      const attackPage = await attackCtx.newPage();
      await attackPage.goto(baseUrl, { waitUntil: 'networkidle' });
      await attackPage.waitForSelector('.home-screen h1');

      const attackProbes = await attackPage.evaluate(async () => {
        // Execute eval() and new Function() inside a real same-origin module script (not CDP Runtime.evaluate,
        // which Chromium DevTools exempts so the browser console works on CSP-protected sites).
        await import('/__csp-probe.js');
        const results = {
          evalBlocked: Boolean(window.__pageWorldProbe?.evalBlocked),
          newFunctionBlocked: Boolean(window.__pageWorldProbe?.newFunctionBlocked)
        };

        // 3. TrustedHTML enforcement on innerHTML
        try {
          const d = document.createElement('div');
          d.innerHTML = '<strong>Policy test</strong>';
          results.innerHtmlTrustedTypesBlocked = false;
        } catch (e) {
          results.innerHtmlTrustedTypesBlocked = e instanceof TypeError;
        }

        // 4. Unauthorized Trusted Types policy creation blocked by `trusted-types` allowlist
        try {
          window.trustedTypes.createPolicy('rogue-policy', { createHTML: s => s });
          results.unauthorizedPolicyBlocked = false;
        } catch {
          results.unauthorizedPolicyBlocked = true;
        }

        // 5. Unauthorized Service Worker script URL rejected
        try {
          await navigator.serviceWorker.register('https://example.invalid/sw.js');
          results.rogueServiceWorkerBlocked = false;
        } catch {
          results.rogueServiceWorkerBlocked = true;
        }

        // 6. Inline style attribute blocked by `style-src-attr 'none'`
        const beforeV = (window.__cspViolations || []).length;
        const span = document.createElement('span');
        document.body.appendChild(span);
        span.setAttribute('style', 'color: rgb(255, 0, 128)');
        await new Promise(r => setTimeout(r, 60));
        span.remove();
        const afterStyleViolations = (window.__cspViolations || []).slice(beforeV);
        results.inlineStyleAttrBlocked = afterStyleViolations.some(
          v => v.effectiveDirective === 'style-src-attr'
        );

        // 7. A request with no application data is rejected by connect-src.
        const beforeFetchV = (window.__cspViolations || []).length;
        try {
          await fetch('https://example.invalid/csp-test', { mode: 'no-cors' });
          results.externalConnectBlocked = false;
        } catch {
          await new Promise(r => setTimeout(r, 60));
          const fetchViolations = (window.__cspViolations || []).slice(beforeFetchV);
          results.externalConnectBlocked = fetchViolations.some(
            v => v.effectiveDirective === 'connect-src'
          );
        }

        return results;
      });

      const externalRequests = networkRequests.filter(r => {
        try {
          const u = new URL(r.url);
          return u.origin !== baseUrl && u.protocol !== 'data:';
        } catch {
          return true;
        }
      });

      enforcedResult = {
        edition: EDITION,
        verifiedAt: new Date().toISOString(),
        indexHtmlChecks: {
          hasMetaCsp: indexHtml.includes('http-equiv="Content-Security-Policy"'),
          hasInlineStyleElement: /<style[\s>]/i.test(indexHtml),
          hasInlineEventHandlers: /\son[a-z]+\s*=/i.test(indexHtml),
          hasInlineScript: /<script(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml)
        },
        serviceWorkerChecks: {
          ...swStatus,
          ngswAppData: ngswJson.appData || null,
          editionMatchesAppData: ngswJson.appData?.edition === EDITION,
          offlineCareerLoaded
        },
        httpSecurityHeaders: rootResponseHeaders,
        reportOnlyViolationsCount: reportOnlyViolations.length,
        reportOnlyViolations,
        legitimateCspViolationsCount: legitimateViolations.length,
        legitimateCspViolations: legitimateViolations,
        xssExecutedValue,
        careerProfileEscapedSafely: careerProfileRenderedText === xssPayload,
        modesVerified: modeVerification,
        winnerPodiumAndReplayVerified: winnerPodiumVisible,
        attackProbes,
        allAttackProbesBlocked: Object.values(attackProbes).every(Boolean),
        networkTelemetryVerification: {
          totalRequestsObserved: networkRequests.length,
          externalOriginRequestsCount: externalRequests.length,
          externalOriginRequests: externalRequests
        },
        consoleErrorsCount: consoleErrors.length,
        consoleErrors,
        pageErrorsCount: pageErrors.length,
        pageErrors
      };

      await attackCtx.close();
      await ctx.close();
    } finally {
      server.close();
    }
  }
} finally {
  await browser.close();
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(enforcedResult, null, 2));
console.log(JSON.stringify(enforcedResult, null, 2));

if (
  enforcedResult.legitimateCspViolationsCount !== 0 ||
  enforcedResult.reportOnlyViolationsCount !== 0 ||
  enforcedResult.xssExecutedValue !== null ||
  !enforcedResult.allAttackProbesBlocked ||
  enforcedResult.networkTelemetryVerification.externalOriginRequestsCount !== 0 ||
  enforcedResult.consoleErrorsCount !== 0 ||
  enforcedResult.pageErrorsCount !== 0 ||
  enforcedResult.indexHtmlChecks.hasInlineEventHandlers ||
  enforcedResult.indexHtmlChecks.hasInlineScript
) {
  process.exitCode = 1;
}
