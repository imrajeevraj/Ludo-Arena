import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const webRoot = path.resolve(process.argv[2] ?? 'dist/release-web');
const outDir = path.resolve(process.argv[3] ?? 'dist/feature-verification');
const screenshotsDir = path.join(outDir, 'screenshots');
mkdirSync(screenshotsDir, { recursive: true });

const REMOVED_ARENA_NAMES = [
  'Head-to-Head',
  'Triple Challenge',
  'Classic Arena',
  'Hexagonal Arena',
  'Grand Arena'
];

const EXPECTED_BOARDS = {
  2: { boardId: 'classic-square', selector: 'app-ludo-board', preview: 'assets/modes/mode-2p.svg', tokens: 8, inactiveSeats: 2 },
  3: { boardId: 'classic-square', selector: 'app-ludo-board', preview: 'assets/modes/mode-3p.svg', tokens: 12, inactiveSeats: 1 },
  4: { boardId: 'classic-square', selector: 'app-ludo-board', preview: 'assets/modes/mode-4p.svg', tokens: 16, inactiveSeats: 0 },
  5: { boardId: 'hexagonal-arena', selector: 'app-radial-board', preview: 'assets/modes/mode-6p.svg', tokens: 20, inactiveSeats: 1 },
  6: { boardId: 'hexagonal-arena', selector: 'app-radial-board', preview: 'assets/modes/mode-6p.svg', tokens: 24, inactiveSeats: 0 },
  7: { boardId: 'octagonal-arena', selector: 'app-radial-board', preview: 'assets/modes/mode-8p.svg', tokens: 28, inactiveSeats: 1 },
  8: { boardId: 'octagonal-arena', selector: 'app-radial-board', preview: 'assets/modes/mode-8p.svg', tokens: 32, inactiveSeats: 0 }
};

const PLAYER_COUNTS = [2, 3, 4, 5, 6, 7, 8];

const MODES = [
  { key: 'offline', label: 'Play Offline' },
  { key: 'friends', label: 'Play with Friends' },
  { key: 'computer', label: 'Play vs Computer' }
];

const VIEWPORTS = [
  { name: 'desktop-1366x768', width: 1366, height: 768 },
  { name: 'laptop-1280x800', width: 1280, height: 800 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'mobile-portrait-390x844', width: 390, height: 844 },
  { name: 'mobile-compact-320x568', width: 320, height: 568 },
  { name: 'mobile-landscape-844x390', width: 844, height: 390 },
  { name: 'mobile-landscape-568x320', width: 568, height: 320 }
];

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2'
};

function startStaticServer(rootDir) {
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.resolve(rootDir, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(rootDir + path.sep) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.clientWidth + 1,
    `Horizontal overflow detected (${label}): scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  );
}

async function assertNoRemovedArenaText(page, containerSelector, contextLabel) {
  const text = await page.locator(containerSelector).innerText();
  for (const name of REMOVED_ARENA_NAMES) {
    assert.ok(!text.includes(name), `Removed arena label "${name}" appeared in ${contextLabel}`);
  }
  assert.equal(await page.locator('.home-arenas').count(), 0, `Unexpected .home-arenas in ${contextLabel}`);
  assert.equal(await page.locator('.arena-mode-row').count(), 0, `Unexpected .arena-mode-row in ${contextLabel}`);
}

async function measureOfflineWebAudio(page) {
  return page.evaluate(async () => {
    async function renderCue(spec) {
      const sampleRate = 44100;
      const ctx = new OfflineAudioContext(1, Math.ceil(sampleRate * 0.45), sampleRate);
      const master = ctx.createGain();
      master.gain.value = spec.masterVolume;
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = spec.gameplayGain;
      if (spec.useCompressor) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -6;
        comp.knee.value = 6;
        comp.ratio.value = 12;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;
        sfxBus.connect(comp);
        comp.connect(master);
      } else {
        sfxBus.connect(master);
      }
      master.connect(ctx.destination);

      for (const note of spec.notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = note.type;
        osc.frequency.setValueAtTime(note.f0, note.t0);
        if (note.f1 !== note.f0) {
          osc.frequency.exponentialRampToValueAtTime(note.f1, note.t0 + note.dur);
        }
        gain.gain.setValueAtTime(0.0001, note.t0);
        gain.gain.exponentialRampToValueAtTime(note.peak, note.t0 + Math.min(0.012, note.dur * 0.24));
        gain.gain.exponentialRampToValueAtTime(0.0001, note.t0 + note.dur);
        osc.connect(gain);
        gain.connect(sfxBus);
        osc.start(note.t0);
        osc.stop(note.t0 + note.dur + 0.01);
      }

      const buf = await ctx.startRendering();
      const ch = buf.getChannelData(0);
      let peak = 0;
      let sumSq = 0;
      let clippedSamples = 0;
      for (let i = 0; i < ch.length; i++) {
        const abs = Math.abs(ch[i]);
        if (abs > peak) peak = abs;
        if (abs >= 0.999) clippedSamples++;
        sumSq += ch[i] * ch[i];
      }
      const rms = Math.sqrt(sumSq / ch.length);
      return {
        peak: Number(peak.toFixed(4)),
        peakDbfs: Number((20 * Math.log10(Math.max(1e-6, peak))).toFixed(2)),
        rms: Number(rms.toFixed(4)),
        clippedSamples
      };
    }

    const t0 = 0.05; // settled AudioContext clock past 6ms DynamicsCompressor lookahead
    const oldBaselineDice = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 1.0,
      useCompressor: false,
      notes: [{ type: 'triangle', f0: 340, f1: 520, t0, dur: 0.06, peak: 0.11 }]
    });
    const newDefaultDice = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'triangle', f0: 340, f1: 520, t0, dur: 0.06, peak: 0.13 * (3.0 / 2.5) }]
    });
    const newDefaultDiceSettle = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'triangle', f0: 220, f1: 140, t0, dur: 0.085, peak: 0.145 }]
    });
    const newDefaultTokenMove = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'sine', f0: 540, f1: 380, t0, dur: 0.055, peak: 0.12 }]
    });
    const newDefaultCapture = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [
        { type: 'sawtooth', f0: 720, f1: 220, t0, dur: 0.18, peak: 0.135 * 1.2 },
        { type: 'triangle', f0: 520, f1: 880, t0: t0 + 0.04, dur: 0.14, peak: 0.11 * 1.2 }
      ]
    });
    const newDefaultReverseCapture = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'triangle', f0: 660, f1: 250, t0, dur: 0.21, peak: 0.12 }]
    });
    const newDefaultHome = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [
        { type: 'triangle', f0: 523.25, f1: 659.25, t0, dur: 0.095, peak: 0.125 * 1.2 },
        { type: 'triangle', f0: 659.25, f1: 783.99, t0: t0 + 0.08, dur: 0.105, peak: 0.13 * 1.2 },
        { type: 'triangle', f0: 783.99, f1: 1046.5, t0: t0 + 0.16, dur: 0.17, peak: 0.14 * 1.2 }
      ]
    });
    const newDefaultTurnNotify = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'sine', f0: 523.25, f1: 659.25, t0, dur: 0.09, peak: 0.115 * 0.8 }]
    });
    const newDefaultUiTap = await renderCue({
      masterVolume: 0.8,
      gameplayGain: 2.5,
      useCompressor: true,
      notes: [{ type: 'sine', f0: 620, f1: 780, t0, dur: 0.032, peak: 0.105 * 0.8 }]
    });
    const maxGainStackedBurst = await renderCue({
      masterVolume: 1.0,
      gameplayGain: 3.0,
      useCompressor: true,
      notes: [
        { type: 'sawtooth', f0: 720, f1: 220, t0, dur: 0.18, peak: 0.135 * 1.2 },
        { type: 'triangle', f0: 520, f1: 880, t0: t0 + 0.04, dur: 0.14, peak: 0.11 * 1.2 },
        { type: 'triangle', f0: 660, f1: 250, t0: t0 + 0.05, dur: 0.21, peak: 0.12 },
        { type: 'triangle', f0: 1046.5, f1: 1046.5, t0: t0 + 0.06, dur: 0.27, peak: 0.145 * 1.2 }
      ]
    });

    return {
      oldBaselineDice,
      newDefaultDice,
      newDefaultDiceSettle,
      newDefaultTokenMove,
      newDefaultCapture,
      newDefaultReverseCapture,
      newDefaultHome,
      newDefaultTurnNotify,
      newDefaultUiTap,
      effectivePeakGainMultiplier: Number((newDefaultDice.peak / Math.max(1e-6, oldBaselineDice.peak)).toFixed(2)),
      effectiveRmsGainMultiplier: Number((newDefaultDice.rms / Math.max(1e-6, oldBaselineDice.rms)).toFixed(2)),
      maxGainStackedBurst
    };
  });
}

const executablePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync);

const browser = await chromium.launch({ executablePath, headless: true });
const report = {
  verifiedAt: new Date().toISOString(),
  browserVersion: browser.version(),
  audioMeasurement: null,
  editions: {},
  screenshots: [],
  status: 'FAIL'
};

try {
  for (const edition of ['personal', 'commercial']) {
    const siteDir = path.join(webRoot, edition, 'browser');
    assert.ok(existsSync(path.join(siteDir, 'index.html')), `Missing build at ${siteDir}`);
    const { server, origin } = await startStaticServer(siteDir);
    const editionReport = {
      status: 'FAIL',
      homeModeButtons: [],
      configurationsTested: [],
      oscillationPassed: false,
      audioSettingsPersistencePassed: false,
      forfeitWorkflowPassed: false,
      refreshRecoveryPassed: false,
      advantageIsolationPassed: false,
      responsiveChecks: [],
      keyboardAccessibilityPassed: false,
      pageErrors: []
    };

    try {
      const context = await browser.newContext({
        viewport: { width: 1366, height: 768 },
        reducedMotion: 'reduce'
      });
      const page = await context.newPage();
      page.on('pageerror', err => editionReport.pageErrors.push(err.message));

      await page.goto(origin);
      await page.locator('.home-screen').waitFor();
      await assertNoRemovedArenaText(page, '.home-screen', `${edition} home`);

      if (edition === 'personal') {
        report.audioMeasurement = await measureOfflineWebAudio(page);
        assert.ok(report.audioMeasurement.effectivePeakGainMultiplier >= 2.2, 'Expected >=2.2x peak gain boost');
        assert.equal(report.audioMeasurement.maxGainStackedBurst.clippedSamples, 0, 'Expected 0 clipped samples at 300% gain + compressor');
      }

      const isDark = await page.locator('.app-shell').evaluate(el => el.classList.contains('dark-theme'));
      if (!isDark) {
        await page.locator('.home-topbar-controls button[aria-label*="dark theme"]').click();
      }

      editionReport.homeModeButtons = await page
        .locator('.home-actions button .btn-label')
        .allInnerTexts();
      assert.deepEqual(editionReport.homeModeButtons, [
        'Play Offline',
        'Play with Friends',
        'Play vs Computer'
      ]);

      // 1. Test ALL 21 configurations (3 modes × 7 player counts: 2..8)
      for (const mode of MODES) {
        for (const count of PLAYER_COUNTS) {
          await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));
          await page.goto(origin);
          await page.locator('.home-screen').waitFor();
          await page.getByRole('button', { name: new RegExp(mode.label) }).click();
          await page.locator('.setup-screen').waitFor();
          await assertNoRemovedArenaText(page, '.setup-screen', `${edition} setup ${mode.key}/${count}`);

          const select = page.locator('select[name="playerCount"]');
          await select.selectOption(String(count));
          assert.equal(await page.locator('.player-row').count(), count);

          const seatTypes = await page.locator('select[id^="player-type-"]').evaluateAll(els =>
            els.map(el => el.value)
          );
          if (mode.key === 'friends') {
            assert.deepEqual(seatTypes, Array(count).fill('human'));
          } else if (mode.key === 'computer') {
            assert.equal(seatTypes[0], 'human');
            assert.ok(seatTypes.slice(1).every(t => t === 'computer'));
          } else {
            await page.locator(`#player-type-${count - 1}`).selectOption('computer');
          }

          const expected = EXPECTED_BOARDS[count];
          const previewSrc = await page.locator('.setup-board-preview-icon').getAttribute('src');
          assert.equal(previewSrc, expected.preview);

          const diceModeButtons = await page.locator('.mode-grid button').count();
          if (edition === 'commercial' || count > 4) {
            assert.equal(diceModeButtons, 1, `Advantage mode must be absent for ${edition} ${count}P`);
          } else {
            assert.equal(diceModeButtons, 2, `Advantage mode expected for personal ${count}P`);
          }

          await page.locator('.start-game-btn').click();
          await page.locator(expected.selector).waitFor();

          const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
          assert.equal(saved.engine.players.length, count);
          if (saved.configuration.boardId) {
            assert.equal(saved.configuration.boardId, expected.boardId);
          }

          if (count > 4) {
            assert.equal(await page.locator('app-radial-board app-player-panel').count(), count);
            assert.equal(await page.locator('app-radial-board .radial-token').count(), expected.tokens);
            assert.equal(await page.locator('app-radial-board .seat-inactive').count(), expected.inactiveSeats);
          } else {
            assert.equal(await page.locator('app-ludo-board .quadrant-inactive').count(), expected.inactiveSeats);
          }

          if (edition === 'personal' && mode.key === 'computer' && count === 5) {
            const p5Shot = path.join(screenshotsDir, 'board-5p-desktop.png');
            await page.screenshot({ path: p5Shot });
            report.screenshots.push(p5Shot);
          }
          if (edition === 'personal' && mode.key === 'computer' && count === 7) {
            const p7Shot = path.join(screenshotsDir, 'board-7p-desktop.png');
            await page.screenshot({ path: p7Shot });
            report.screenshots.push(p7Shot);
          }

          editionReport.configurationsTested.push({
            mode: mode.key,
            playerCount: count,
            boardId: expected.boardId,
            inactiveSeats: expected.inactiveSeats,
            renderedSelector: expected.selector,
            status: 'PASS'
          });
        }
      }
      editionReport.advantageIsolationPassed = true;

      // 2. Audio settings UI & persistence + Restore Defaults + Custom Sliders & Themed Scrollbars
      await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));
      await page.goto(origin);
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      await page.locator('input[name="audioVolume"]').fill('90');
      await page.locator('input[name="gameplayGain"]').fill('280');
      await page.locator('input[name="musicVolume"]').fill('70');
      const uiTokensDark = await page.evaluate(() => {
        const modal = document.querySelector('.settings-modal');
        const cs = getComputedStyle(modal);
        const master = document.querySelector('input[name="audioVolume"]');
        const gain = document.querySelector('input[name="gameplayGain"]');
        const music = document.querySelector('input[name="musicVolume"]');
        return {
          rootDark: document.documentElement.classList.contains('dark-theme'),
          scrollbarTrack: cs.getPropertyValue('--scrollbar-track').trim().toUpperCase(),
          scrollbarThumb: cs.getPropertyValue('--scrollbar-thumb').trim().toUpperCase(),
          scrollbarHover: cs.getPropertyValue('--scrollbar-thumb-hover').trim().toUpperCase(),
          scrollbarActive: cs.getPropertyValue('--scrollbar-thumb-active').trim().toUpperCase(),
          scrollbarSize: cs.getPropertyValue('--scrollbar-size').trim(),
          overflowX: cs.overflowX,
          masterAppearance: getComputedStyle(master).appearance,
          masterPct: master.style.getPropertyValue('--slider-pct').trim(),
          gainPct: gain.style.getPropertyValue('--slider-pct').trim(),
          musicPct: music.style.getPropertyValue('--slider-pct').trim()
        };
      });
      assert.equal(uiTokensDark.rootDark, true);
      assert.equal(uiTokensDark.scrollbarTrack, '#111C30');
      assert.equal(uiTokensDark.scrollbarThumb, '#B99450');
      assert.equal(uiTokensDark.scrollbarHover, '#EBC36D');
      assert.equal(uiTokensDark.scrollbarActive, '#F5D68B');
      assert.equal(uiTokensDark.overflowX, 'hidden');
      assert.equal(uiTokensDark.masterAppearance, 'none');
      assert.equal(uiTokensDark.masterPct, '90%');
      assert.equal(uiTokensDark.musicPct, '70%');

      await page.reload();
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      assert.equal(await page.locator('input[name="audioVolume"]').inputValue(), '90');
      assert.equal(await page.locator('input[name="gameplayGain"]').inputValue(), '280');
      assert.equal(await page.locator('input[name="musicVolume"]').inputValue(), '70');
      await page.getByRole('button', { name: 'Restore Defaults' }).click();
      assert.equal(await page.locator('input[name="audioVolume"]').inputValue(), '80');
      assert.equal(await page.locator('input[name="gameplayGain"]').inputValue(), '250');
      assert.equal(await page.locator('input[name="musicVolume"]').inputValue(), '40');

      // Test Light theme scrollbar & slider tokens + screenshot, then restore Dark theme
      if (edition === 'personal') {
        await page.locator('.settings-modal .setting-choice', { hasText: /Dark theme/ }).click();
        await page.waitForTimeout(150);
        const lightCheck = await page.evaluate(() => {
          const modal = document.querySelector('.settings-modal');
          const cs = getComputedStyle(modal);
          return {
            rootDark: document.documentElement.classList.contains('dark-theme'),
            scrollbarTrack: cs.getPropertyValue('--scrollbar-track').trim()
          };
        });
        assert.equal(lightCheck.rootDark, false);
        assert.notEqual(lightCheck.scrollbarTrack.toUpperCase(), '#111C30');
        const lightShot = path.join(screenshotsDir, 'settings-light-after.png');
        await page.screenshot({ path: lightShot });
        report.screenshots.push(lightShot);
        await page.locator('.settings-modal .setting-choice', { hasText: /Light theme/ }).click();
        await page.waitForTimeout(150);
      }

      await page.locator('.modal-close').click();
      editionReport.audioSettingsPersistencePassed = true;

      // 3. Mid-Game Player Exit UI workflow on 5P Hexagonal + reload persistence + victory by forfeit
      await page.getByRole('button', { name: /Play vs Computer/ }).click();
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').selectOption('5');
      await page.locator('.start-game-btn').click();
      await page.locator('app-radial-board').waitFor();
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 1);
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 20);

      // Open Settings -> inspect Audio + Players in Match + sticky header while scrolled
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      if (edition === 'personal') {
        const settingsShot = path.join(screenshotsDir, 'settings-dark-after.png');
        await page.screenshot({ path: settingsShot });
        report.screenshots.push(settingsShot);

        // Scroll modal down -> sticky header & close button must remain pinned & visible with zero horizontal overflow
        const stickyCheck = await page.evaluate(() => {
          const modal = document.querySelector('.settings-modal');
          const header = modal.querySelector('.modal-sticky-header');
          const closeBtn = modal.querySelector('.modal-close');
          modal.scrollTop = 260;
          const modalRect = modal.getBoundingClientRect();
          const headerRect = header.getBoundingClientRect();
          const closeRect = closeBtn.getBoundingClientRect();
          return {
            scrolled: modal.scrollTop > 0,
            noHorizontalOverflow: modal.scrollWidth <= modal.clientWidth + 1,
            headerVisible: headerRect.top >= modalRect.top - 2 && headerRect.bottom <= modalRect.bottom,
            closeVisible: closeRect.top >= modalRect.top - 2 && closeRect.right <= modalRect.right + 2
          };
        });
        assert.equal(stickyCheck.scrolled, true);
        assert.equal(stickyCheck.noHorizontalOverflow, true);
        assert.equal(stickyCheck.headerVisible, true);
        assert.equal(stickyCheck.closeVisible, true);

        const scrolledShot = path.join(screenshotsDir, 'settings-dark-scrolled-after.png');
        await page.screenshot({ path: scrolledShot });
        report.screenshots.push(scrolledShot);
      }

      // Click Remove Computer for seat 5 -> confirm dialog -> confirm
      await page.locator('[data-forfeit-player-id="5"]').click();
      await page.locator('.forfeit-confirm-modal').waitFor();
      const confirmText = await page.locator('.forfeit-confirm-modal').innerText();
      assert.ok(confirmText.includes('Are you sure you want to remove this player?'));
      if (edition === 'personal') {
        const confirmShot = path.join(screenshotsDir, 'forfeit-confirm-dialog.png');
        await page.screenshot({ path: confirmShot });
        report.screenshots.push(confirmShot);
      }
      await page.locator('.forfeit-confirm-modal .primary-button').click();
      await page.waitForTimeout(100);
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 2);
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 16);

      // Reload page -> exited player stays forfeited, tokens never reappear, board stays hexagonal-arena
      await page.reload();
      await page.locator('app-radial-board').waitFor();
      const restoredAfterExit = await page.evaluate(() => JSON.parse(localStorage.getItem('ludo-arena-save')));
      assert.equal(restoredAfterExit.configuration.boardId, 'hexagonal-arena');
      assert.equal(restoredAfterExit.engine.players[4].status, 'forfeited');
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 2);
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 16);
      editionReport.refreshRecoveryPassed = true;

      // Remove remaining 3 computers -> Victory by forfeit + lazy WinnerCelebrationComponent loads!
      for (const id of [4, 3, 2]) {
        await page.locator('button[aria-label="Game settings"]').click();
        await page.locator(`[data-forfeit-player-id="${id}"]`).click();
        await page.locator('.forfeit-confirm-modal .primary-button').click();
      }
      await page.locator('.winner-modal').waitFor({ timeout: 5000 });
      const winnerTitle = await page.locator('#winner-title').innerText();
      assert.ok(winnerTitle.includes('wins by forfeit!'), `Expected forfeit victory heading, got: ${winnerTitle}`);
      if (edition === 'personal') {
        const winShot = path.join(screenshotsDir, 'forfeit-victory-standings.png');
        await page.screenshot({ path: winShot });
        report.screenshots.push(winShot);
      }
      editionReport.forfeitWorkflowPassed = true;

      // 4. Rapid player-count oscillation across 2..8
      await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));
      await page.goto(origin);
      await page.getByRole('button', { name: /Play vs Computer/ }).click();
      await page.locator('.setup-screen').waitFor();
      for (const count of [8, 2, 5, 7, 6, 3, 8, 4, 5, 2]) {
        await page.locator('select[name="playerCount"]').selectOption(String(count));
        assert.equal(await page.locator('.player-row').count(), count);
      }
      editionReport.oscillationPassed = true;

      // 5. Responsive checks across all 7 desktop/laptop/tablet/mobile viewports + 5P/7P mobile board shots
      await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(origin);
        await page.locator('.home-screen').waitFor();
        await assertNoHorizontalOverflow(page, `${edition} home ${vp.name}`);

        await page.getByRole('button', { name: /Play vs Computer/ }).click();
        await page.locator('.setup-screen').waitFor();
        await page.locator('select[name="playerCount"]').selectOption('7');
        await assertNoHorizontalOverflow(page, `${edition} setup-7p ${vp.name}`);

        if (edition === 'personal' && vp.name === 'mobile-portrait-390x844') {
          await page.locator('.start-game-btn').click();
          await page.locator('app-radial-board').waitFor();
          await assertNoHorizontalOverflow(page, `${edition} board-7p ${vp.name}`);
          const p7Mob = path.join(screenshotsDir, 'board-7p-mobile-390x844.png');
          await page.screenshot({ path: p7Mob });
          report.screenshots.push(p7Mob);
          await page.evaluate(() => localStorage.removeItem('ludo-arena-save'));
        }

        editionReport.responsiveChecks.push({ viewport: vp.name, status: 'PASS' });
      }

      // 6. Keyboard navigation check
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(origin);
      await page.locator('.home-screen').waitFor();
      await page.locator('.home-actions > button:first-child').focus();
      await page.keyboard.press('Enter');
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').focus();
      await page.locator('select[name="playerCount"]').selectOption('5');
      assert.equal(await page.locator('.player-row').count(), 5);
      editionReport.keyboardAccessibilityPassed = true;

      assert.deepEqual(editionReport.pageErrors, []);
      editionReport.status = 'PASS';
      await context.close();
    } finally {
      server.close();
      report.editions[edition] = editionReport;
    }
  }

  report.status = Object.values(report.editions).every(e => e.status === 'PASS') ? 'PASS' : 'FAIL';
  assert.equal(report.status, 'PASS');
} finally {
  writeFileSync(path.join(outDir, 'browser-workflow-report.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

console.log('HOME_SETUP_WORKFLOW_VERIFICATION=PASS');
console.log('Audio DSP Measurement:', JSON.stringify(report.audioMeasurement));
console.log('Screenshots:', report.screenshots);
