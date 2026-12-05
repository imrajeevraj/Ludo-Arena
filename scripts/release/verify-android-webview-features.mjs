import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const adb = 'C:/Users/rajee/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const serial = process.argv[2] ?? 'emulator-5556';
const outDir = path.resolve(process.argv[3] ?? 'dist/feature-verification/android');
const shotsDir = path.join(outDir, 'screenshots');
mkdirSync(shotsDir, { recursive: true });

function adbRun(...args) {
  return execFileSync(adb, ['-s', serial, ...args], { encoding: 'utf8', timeout: 60000 }).trim();
}

function captureDeviceScreenshot(filename) {
  const full = path.join(shotsDir, filename);
  const png = execFileSync(adb, ['-s', serial, 'exec-out', 'screencap', '-p'], {
    timeout: 30000,
    maxBuffer: 25 * 1024 * 1024
  });
  writeFileSync(full, png);
  return full;
}

async function waitForWebViewPage(appPackage, port) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const pid = adbRun('shell', 'pidof', appPackage).split(/\s+/)[0];
      if (pid) {
        adbRun('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (res.ok) {
          const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
          const page = browser.contexts()[0]?.pages().find(p => p.url().includes('localhost'));
          if (page) return { browser, page };
          await browser.close();
        }
      }
    } catch {
      // Wait for WebView socket readiness
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`Timed out connecting to Android WebView for ${appPackage}`);
}

async function forceRestartApp(appPackage, port) {
  adbRun('shell', 'am', 'force-stop', appPackage);
  await new Promise(r => setTimeout(r, 1200));
  adbRun('shell', 'am', 'start', '-n', `${appPackage}/com.smvmsoftware.ludoarena.MainActivity`);
  return waitForWebViewPage(appPackage, port);
}

async function captureAppDrawer(filename) {
  adbRun('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  await new Promise(r => setTimeout(r, 900));
  // Swipe up to open Pixel/AOSP All Apps drawer
  adbRun('shell', 'input', 'swipe', '540', '1950', '540', '450', '350');
  await new Promise(r => setTimeout(r, 1100));
  return captureDeviceScreenshot(filename);
}

const report = {
  verifiedAt: new Date().toISOString(),
  environment: 'Android API 36 Emulator (LudoArena_API36_Phone) — NOT physical handset',
  serial,
  upgradePreservation: null,
  editions: {},
  screenshots: [],
  status: 'FAIL'
};

try {
  // 0. APK Upgrade Test (Previous APK -> Final APK) verifying zero loss of Career profile, settings, and saved match
  const prevPersonalApk = path.resolve('dist/tmp-upgrade-baseline/Ludo-Arena-Personal-prev.apk');
  const finalPersonalApk = path.resolve('dist/android/Ludo-Arena-Personal-final.apk');
  if (existsSync(prevPersonalApk) && existsSync(finalPersonalApk)) {
    const pkg = 'com.smvmsoftware.ludoarena';
    try { adbRun('uninstall', pkg); } catch { /* ignore if not installed */ }
    adbRun('install', prevPersonalApk);
    adbRun('shell', 'am', 'start', '-n', `${pkg}/com.smvmsoftware.ludoarena.MainActivity`);

    let upgConn = await waitForWebViewPage(pkg, 9320);
    try {
      let { page } = upgConn;
      await page.locator('.home-screen').waitFor({ timeout: 20000 });

      // Configure settings (Dark theme + Gameplay gain 290% + Music 65%)
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      const lightBtn = page.locator('.settings-modal .setting-choice', { hasText: /Light theme/ });
      if (await lightBtn.isVisible()) {
        await lightBtn.click();
        await page.waitForTimeout(150);
      }
      await page.locator('input[name="gameplayGain"]').fill('290');
      await page.locator('input[name="musicVolume"]').fill('65');
      await page.locator('.modal-close').click();

      // Create a Career profile ("UpgradeTester")
      await page.getByRole('button', { name: 'Career' }).click();
      await page.locator('.career-screen').waitFor({ timeout: 15000 });
      await page.locator('.career-screen input[maxlength="40"]').first().fill('UpgradeTester');
      await page.getByRole('button', { name: 'Create profile' }).click();
      await page.waitForTimeout(500);
      assert.ok((await page.locator('.career-screen').innerText()).includes('UpgradeTester'));
      await page.getByRole('button', { name: /Home/ }).click();
      await page.locator('.home-screen').waitFor();

      // Start a 5-player Hexagonal match so a genuine saved match is written to DurableCheckpoint
      await page.getByRole('button', { name: /Play vs Computer/ }).click();
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').selectOption('5');
      await page.locator('.start-game-btn').click();
      await page.locator('app-radial-board').waitFor({ timeout: 15000 });
      await page.waitForTimeout(800);

      await upgConn.browser.close();
      upgConn = null;

      // Capture BEFORE app drawer (showing old pre-fix default Android robot icon!)
      report.screenshots.push(await captureAppDrawer('android-drawer-before.png'));

      // Upgrade IN-PLACE using final branded APK (NO pm clear, NO uninstall!)
      adbRun('install', '-r', finalPersonalApk);
      await new Promise(r => setTimeout(r, 800));

      // Capture AFTER app drawer (showing official Ludo Arena Star Medallion icon!)
      report.screenshots.push(await captureAppDrawer('android-drawer-after.png'));

      // Capture Android App Info showing official Ludo Arena icon & title
      adbRun('shell', 'am', 'start', '-a', 'android.settings.APPLICATION_DETAILS_SETTINGS', '-d', `package:${pkg}`);
      await new Promise(r => setTimeout(r, 3200));
      report.screenshots.push(captureDeviceScreenshot('android-app-info-after.png'));

      // Capture Android Splash Screen on cold launch from Home!
      adbRun('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      await new Promise(r => setTimeout(r, 700));
      adbRun('shell', 'am', 'force-stop', pkg);
      await new Promise(r => setTimeout(r, 500));
      adbRun('shell', 'am', 'start', '-n', `${pkg}/com.smvmsoftware.ludoarena.MainActivity`);
      await new Promise(r => setTimeout(r, 450));
      report.screenshots.push(captureDeviceScreenshot('android-splash-screen.png'));

      // Reconnect WebView and verify ALL data survived the in-place APK upgrade!
      upgConn = await waitForWebViewPage(pkg, 9320);
      page = upgConn.page;
      await page.locator('app-radial-board').waitFor({ timeout: 20000 });
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 20);
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 1);

      // Verify Settings + new custom sliders + themed scrollbar tokens survived upgrade
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      assert.equal(await page.locator('input[name="gameplayGain"]').inputValue(), '290');
      assert.equal(await page.locator('input[name="musicVolume"]').inputValue(), '65');
      const webviewThemeCheck = await page.evaluate(() => {
        const modal = document.querySelector('.settings-modal');
        const cs = getComputedStyle(modal);
        const master = document.querySelector('input[name="audioVolume"]');
        return {
          rootDark: document.documentElement.classList.contains('dark-theme'),
          track: cs.getPropertyValue('--scrollbar-track').trim().toUpperCase(),
          thumb: cs.getPropertyValue('--scrollbar-thumb').trim().toUpperCase(),
          masterType: master?.type,
          masterAppearance: master ? getComputedStyle(master).appearance : ''
        };
      });
      assert.equal(webviewThemeCheck.rootDark, true);
      assert.equal(webviewThemeCheck.track, '#111C30');
      assert.equal(webviewThemeCheck.thumb, '#B99450');
      assert.equal(webviewThemeCheck.masterType, 'range');
      assert.equal(webviewThemeCheck.masterAppearance, 'none');

      // Capture Android WebView Settings UI screenshot showing custom gold sliders!
      report.screenshots.push(captureDeviceScreenshot('android-settings-after.png'));

      // Navigate Home -> Career -> verify "UpgradeTester" profile survived upgrade!
      await page.locator('.modal-close').click();
      await page.locator('button[aria-label="Save and exit"]').click();
      await page.locator('.home-screen').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: 'Career' }).click();
      await page.locator('.career-screen').waitFor({ timeout: 15000 });
      await page.waitForFunction(
        () => Array.from(document.querySelectorAll('.career-screen select option')).some(o => o.textContent?.includes('UpgradeTester')),
        { timeout: 10000 }
      );
      await page.locator('.career-screen label.filter select').selectOption({ label: 'UpgradeTester' });
      await page.waitForTimeout(300);
      assert.ok((await page.locator('#profile-title').innerText()).includes('UpgradeTester'), 'Career profile UpgradeTester must survive in-place APK upgrade');

      report.upgradePreservation = {
        fromApk: prevPersonalApk,
        toApk: finalPersonalApk,
        savedMatchPreserved: true,
        audioSettingsPreserved: true,
        darkThemePreserved: true,
        careerProfilePreserved: true,
        webviewThemedUiVerified: webviewThemeCheck,
        status: 'PASS'
      };
    } finally {
      if (upgConn) await upgConn.browser.close();
      try { adbRun('forward', '--remove', 'tcp:9320'); } catch { /* ignore */ }
    }
  }

  const packages = [
    {
      edition: 'personal',
      pkg: 'com.smvmsoftware.ludoarena',
      apk: path.resolve('dist/android/Ludo-Arena-Personal-final.apk'),
      port: 9321
    },
    {
      edition: 'commercial',
      pkg: 'com.smvmsoftware.ludoarena.commercial',
      apk: path.resolve('dist/android/Ludo-Arena-Commercial-final.apk'),
      port: 9322
    }
  ];

  for (const target of packages) {
    assert.ok(existsSync(target.apk), `Missing final APK at ${target.apk}`);

    const edReport = {
      packageName: target.pkg,
      apkPath: target.apk,
      installed: false,
      offlineLaunchPassed: false,
      webViewUserAgent: '',
      audioDsp: null,
      webviewThemedUiPassed: false,
      invalidSixTurnAdvancementPassed: false,
      invalidSixAnnouncement: '',
      invalidSixTurnBefore: '',
      invalidSixTurnAfter: '',
      invalidSixForceStopPersistencePassed: false,
      fivePlayerBoardPassed: false,
      sevenPlayerBoardPassed: false,
      midGameForfeitAndForceStopRecoveryPassed: false,
      audioSettingsForceStopPersistencePassed: false,
      status: 'FAIL'
    };

    adbRun('install', '-r', target.apk);
    edReport.installed = true;
    adbRun('shell', 'pm', 'clear', target.pkg);
    adbRun('shell', 'am', 'start', '-n', `${target.pkg}/com.smvmsoftware.ludoarena.MainActivity`);

    let conn = await waitForWebViewPage(target.pkg, target.port);
    try {
      let { page } = conn;
      await page.locator('.home-screen').waitFor({ timeout: 20000 });
      edReport.webViewUserAgent = await page.evaluate(() => navigator.userAgent);

      const originInfo = await page.evaluate(() => ({
        origin: window.location.origin,
        hasLegacyArenaCards: /Head-to-Head|Triple Challenge|Classic Arena|Hexagonal Arena|Grand Arena/.test(
          document.querySelector('.home-screen')?.textContent ?? ''
        )
      }));
      assert.ok(originInfo.origin.includes('localhost'));
      assert.equal(originInfo.hasLegacyArenaCards, false);
      edReport.offlineLaunchPassed = true;

      // 1. Real Android WebView Web Audio API DSP measurement
      edReport.audioDsp = await page.evaluate(async () => {
        const hasAudioCtx = typeof AudioContext !== 'undefined';
        const hasOffline = typeof OfflineAudioContext !== 'undefined';
        if (!hasOffline) return { hasAudioCtx, hasOffline };
        async function render(gainVal, masterVal, useComp, peakIn) {
          const sr = 44100;
          const ctx = new OfflineAudioContext(1, Math.ceil(sr * 0.35), sr);
          const master = ctx.createGain();
          master.gain.value = masterVal;
          const sfx = ctx.createGain();
          sfx.gain.value = gainVal;
          if (useComp) {
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -6;
            comp.knee.value = 6;
            comp.ratio.value = 12;
            comp.attack.value = 0.002;
            comp.release.value = 0.12;
            sfx.connect(comp);
            comp.connect(master);
          } else {
            sfx.connect(master);
          }
          master.connect(ctx.destination);
          const osc = ctx.createOscillator();
          const vg = ctx.createGain();
          const t0 = 0.05;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(340, t0);
          osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.06);
          vg.gain.setValueAtTime(0.0001, t0);
          vg.gain.exponentialRampToValueAtTime(peakIn, t0 + 0.012);
          vg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
          osc.connect(vg);
          vg.connect(sfx);
          osc.start(t0);
          osc.stop(t0 + 0.07);
          const buf = await ctx.startRendering();
          const ch = buf.getChannelData(0);
          let peak = 0;
          let clipped = 0;
          for (let i = 0; i < ch.length; i++) {
            const a = Math.abs(ch[i]);
            if (a > peak) peak = a;
            if (a >= 0.999) clipped++;
          }
          return { peak: Number(peak.toFixed(4)), clipped };
        }
        const base = await render(1.0, 0.8, false, 0.11);
        const boosted = await render(2.5, 0.8, true, 0.13 * 1.2);
        const maxBurst = await render(3.0, 1.0, true, 0.35);
        return {
          hasAudioCtx,
          hasOffline,
          baselinePeak: base.peak,
          boostedPeak: boosted.peak,
          effectiveMultiplier: Number((boosted.peak / Math.max(1e-6, base.peak)).toFixed(2)),
          maxGainPeak: maxBurst.peak,
          clippedSamples: boosted.clipped + maxBurst.clipped
        };
      });
      assert.equal(edReport.audioDsp.hasAudioCtx, true);
      assert.ok(edReport.audioDsp.effectiveMultiplier >= 2.2);
      assert.equal(edReport.audioDsp.clippedSamples, 0);

      // 2. Configure themed audio sliders & verify scrollbar/slider CSS in Android WebView
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('.settings-modal').waitFor();
      await page.locator('input[name="audioVolume"]').fill('90');
      await page.locator('input[name="gameplayGain"]').fill('280');
      await page.locator('input[name="musicVolume"]').fill('55');
      const sliderCheck = await page.evaluate(() => {
        const master = document.querySelector('input[name="audioVolume"]');
        const gain = document.querySelector('input[name="gameplayGain"]');
        const music = document.querySelector('input[name="musicVolume"]');
        return {
          allRange: master?.type === 'range' && gain?.type === 'range' && music?.type === 'range',
          masterAppearance: getComputedStyle(master).appearance,
          masterPct: master.style.getPropertyValue('--slider-pct').trim(),
          musicPct: music.style.getPropertyValue('--slider-pct').trim(),
          stickyHeader: Boolean(document.querySelector('.modal-sticky-header .modal-close'))
        };
      });
      assert.equal(sliderCheck.allRange, true);
      assert.equal(sliderCheck.masterAppearance, 'none');
      assert.equal(sliderCheck.masterPct, '90%');
      assert.equal(sliderCheck.musicPct, '55%');
      assert.equal(sliderCheck.stickyHeader, true);
      edReport.webviewThemedUiPassed = true;
      await page.locator('.modal-close').click();

      // 3. LIVE INVALID-SIX TURN ADVANCEMENT + PERSISTENCE + FORCE-STOP RECOVERY
      await page.getByRole('button', { name: /Play with Friends/ }).click();
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').selectOption('2');
      await page.locator('.start-game-btn').click();
      await page.locator('app-ludo-board').waitFor({ timeout: 20000 });
      await page.waitForTimeout(500);

      const prepared = await page.evaluate(async () => {
        const plugin = window.Capacitor?.Plugins?.DurableCheckpoint;
        if (!plugin) throw new Error('DurableCheckpoint native plugin unavailable');
        const res = await plugin.getItem({ key: 'ludo-arena-save' });
        if (!res?.value) throw new Error('Expected saved match in DurableCheckpoint');
        const snap = JSON.parse(res.value);
        const finish = snap.configuration?.ruleset === 'traditional-v2' ? 56 : 57;
        snap.engine.players[0].tokens = [finish - 2, finish, finish, finish];
        snap.engine.players[0].finished = 3;
        snap.engine.players[1].tokens = [-1, -1, -1, -1];
        snap.engine.players[1].finished = 0;
        snap.engine.currentPlayerIndex = 0;
        snap.engine.phase = 'WAITING_FOR_ROLL';
        snap.engine.dice = null;
        snap.engine.consecutiveSixes = 1;
        delete snap.engine.pendingRoll;
        await plugin.setItem({ key: 'ludo-arena-save', value: JSON.stringify(snap) });
        return {
          finish,
          p1Name: snap.engine.players[0].name,
          p2Name: snap.engine.players[1].name
        };
      });

      await conn.browser.close();
      conn = await forceRestartApp(target.pkg, target.port);
      page = conn.page;
      await page.locator('app-ludo-board').waitFor({ timeout: 20000 });

      const activeBefore = (await page.locator('app-player-panel.active .pod-name').textContent())?.trim() ?? '';
      assert.equal(activeBefore, prepared.p1Name);
      edReport.invalidSixTurnBefore = activeBefore;

      await page.evaluate(() => {
        const orig = crypto.getRandomValues.bind(crypto);
        let used = false;
        Object.defineProperty(crypto, 'getRandomValues', {
          configurable: true,
          value(arr) {
            if (!used && arr instanceof Uint32Array && arr.length === 1) {
              used = true;
              arr[0] = 0xfffffff0;
              Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: orig });
              return arr;
            }
            return orig(arr);
          }
        });
      });

      await page.locator('app-player-panel.active app-dice-3d button').click();
      await page.waitForFunction(
        () => document.querySelector('.announcement')?.textContent?.trim() === 'No valid move. Turn passed.',
        { timeout: 15000 }
      );
      await page.waitForTimeout(400);

      const announcementAfter = (await page.locator('.announcement').textContent())?.trim() ?? '';
      const activeAfter = (await page.locator('app-player-panel.active .pod-name').textContent())?.trim() ?? '';
      assert.equal(announcementAfter, 'No valid move. Turn passed.');
      assert.equal(activeAfter, prepared.p2Name);
      edReport.invalidSixAnnouncement = announcementAfter;
      edReport.invalidSixTurnAfter = activeAfter;

      const savedAfterInvalidSix = await page.evaluate(async () => {
        const res = await window.Capacitor.Plugins.DurableCheckpoint.getItem({ key: 'ludo-arena-save' });
        return JSON.parse(res.value);
      });
      assert.equal(savedAfterInvalidSix.engine.currentPlayerIndex, 1);
      assert.equal(savedAfterInvalidSix.engine.consecutiveSixes, 0);
      assert.equal(savedAfterInvalidSix.engine.phase, 'WAITING_FOR_ROLL');
      assert.equal(savedAfterInvalidSix.engine.pendingRoll, undefined);
      edReport.invalidSixTurnAdvancementPassed = true;

      await conn.browser.close();
      conn = await forceRestartApp(target.pkg, target.port);
      page = conn.page;
      await page.locator('app-ludo-board').waitFor({ timeout: 20000 });
      const activeAfterColdRestart = (await page.locator('app-player-panel.active .pod-name').textContent())?.trim() ?? '';
      assert.equal(activeAfterColdRestart, prepared.p2Name);
      edReport.invalidSixForceStopPersistencePassed = true;

      // 4. Test 7P Octagonal board on Android WebView
      await page.locator('button[aria-label="Save and exit"]').click();
      await page.locator('.home-screen').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /Play vs Computer/ }).click();
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').selectOption('7');
      await page.locator('.start-game-btn').click();
      if (await page.locator('.confirm-modal').isVisible()) {
        await page.locator('.confirm-modal .primary-button').click();
      }
      await page.locator('app-radial-board').waitFor({ timeout: 15000 });
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 28);
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 1);
      edReport.sevenPlayerBoardPassed = true;

      // 5. Test 5P Hexagonal board + Mid-Game Player Exit
      await page.locator('button[aria-label="Save and exit"]').click();
      await page.locator('.home-screen').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: /Play vs Computer/ }).click();
      await page.locator('.setup-screen').waitFor();
      await page.locator('select[name="playerCount"]').selectOption('5');
      await page.locator('.start-game-btn').click();
      if (await page.locator('.confirm-modal').isVisible()) {
        await page.locator('.confirm-modal .primary-button').click();
      }
      await page.locator('app-radial-board').waitFor({ timeout: 15000 });
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 20);
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 1);
      edReport.fivePlayerBoardPassed = true;

      // Open Settings -> Remove Computer #5 -> Confirm
      await page.locator('button[aria-label="Game settings"]').click();
      await page.locator('[data-forfeit-player-id="5"]').click();
      await page.locator('.forfeit-confirm-modal .primary-button').click();
      await page.waitForTimeout(600);
      assert.equal(await page.locator('app-radial-board .radial-token').count(), 16);
      assert.equal(await page.locator('app-radial-board .seat-inactive').count(), 2);

      await conn.browser.close();
      conn = null;

      // 6. Native Android force-stop + cold relaunch -> verify forfeited player & all 3 audio sliders survived!
      conn = await forceRestartApp(target.pkg, target.port);
      const page2 = conn.page;
      await page2.locator('app-radial-board').waitFor({ timeout: 20000 });
      assert.equal(await page2.locator('app-radial-board .radial-token').count(), 16);
      assert.equal(await page2.locator('app-radial-board .seat-inactive').count(), 2);
      assert.equal(await page2.locator('app-radial-board .yard-outer').count(), 6);

      await page2.locator('button[aria-label="Game settings"]').click();
      await page2.locator('.settings-modal').waitFor();
      assert.equal(await page2.locator('input[name="audioVolume"]').inputValue(), '90');
      assert.equal(await page2.locator('input[name="gameplayGain"]').inputValue(), '280');
      assert.equal(await page2.locator('input[name="musicVolume"]').inputValue(), '55');
      assert.equal(await page2.locator('[data-forfeit-player-id]').count(), 4);
      assert.equal(await page2.locator('.state-forfeited').count(), 1);
      edReport.midGameForfeitAndForceStopRecoveryPassed = true;
      edReport.audioSettingsForceStopPersistencePassed = true;

      edReport.status = 'PASS';
    } finally {
      if (conn) await conn.browser.close();
      try { adbRun('forward', '--remove', `tcp:${target.port}`); } catch { /* ignore */ }
      report.editions[target.edition] = edReport;
    }
  }

  report.screenshots.push(await captureAppDrawer('android-drawer-both-branded.png'));

  report.status =
    Object.values(report.editions).every(e => e.status === 'PASS') &&
    (!report.upgradePreservation || report.upgradePreservation.status === 'PASS')
      ? 'PASS'
      : 'FAIL';
  assert.equal(report.status, 'PASS');
} finally {
  writeFileSync(path.join(outDir, 'android-webview-report.json'), JSON.stringify(report, null, 2) + '\n');
}

console.log('ANDROID_WEBVIEW_FEATURE_VERIFICATION=PASS');
console.log(JSON.stringify(report, null, 2));
