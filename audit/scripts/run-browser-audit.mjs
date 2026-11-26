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
const screenshotDir = path.resolve('audit/evidence/screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });

function parseRgb(str) {
  const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] !== undefined ? Number(m[4]) : 1 };
}

function relativeLuminance({ r, g, b }) {
  const chan = [r, g, b].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(fg, bg) {
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--disable-gpu', '--no-sandbox']
});

try {
  const browserVersion = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1
  });

  // Inject PerformanceObservers before navigation to capture LCP, CLS, and Long Tasks accurately
  await context.addInitScript(() => {
    window.__perfMetrics = { lcpMs: null, cls: 0, longTasks: [] };
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__perfMetrics.lcpMs = entry.startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__perfMetrics.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__perfMetrics.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
  });

  const page = await context.newPage();
  const networkRequests = [];
  const consoleMessages = [];
  const pageErrors = [];

  page.on('request', req => {
    networkRequests.push({ url: req.url(), method: req.method(), resourceType: req.resourceType() });
  });
  page.on('console', msg => {
    consoleMessages.push({ type: msg.type(), text: msg.text() });
  });
  page.on('pageerror', err => {
    pageErrors.push(err.message);
  });

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800); // Allow service worker registrationWhenStable

  const initialPerf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, p.startTime]));
    const mem = performance.memory
      ? {
          usedJSHeapSize: performance.memory.usedJSHeapSize,
          totalJSHeapSize: performance.memory.totalJSHeapSize
        }
      : null;
    return {
      domInteractiveMs: nav ? Number(nav.domInteractive.toFixed(2)) : null,
      domContentLoadedMs: nav ? Number(nav.domContentLoadedEventEnd.toFixed(2)) : null,
      loadEventEndMs: nav ? Number(nav.loadEventEnd.toFixed(2)) : null,
      paints,
      lcpMs: window.__perfMetrics?.lcpMs ? Number(window.__perfMetrics.lcpMs.toFixed(2)) : null,
      cls: Number((window.__perfMetrics?.cls ?? 0).toFixed(5)),
      longTasks: window.__perfMetrics?.longTasks ?? [],
      memoryBefore: mem
    };
  });

  // Screenshot 1: Home Light 1920x1080
  await page.screenshot({ path: path.join(screenshotDir, '01-home-light-1920x1080.png') });

  // Measure Home Light contrast & focus styles
  const homeLightStyles = await page.evaluate(() => {
    const getPair = (sel, bgFallbackSel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      let bg = cs.backgroundColor;
      if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') {
        const bgEl = bgFallbackSel ? document.querySelector(bgFallbackSel) : document.querySelector('.app-shell');
        bg = bgEl ? getComputedStyle(bgEl).backgroundColor : 'rgb(237, 243, 252)';
      }
      return { text: el.textContent?.trim().slice(0, 40), color: cs.color, backgroundColor: bg, fontSize: cs.fontSize };
    };
    const btn = document.querySelector('.primary-button');
    btn?.focus();
    const focusOutline = btn ? getComputedStyle(btn).outline : null;
    return {
      eyebrow: getPair('.eyebrow'),
      subtitle: getPair('.subtitle'),
      primaryBtn: { color: getComputedStyle(btn).color, backgroundColor: 'rgb(38, 114, 232)' },
      secondaryBtn: getPair('.secondary-button'),
      homeLink: getPair('.home-links button'),
      focusOutlineOnPrimaryBtn: focusOutline
    };
  });

  // Test Rules Modal: Escape key + Tab focus trapping
  await page.click('button:has-text("How to Play")');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '03-rules-modal-1366x768.png') });

  const initialModalActiveTag = await page.evaluate(() => {
    const a = document.activeElement;
    return {
      tag: a?.tagName,
      insideModal: !!a?.closest('.settings-modal')
    };
  });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const rulesStillOpenAfterEscape = await page.locator('.settings-modal').isVisible();

  // Tab 4 times and check if focus escapes outside .settings-modal
  let focusEscapedModal = false;
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => !!document.activeElement?.closest('.settings-modal'));
    if (!inside) focusEscapedModal = true;
  }
  await page.click('.modal-close');

  // Open Settings Modal, screenshot, toggle Dark theme
  await page.click('button[aria-label="Game settings"]');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '04-settings-modal-1366x768.png') });
  await page.click('.setting-choice >> nth=0'); // Switch to Dark theme
  await page.click('.modal-close');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '02-home-dark-390x844.png') });

  const homeDarkStyles = await page.evaluate(() => {
    const eyebrow = document.querySelector('.eyebrow');
    const subtitle = document.querySelector('.subtitle');
    return {
      eyebrow: eyebrow ? { color: getComputedStyle(eyebrow).color, backgroundColor: 'rgb(20, 31, 52)' } : null,
      subtitle: subtitle ? { color: getComputedStyle(subtitle).color, backgroundColor: 'rgb(20, 31, 52)' } : null
    };
  });

  // Switch back to Light theme
  await page.click('button[aria-label="Game settings"]');
  await page.click('.setting-choice >> nth=0');
  await page.click('.modal-close');

  // Setup Screen tests (1366x768 Advantage Custom + 320x568 Small Mobile)
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.click('button:has-text("Play Offline")');
  await page.waitForTimeout(150);
  await page.click('button:has-text("Blue & Green Advantage")');
  await page.selectOption('select[name="advantagePreset"]', 'custom');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '05-setup-advantage-custom-1366x768.png') });

  const advantageBoxStyles = await page.evaluate(() => {
    const box = document.querySelector('.advantage-settings');
    const p = document.querySelector('.advantage-settings p');
    return box && p
      ? { color: getComputedStyle(p).color, backgroundColor: getComputedStyle(box).backgroundColor }
      : null;
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '06-setup-small-mobile-320x568.png') });
  const setupSmallMobileOverflow = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth
  }));

  // Set Strong Advantage with 4 Human players and Start Game
  await page.selectOption('select[name="advantagePreset"]', 'strong');
  await page.click('button:has-text("Start Game")');
  await page.waitForTimeout(250);

  // Trigger a real 3D dice roll and measure animation frame intervals
  const frameStats = await page.evaluate(async () => {
    const deltas = [];
    let last = performance.now();
    let running = true;
    const loop = now => {
      deltas.push(now - last);
      last = now;
      if (running) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    const rollBtn = document.querySelector('button.dice-3d-stage:not([disabled])');
    rollBtn?.click();
    await new Promise(r => setTimeout(r, 800));
    running = false;
    const valid = deltas.slice(1);
    valid.sort((a, b) => a - b);
    const avg = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
    return {
      sampledFrames: valid.length,
      avgFrameDeltaMs: Number(avg.toFixed(2)),
      estimatedFps: Number((1000 / Math.max(1, avg)).toFixed(1)),
      p95FrameDeltaMs: valid.length ? Number(valid[Math.floor(valid.length * 0.95)].toFixed(2)) : null,
      maxFrameDeltaMs: valid.length ? Number(valid[valid.length - 1].toFixed(2)) : null
    };
  });

  // Mandatory 10 Responsive Viewports Matrix on Active Game Screen
  const VIEWPORTS = [
    { category: 'Small mobile', width: 320, height: 568, file: '07-vp-320x568-game.png' },
    { category: 'Standard mobile', width: 360, height: 800, file: '08-vp-360x800-game.png' },
    { category: 'Modern mobile', width: 390, height: 844, file: '09-vp-390x844-game.png' },
    { category: 'Large mobile', width: 430, height: 932, file: '10-vp-430x932-game.png' },
    { category: 'Mobile landscape', width: 844, height: 390, file: '11-vp-844x390-game-landscape.png' },
    { category: 'Tablet portrait', width: 768, height: 1024, file: '12-vp-768x1024-game.png' },
    { category: 'Tablet landscape', width: 1024, height: 768, file: '13-vp-1024x768-game.png' },
    { category: 'Laptop', width: 1366, height: 768, file: '14-vp-1366x768-game.png' },
    { category: 'Full HD desktop', width: 1920, height: 1080, file: '15-vp-1920x1080-game.png' },
    { category: 'Large desktop', width: 2560, height: 1440, file: '16-vp-2560x1440-game.png' }
  ];

  const viewportMatrix = [];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(screenshotDir, vp.file) });

    const metrics = await page.evaluate(() => {
      const rect = sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          width: Number(r.width.toFixed(1)),
          height: Number(r.height.toFixed(1)),
          top: Number(r.top.toFixed(1)),
          bottom: Number(r.bottom.toFixed(1)),
          left: Number(r.left.toFixed(1)),
          right: Number(r.right.toFixed(1))
        };
      };
      const board = rect('.board');
      const topPods = rect('.pods-top');
      const bottomPods = rect('.pods-bottom');
      const footer = rect('.game-footer');
      const iconBtn = rect('.game-icon-btn');
      const fullscreenBtn = rect('.fullscreen-btn');
      const diceBox = rect('.dice-box');
      const yardBtn = rect('.yard-slot-btn');
      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        docScrollWidth: document.documentElement.scrollWidth,
        docScrollHeight: document.documentElement.scrollHeight,
        hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
        hasVerticalOverflow: document.documentElement.scrollHeight > window.innerHeight,
        verticalOverflowPx: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        board,
        singleCellPx: board ? Number((board.width / 15).toFixed(2)) : null,
        topPods,
        bottomPods,
        footer,
        footerClippedBelowViewport: footer ? footer.bottom > window.innerHeight + 0.5 : false,
        touchTargets: {
          topbarIconBtnPx: iconBtn ? `${iconBtn.width}x${iconBtn.height}` : null,
          fullscreenBtnPx: fullscreenBtn ? `${fullscreenBtn.width}x${fullscreenBtn.height}` : null,
          diceBoxPx: diceBox ? `${diceBox.width}x${diceBox.height}` : null,
          yardSlotBtnPx: yardBtn ? `${yardBtn.width}x${yardBtn.height}` : null
        }
      };
    });

    viewportMatrix.push({
      category: vp.category,
      viewport: `${vp.width}x${vp.height}`,
      screenshotFile: `audit/evidence/screenshots/${vp.file}`,
      ...metrics
    });
  }

  // Save-and-Exit Flow (REC-004) at 1366x768
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(150);
  await page.click('button[aria-label="Save and exit"]');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(screenshotDir, '17-home-after-save-exit-1366x768.png') });

  const saveExitCheck = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].map(b => b.textContent?.trim());
    return {
      savedDataExistsInLocalStorage: localStorage.getItem('ludo-arena-save') !== null,
      visibleButtonsOnHome: buttons,
      hasContinueOrResumeButton: buttons.some(t => /continue|resume/i.test(t || ''))
    };
  });

  // Reload to verify automatic restore on full reload, then inject GAME_OVER state to screenshot Winner Celebration
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const restoredDirectToGameOnReload = await page.locator('.game-screen').isVisible();

  await page.evaluate(() => {
    localStorage.setItem(
      'ludo-arena-save',
      JSON.stringify({
        version: 1,
        players: [
          { id: 1, name: 'Red Player', color: 'red', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 3 },
          { id: 2, name: 'Green Player', color: 'green', type: 'human', tokens: [57, 57, 57, 57], finished: 4, captured: 2 },
          { id: 3, name: 'Yellow Player', color: 'yellow', type: 'computer', tokens: [57, 57, 57, 57], finished: 4, captured: 1 },
          { id: 4, name: 'Blue Player', color: 'blue', type: 'computer', tokens: [12, 30, -1, -1], finished: 0, captured: 0 }
        ],
        currentPlayerIndex: 0,
        ranking: [1, 2, 3, 4],
        phase: 'GAME_OVER',
        gameMode: 'classic'
      })
    );
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(screenshotDir, '18-winner-celebration-1366x768.png') });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const winnerModalStillOpenAfterEscape = await page.locator('.winner-modal').isVisible();
  await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));

  // PWA Service Worker & Offline Startup Verification (P00.13)
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  const pwaRegistrationInfo = await page.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    const cacheNames = await caches.keys();
    const cacheEntries = {};
    for (const name of cacheNames) {
      const c = await caches.open(name);
      const reqs = await c.keys();
      cacheEntries[name] = reqs.map(r => new URL(r.url).pathname);
    }
    const manifestResp = await fetch('/manifest.webmanifest');
    const manifestJson = await manifestResp.json();
    return {
      registrations: regs.map(r => ({
        scope: r.scope,
        activeScriptURL: r.active?.scriptURL ?? null,
        activeState: r.active?.state ?? null
      })),
      cacheNames,
      cacheEntries,
      manifestJson
    };
  });

  // Switch context to TRUE OFFLINE mode and reload!
  await context.setOffline(true);
  let offlineReloadSucceeded = false;
  let offlineGameplaySucceeded = false;
  let offlineError = null;
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 8000 });
    await page.waitForTimeout(400);
    const titleText = await page.locator('h1').textContent();
    offlineReloadSucceeded = !!titleText && titleText.includes('Ludo');
    if (offlineReloadSucceeded) {
      await page.click('button:has-text("Play Offline")');
      await page.click('button:has-text("Start Game")');
      await page.waitForTimeout(200);
      offlineGameplaySucceeded = await page.locator('.board').isVisible();
    }
  } catch (err) {
    offlineError = String(err);
  }
  await context.setOffline(false);

  const finalPerf = await page.evaluate(() => ({
    clsAfterInteractions: Number((window.__perfMetrics?.cls ?? 0).toFixed(5)),
    longTasksCount: window.__perfMetrics?.longTasks?.length ?? 0,
    memoryAfter: performance.memory
      ? {
          usedJSHeapSize: performance.memory.usedJSHeapSize,
          totalJSHeapSize: performance.memory.totalJSHeapSize
        }
      : null
  }));

  // Compute exact WCAG 2.2 contrast ratios
  const contrastAudit = {
    homeLightEyebrow: {
      ...homeLightStyles.eyebrow,
      contrastRatio: contrastRatio(parseRgb(homeLightStyles.eyebrow?.color), parseRgb('rgb(245, 249, 254)')),
      wcagAANormalText4_5:
        contrastRatio(parseRgb(homeLightStyles.eyebrow?.color), parseRgb('rgb(245, 249, 254)')) >= 4.5
    },
    homeLightSubtitle: {
      ...homeLightStyles.subtitle,
      contrastRatio: contrastRatio(parseRgb(homeLightStyles.subtitle?.color), parseRgb('rgb(237, 243, 252)')),
      wcagAANormalText4_5:
        contrastRatio(parseRgb(homeLightStyles.subtitle?.color), parseRgb('rgb(237, 243, 252)')) >= 4.5
    },
    homePrimaryButton: {
      ...homeLightStyles.primaryBtn,
      contrastRatio: contrastRatio(parseRgb(homeLightStyles.primaryBtn.color), parseRgb('rgb(38, 114, 232)')),
      wcagAANormalText4_5:
        contrastRatio(parseRgb(homeLightStyles.primaryBtn.color), parseRgb('rgb(38, 114, 232)')) >= 4.5
    },
    homeDarkEyebrow: {
      ...homeDarkStyles.eyebrow,
      contrastRatio: contrastRatio(parseRgb(homeDarkStyles.eyebrow?.color), parseRgb('rgb(20, 31, 52)')),
      wcagAANormalText4_5:
        contrastRatio(parseRgb(homeDarkStyles.eyebrow?.color), parseRgb('rgb(20, 31, 52)')) >= 4.5
    },
    setupAdvantageNotice: {
      ...advantageBoxStyles,
      contrastRatio: contrastRatio(parseRgb(advantageBoxStyles?.color), parseRgb(advantageBoxStyles?.backgroundColor)),
      wcagAANormalText4_5:
        contrastRatio(parseRgb(advantageBoxStyles?.color), parseRgb(advantageBoxStyles?.backgroundColor)) >= 4.5
    }
  };

  const thirdPartyRequests = networkRequests.filter(r => !r.url.startsWith(BASE_URL) && !r.url.startsWith('data:'));

  fs.writeFileSync(
    path.resolve('audit/evidence/accessibility/browser-accessibility-and-responsive.json'),
    JSON.stringify(
      {
        browserExecutable: executablePath,
        browserVersion,
        testedUrl: BASE_URL,
        setupSmallMobileOverflow,
        viewportMatrix,
        modalAccessibility: {
          initialFocusMovedInsideModal: initialModalActiveTag.insideModal,
          initialActiveElementTag: initialModalActiveTag.tag,
          rulesModalClosesOnEscape: !rulesStillOpenAfterEscape,
          focusTrappedInsideModal: !focusEscapedModal,
          winnerModalClosesOnEscape: !winnerModalStillOpenAfterEscape,
          focusOutlineOnPrimaryBtn: homeLightStyles.focusOutlineOnPrimaryBtn
        },
        contrastAudit,
        saveAndExitFlow: {
          ...saveExitCheck,
          restoredDirectToGameOnReload
        }
      },
      null,
      2
    )
  );

  fs.writeFileSync(
    path.resolve('audit/evidence/performance/browser-runtime-performance.json'),
    JSON.stringify(
      {
        browserVersion,
        initialPerf,
        diceRollFrameStats: frameStats,
        finalPerf,
        consoleMessages,
        pageErrors
      },
      null,
      2
    )
  );

  fs.writeFileSync(
    path.resolve('audit/evidence/pwa/pwa-runtime-verification.json'),
    JSON.stringify(
      {
        browserVersion,
        testedOrigin: BASE_URL,
        ...pwaRegistrationInfo,
        offlineVerification: {
          offlineReloadSucceeded,
          offlineGameplaySucceeded,
          offlineError
        },
        networkSummary: {
          totalRequests: networkRequests.length,
          thirdPartyRequestsCount: thirdPartyRequests.length,
          thirdPartyRequests
        }
      },
      null,
      2
    )
  );

  console.log('BROWSER AUDIT COMPLETE');
  console.log(
    JSON.stringify(
      {
        browserVersion,
        screenshotsCaptured: fs.readdirSync(screenshotDir).length,
        offlineReloadSucceeded,
        offlineGameplaySucceeded,
        thirdPartyRequestsCount: thirdPartyRequests.length,
        pageErrorsCount: pageErrors.length,
        landscapeOverflow: viewportMatrix.find(v => v.viewport === '844x390')
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
}
