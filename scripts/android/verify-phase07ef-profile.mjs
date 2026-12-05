import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createProfileMatch, waitFor } from './verify-phase07-career.mjs';
import { recordFrameTimeline } from './record-frame-timeline.mjs';

const root = process.env.LUDO_QA_EVIDENCE ?? 'audit/phase-07e-final/evidence';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const stageSelectors = {
  dice: '.dice-3d-stage.is-rolling',
  forward: '.hopping-token-stage',
  reverse: '.captured-traveler',
  simultaneousReverse: '.captured-traveler',
  home: '.home-celebration-anchor',
  rank: '.rank-banner-stage'
};

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const p = percentage => sorted.length ? sorted[Math.ceil(sorted.length * percentage) - 1] : null;
  return { samples: sorted.length, p50Ms: p(.5), p95Ms: p(.95), p99Ms: p(.99), maximumMs: sorted.at(-1) ?? null };
}

function summarize(stage, includeRaw = false) {
  const missed = stage.intervals.reduce((total, interval) => total + Math.max(0, Math.round(interval * .06) - 1), 0);
  return {
    durationMs: stage.end === null ? null : stage.end - stage.start,
    frame: stats(stage.intervals),
    scheduler: stats(stage.work),
    schedulerSpanMs: stage.firstWork === null ? null : stage.lastWork - stage.firstWork,
    visibleBeforeSchedulerMs: stage.firstWork === null ? null : stage.firstWork - stage.start,
    estimatedDroppedFrameRatio: stage.intervals.length ? missed / (missed + stage.intervals.length) : null,
    maximumSimultaneousElements: stage.peak,
    ...(includeRaw ? { frameIntervalsMs: stage.intervals, schedulerWorkMs: stage.work } : {})
  };
}

async function installObserver(page, controlledFace, observeFeedback = false, observeLongTasks = false) {
  await page.evaluate(({ selectors, face, feedback, observeLongTasks }) => {
    window.ludoProfileCleanup?.();
    const frame = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const newStage = () => ({ start: null, end: null, intervals: [], work: [], peak: 0, firstWork: null, lastWork: null });
    const active = new Set();
    let previous;
    const report = window.ludoProfileQA = {
      stages: Object.fromEntries([...Object.keys(selectors), 'window'].map(key => [key, newStage()])),
      pendingSchedulerCallbacks: 0, face: null, animationFailures: [], audio: [], haptics: [], homeCelebrations: [],
      checkpoints: [], input: { roll: null, firstPress: null, firstSpin: null, selection: null }
    };
    const pending = new Set();
    const longTaskObserver = observeLongTasks && typeof PerformanceObserver === 'function' &&
      PerformanceObserver.supportedEntryTypes.includes('longtask')
      ? new PerformanceObserver(list => {
        for (const entry of list.getEntries()) report.longTasks.push({ ms: entry.startTime, durationMs: entry.duration });
      }) : null;
    report.longTasks = [];
    longTaskObserver?.observe({ type: 'longtask' });
    window.requestAnimationFrame = callback => {
      const scheduler = Function.prototype.toString.call(callback).includes('this.lastTimestamp');
      if (!scheduler) return frame(callback);
      const id = frame(timestamp => {
        pending.delete(id);
        const begin = performance.now();
        try { callback(timestamp); } finally {
          const work = performance.now() - begin;
          for (const key of active) {
            const stage = report.stages[key];
            stage.work.push(work);
            stage.firstWork ??= begin;
            stage.lastWork = begin;
          }
          report.pendingSchedulerCallbacks = pending.size;
        }
      });
      pending.add(id);
      report.pendingSchedulerCallbacks = pending.size;
      return id;
    };
    window.cancelAnimationFrame = id => {
      pending.delete(id);
      report.pendingSchedulerCallbacks = pending.size;
      cancel(id);
    };
    const count = (key, selector) => key === 'simultaneousReverse'
      ? document.querySelectorAll(selector).length
      : Number(Boolean(document.querySelector(selector)));
    const observedHomeAnchors = new WeakSet();
    const observer = new MutationObserver(() => {
      const now = performance.now();
      for (const [key, selector] of Object.entries(selectors)) {
        const amount = count(key, selector);
        const stage = report.stages[key];
        const isActive = amount >= (key === 'simultaneousReverse' ? 2 : 1);
        if (isActive) {
          if (stage.start === null) stage.start = now;
          stage.peak = Math.max(stage.peak, amount);
          active.add(key);
        } else if (active.delete(key)) {
          stage.end = now;
          if (key === 'dice') report.face = Number(document.querySelector('.dice-3d-stage[aria-label*="Arena QA"]')
            ?.getAttribute('aria-label')?.match(/showing (\d)$/)?.[1]);
        }
      }
      if (feedback) {
        for (const home of document.querySelectorAll(selectors.home)) {
          if (observedHomeAnchors.has(home)) continue;
          observedHomeAnchors.add(home);
          report.homeCelebrations.push({ ms: now, sparkles: home.querySelectorAll('.home-star').length,
            ring: Boolean(home.querySelector('.home-golden-ring')) });
        }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    report.stages.window.start = performance.now();
    active.add('window');
    let sampler, rollLift, rollCube, priorLift, priorSpin;
    function recordInput(event) {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const dice = event.target.closest('.dice-3d-stage:not(:disabled)');
      if (dice && report.input.roll === null) {
        report.input.roll = performance.now();
        rollLift = dice.querySelector('.dice-lift-wrapper');
        rollCube = dice.querySelector('.dice-cube');
        priorLift = rollLift?.style.transform;
        priorSpin = rollCube?.style.transform;
      }
      if (event.target.closest('.move-choice:not(:disabled)') && report.input.selection === null) {
        report.input.selection = performance.now();
      }
    }
    if (feedback) document.addEventListener('click', recordInput, true);
    function sample(timestamp) {
      if (previous !== undefined) {
        for (const key of active) {
          const stage = report.stages[key];
          if (stage.intervals.length < 1000) stage.intervals.push(timestamp - previous);
        }
      }
      if (rollLift && report.input.firstPress === null && rollLift.style.transform !== priorLift) {
        report.input.firstPress = performance.now();
      }
      if (rollCube && report.input.firstSpin === null && rollCube.style.transform !== priorSpin) {
        report.input.firstSpin = performance.now();
      }
      previous = timestamp;
      sampler = frame(sample);
    }
    sampler = frame(sample);
    const original = crypto.getRandomValues.bind(crypto);
    if (face) {
      const draw = Math.floor(((face - .5) / 6) * 0x100000000);
      crypto.getRandomValues = array => array instanceof Uint32Array && array.length === 1
        ? (array.fill(draw), array) : original(array);
    }
    const warn = console.warn;
    console.warn = function (...args) {
      if (String(args[0]).includes('animation failed')) report.animationFailures.push(String(args[0]));
      return warn.apply(console, args);
    };
    const oscillator = feedback && window.OscillatorNode?.prototype;
    const startTone = oscillator?.start;
    if (startTone) {
      oscillator.start = function (when) {
        report.audio.push({ ms: performance.now(), when, contextTime: this.context.currentTime,
          frequency: this.frequency.value, wave: this.type });
        return startTone.apply(this, arguments);
      };
    }
    const bridge = feedback && window.Capacitor;
    const nativePromise = bridge?.nativePromise;
    if (nativePromise) {
      bridge.nativePromise = function (plugin, method, options) {
        const now = performance.now();
        if (plugin === 'Haptics') report.haptics.push({ ms: now, method, options });
        const result = nativePromise.apply(this, arguments);
        if (plugin === 'DurableCheckpoint' && method === 'setItem' && options?.key === 'ludo-arena-save') {
          result.then(
            () => report.checkpoints.push({ startMs: now, durationMs: performance.now() - now, completed: true }),
            () => report.checkpoints.push({ startMs: now, durationMs: performance.now() - now, completed: false })
          );
        }
        return result;
      };
    }
    window.ludoProfileCleanup = () => {
      observer.disconnect();
      longTaskObserver?.disconnect();
      if (feedback) document.removeEventListener('click', recordInput, true);
      cancel(sampler);
      window.requestAnimationFrame = frame;
      window.cancelAnimationFrame = cancel;
      crypto.getRandomValues = original;
      console.warn = warn;
      if (startTone) oscillator.start = startTone;
      if (nativePromise) bridge.nativePromise = nativePromise;
    };
  }, { selectors: stageSelectors, face: controlledFace, feedback: observeFeedback, observeLongTasks });
}

export async function profileNativeGameplay({ adb, adbScreencap, connectWebViewCdp, ADB, env, PKG, ACTIVITY }) {
  const edition = PKG.endsWith('.commercial') ? 'commercial' : 'personal';
  const folder = process.env.LUDO_PHASE07E_ANDROID_ARTIFACTS ?? 'phase07ef-android-artifacts';
  const apk = 'dist/' + folder + '/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const readPath = 'files/ludo-arena-checkpoints/ludo-arena-save.json';
  const countArgument = process.argv.find(arg => arg.startsWith('--players='));
  const counts = countArgument ? [Number(countArgument.split('=')[1])] : [4, 6, 8];
  const observeFeedback = process.argv.includes('--feedback');
  const measureBrowserWork = process.argv.includes('--diagnostics');
  const systemTrace = process.argv.includes('--phase09r-system-trace');
  const repeatForward = process.argv.includes('--repeat-forward');
  const cpuTrace = process.argv.includes('--phase09-render-trace');
  const shadowProbe = process.argv.find(arg => arg.startsWith('--phase09r-static-shadows='))
    ?.split('=')[1];
  if (shadowProbe) assert.ok(['control', 'auto'].includes(shadowProbe), 'Unknown shadow probe treatment');
  const focusedTrace = cpuTrace || systemTrace || Boolean(shadowProbe);
  const speedMatrix = measureBrowserWork || process.argv.includes('--all-speeds');
  const renderer = adb(['shell', 'dumpsys', 'SurfaceFlinger']).split(/\r?\n/).find(line => line.includes('GLES:'));
  const priorAirplane = adb(['shell', 'settings', 'get', 'global', 'airplane_mode_on']);
  const previousRotation = adb(['shell', 'wm', 'user-rotation']);
  const profileName = process.env.LUDO_PROFILE_NAME ?? edition;
  const file = root + '/performance/' + profileName + '-native-profile.json';
  const report = { edition, renderer, installedSha256: null, results: [], errors: [],
    scope: 'Targeted native fixtures at real frame cadence. Controlled dice draws only in this profile.',
    expectedFrameRateHz: 60, observeFeedback, measureBrowserWork, focusedTrace, shadowProbe, browserDiagnosticsErrors: [],
    unobstructedWindowChecks: 0, status: 'FAIL' };
  for (const folder of ['performance', 'screenshots']) mkdirSync(root + '/' + folder, { recursive: true });
  let client;
  let revision = 100;
  const flush = () => writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
  const read = () => {
    const raw = adb(['shell', 'run-as', PKG, 'cat', readPath], true);
    return raw.startsWith('{') ? JSON.parse(raw) : null;
  };
  const checkVisibleWindow = () => {
    if (!measureBrowserWork) return;
    assert.doesNotMatch(adb(['shell', 'dumpsys', 'window', 'windows']), /Application Not Responding:|Application Error:/,
      'Android displayed a system error during profiling');
    report.unobstructedWindowChecks++;
  };

  async function open(save) {
    await client?.browser.close();
    adb(['shell', 'am', 'force-stop', PKG]);
    if (save) {
      save.revision = revision += 100;
      execFileSync(ADB, ['shell', '-T', 'run-as', PKG, 'tee', readPath], { env, input: JSON.stringify(save) });
    }
    adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY]);
    client = await connectWebViewCdp();
    client.page.on('pageerror', error => report.errors.push(error.stack ?? String(error)));
    return client.page;
  }

  async function settings(page, speed) {
    await page.click('.game-topbar button[aria-label="Game settings"]');
    await page.selectOption('select[name="visualQuality"]', speed === 'reduced' ? 'REDUCED_MOTION' : 'HIGH');
    if (speed !== 'reduced') await page.selectOption('select[name="animationSpeed"]', speed);
    await page.click('button[aria-label="Close dialog"]');
  }

  async function browserMetrics(cdp) {
    try {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
    } catch (error) {
      report.browserDiagnosticsErrors.push(String(error));
      return null;
    }
  }

  async function measure(base, count, name, speed, face, tokens, expectedStages, validate, multiple = false) {
    const setup = structuredClone(base);
    setup.engine.players[0].tokens = tokens;
    if (name === 'home' || name === 'rank') setup.engine.players[0].finished = name === 'rank' ? 3 : 0;
    if (name === 'reverse') {
      setup.engine.players[1].tokens[0] = count === 4 ? 5 : 51;
      if (multiple) setup.engine.players[2].tokens[0] = count === 4 ? 44 : 38;
    }
    const page = await open(setup);
    await page.waitForSelector(count === 4 ? 'app-ludo-board' : 'app-radial-board');
    await settings(page, speed);
    checkVisibleWindow();
    if (observeFeedback) {
      const unmute = '.game-topbar button[aria-label="Turn sound on"]';
      if (await page.locator(unmute).count()) await page.click(unmute);
    }
    const shadowLayers = shadowProbe ? await page.evaluate(treatment => {
      const shadows = [...document.querySelectorAll('.radial-token .token-ground-shadow')];
      const hinted = () => shadows.filter(shadow => getComputedStyle(shadow).willChange !== 'auto').length;
      const before = hinted();
      if (treatment === 'auto') for (const shadow of shadows) shadow.style.willChange = 'auto';
      return { staticShadows: shadows.length, before, after: hinted() };
    }, shadowProbe) : undefined;
    if (shadowProbe) assert.ok(shadowLayers.staticShadows > 0, 'Use a radial board for the static shadow probe');
    await installObserver(page, face, observeFeedback, focusedTrace);
    const diagnosticReady = measureBrowserWork && await page.send('Performance.enable').then(() => true, error => {
      report.browserDiagnosticsErrors.push(String(error));
      return false;
    });
    const before = diagnosticReady ? await browserMetrics(page) : null;
    if (cpuTrace) {
      await page.send('Profiler.enable');
      await page.send('Profiler.start');
    }
    const tracing = systemTrace
      ? recordFrameTimeline({ ADB, env, adb, PKG, label: profileName + '-' + report.results.length })
          .then(trace => ({ trace }), error => ({ error: String(error) }))
      : null;
    if (tracing) await sleep(400);
    await page.click('button[aria-label^="Roll dice for Arena QA"]:not([disabled])');
    if (face === 6) await page.click('.move-choice:not([disabled])');
    const committed = await waitFor(read, save => save.revision > setup.revision && save.engine.stats.totalMoves === 1);
    validate(committed);
    const observed = await waitFor(() => page.evaluate(() => window.ludoProfileQA), proof =>
      expectedStages.every(key => proof.stages[key].end !== null) && proof.pendingSchedulerCallbacks === 0);
    const after = before ? await browserMetrics(page) : null;
    if (cpuTrace) {
      const { profile } = await page.send('Profiler.stop');
      writeFileSync(root + '/performance/' + profileName + '-cpu-' + report.results.length + '.json', JSON.stringify(profile));
      await page.send('Profiler.disable');
    }
    const systemCapture = tracing && await tracing;
    if (systemCapture?.error) report.browserDiagnosticsErrors.push(systemCapture.error);
    checkVisibleWindow();
    assert.deepEqual(observed.animationFailures, []);
    if (speed !== 'reduced') assert.equal(observed.face, face);
    const measurements = Object.fromEntries(Object.entries(observed.stages)
      .filter(([, stage]) => stage.start !== null).map(([key, stage]) => [key, summarize(stage, focusedTrace || repeatForward)]));
    const feedback = observeFeedback ? {
      audio: observed.audio, haptics: observed.haptics, homeCelebrations: observed.homeCelebrations,
      checkpoints: observed.checkpoints, input: observed.input,
      stageBoundariesMs: Object.fromEntries(Object.entries(observed.stages)
        .filter(([, stage]) => stage.start !== null).map(([key, stage]) => [key, [stage.start, stage.end]]))
    } : undefined;
    const browserWork = after ? {
      elapsedMs: (after.Timestamp - before.Timestamp) * 1000,
      timingMs: Object.fromEntries(['LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration']
        .filter(key => key in after && key in before).map(key => [key, (after[key] - before[key]) * 1000])),
      count: Object.fromEntries(['LayoutCount', 'RecalcStyleCount']
        .filter(key => key in after && key in before).map(key => [key, after[key] - before[key]])),
      nodes: [before.Nodes, after.Nodes], heapBytes: [before.JSHeapUsedSize, after.JSHeapUsedSize]
    } : undefined;
    report.results.push({ count, name, speed, controlledFace: face, displayedFace: observed.face,
      expectedFinalState: true, idleSchedulerCallbacks: observed.pendingSchedulerCallbacks, stages: measurements, feedback, browserWork,
      ...(focusedTrace ? { longTasks: observed.longTasks, systemTrace: systemCapture?.trace, shadowLayers } : {}) });
    flush();
    console.log(count, name, speed, JSON.stringify(measurements));
  }

  try {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
    adb(['shell', 'wm', 'dismiss-keyguard']);
    adb(['shell', 'wm', 'user-rotation', 'lock', '0']);
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable']);
    adb(['install', '-r', '-d', apk]);
    const installed = adb(['shell', 'pm', 'path', PKG]).split(/\r?\n/)[0].replace('package:', '');
    report.installedSha256 = adb(['shell', 'sha256sum', installed]).split(/\s+/)[0];
    assert.equal(report.installedSha256, createHash('sha256').update(readFileSync(apk)).digest('hex'));
    for (const count of counts) {
      adb(['shell', 'pm', 'clear', PKG]);
      const page = await open();
      const profile = await createProfileMatch(page, count);
      const fresh = await waitFor(read, save => save.configuration.profileIds?.[0] === profile);
      if (process.argv.includes('--phase08-bridge') && !report.nativeBridge) {
        report.nativeBridge = await page.evaluate(async current => {
          const cap = window.Capacitor;
          const invoke = key => cap.nativePromise('DurableCheckpoint', 'getItem', { key });
          const rejected = async key => {
            try { await invoke(key); return false; } catch (error) { return error.message === 'INVALID_STORAGE_KEY'; }
          };
          const opposite = current === 'personal' ? 'commercial' : 'personal';
          const checkpoint = await invoke('ludo-arena-save');
          return { origin: location.origin, checkpointBackend: checkpoint.source,
            unknownKeyRejected: await rejected('qualification-unknown-key'),
            otherEditionKeyRejected: await rejected('ludo-arena-career-' + opposite),
            preferencesPluginRegistered: cap.isPluginAvailable('Preferences'),
            metaCspPresent: Boolean(document.querySelector('meta[http-equiv="Content-Security-Policy"]')) };
        }, edition);
        assert.equal(report.nativeBridge.origin, 'https://localhost');
        assert.equal(report.nativeBridge.checkpointBackend, 'atomic-file');
        assert.ok(report.nativeBridge.unknownKeyRejected && report.nativeBridge.otherEditionKeyRejected);
        assert.equal(report.nativeBridge.preferencesPluginRegistered, false);
        assert.ok(report.nativeBridge.metaCspPresent);
      }
      const base = structuredClone(fresh);
      const finish = {4: 56, 6: 82, 8: 108}[count];
      await page.waitForSelector(count === 4 ? 'app-ludo-board' : 'app-radial-board');
      await sleep(350);
      checkVisibleWindow();
      await installObserver(page);
      await sleep(1100);
      const idle = await page.evaluate(() => window.ludoProfileQA);
      assert.equal(idle.pendingSchedulerCallbacks, 0);
      report.results.push({ count, name: 'idle-board', idleSchedulerCallbacks: idle.pendingSchedulerCallbacks,
        stages: { window: summarize(idle.stages.window) } });
      if (focusedTrace || repeatForward) {
        for (let iteration = 0; iteration < 3; iteration++) {
          await measure(base, count, 'six-step', 'relaxed', 6, [12, -1, -1, -1],
            ['dice', 'forward'], save => assert.equal(save.engine.players[0].tokens[0], 18));
        }
        continue;
      }
      for (const speed of speedMatrix && count === 6 ? ['fast', 'normal', 'relaxed', 'cinematic', 'reduced'] : ['relaxed']) {
        await measure(base, count, 'six-step', speed, 6, [12, -1, -1, -1],
          speed === 'reduced' ? [] : ['dice', 'forward'], save => assert.equal(save.engine.players[0].tokens[0], 18));
      }
      for (const multiple of [false, true]) {
        await measure(base, count, 'reverse', 'relaxed', count === 4 ? 5 : 1, [count === 4 ? 13 : 63, -1, -1, -1],
          ['reverse', ...(multiple ? ['simultaneousReverse'] : [])], save => {
            assert.equal(save.engine.stats.totalCaptures, multiple ? 2 : 1);
            assert.equal(save.engine.players[1].tokens[0], -1);
            if (multiple) assert.equal(save.engine.players[2].tokens[0], -1);
          }, multiple);
      }
      if (speedMatrix && count === 6) {
        await measure(base, count, 'reverse', 'normal', 1, [63, -1, -1, -1], ['reverse'],
          save => assert.equal(save.engine.stats.totalCaptures, 1));
      }
      await measure(base, count, 'home', 'relaxed', 1, [finish - 1, -1, -1, -1], ['home'], save => {
        assert.equal(save.engine.players[0].tokens[0], finish);
        assert.equal(save.engine.players[0].finished, 1);
        assert.equal(save.engine.accounting[0].homeBonuses, 1);
      });
      await measure(base, count, 'rank', 'relaxed', 1, [finish, finish, finish, finish - 1], ['home', 'rank'], save => {
        assert.deepEqual(save.engine.players[0].tokens, [finish, finish, finish, finish]);
        assert.equal(save.engine.players[0].finished, 4);
        assert.equal(save.engine.ranking[0], save.engine.players[0].id);
        assert.notEqual(save.engine.currentPlayerIndex, 0);
      });
      const screenshotPrefix = observeFeedback || measureBrowserWork ? profileName : edition;
      adbScreencap(root + '/screenshots/' + screenshotPrefix + '-' + count + '-after-rank.png');
    }
    const page = client.page;
    await page.click('button[aria-label="Save and exit"]');
    if (await page.evaluate(() => Boolean(document.querySelector('.confirm-dialog')))) {
      await page.click('.confirm-dialog .primary-button');
    }
    await page.waitForSelector('.home-screen');
    await installObserver(page);
    const started = Date.now();
    await page.click('.home-links button:nth-child(3)');
    await page.waitForSelector('.career-screen');
    const loadMs = Date.now() - started;
    await sleep(900);
    const career = await page.evaluate(() => window.ludoProfileQA);
    report.results.push({ name: 'career', navigationMsIncludingCdp: loadMs, stages: { window: summarize(career.stages.window) } });
    assert.deepEqual(report.errors, []);
    report.status = 'PASS';
  } catch (error) {
    report.error = error.stack;
    process.exitCode = 1;
  } finally {
    flush();
    await client?.browser.close();
    adb(['shell', 'cmd', 'connectivity', 'airplane-mode', priorAirplane === '1' ? 'enable' : 'disable'], true);
    adb(['shell', 'wm', 'user-rotation', ...previousRotation.trim().split(/\s+/)], true);
  }
}
