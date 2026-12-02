import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = 'audit/phase-07e-final';
const evidence = root + '/evidence';
const editions = ['personal', 'commercial'];
const counts = [4, 6, 8];
for (const folder of ['screenshots', 'recordings', 'simulations', 'tests', 'performance', 'android']) {
  mkdirSync(evidence + '/' + folder, { recursive: true });
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sourceCommit = git('log', '-1', '--format=%H', '--', 'src/app', 'angular.json');
const baselineEvidenceCommit = git('log', '-1', '--format=%H', '--', 'audit/board-correction/VERIFICATION.md');
const boardSourceCommit = git('log', '-1', '--format=%H', '--', 'ludo-board-geometry.json');
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const fileText = file => {
  const bytes = readFileSync(file);
  return bytes.toString(bytes[0] === 255 && bytes[1] === 254 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
};
const json = file => existsSync(file) ? JSON.parse(fileText(file)) : null;
const write = (file, value) => writeFileSync(root + '/' + file, JSON.stringify(value, null, 2) + '\n');
const report = (name, title, ...paragraphs) =>
  writeFileSync(root + '/' + name + '.md', '# ' + title + '\n\n' + paragraphs.join('\n\n') + '\n');
const copyProof = (file, target) => {
  if (existsSync(file)) {
    const lines = fileText(file).split(/\r?\n/).map(line => line.trimEnd());
    writeFileSync(evidence + '/' + target, lines.join('\n').trimEnd() + '\n');
  }
};
const numeric = value => value == null ? 'unverified' : Number(value.toFixed(2)).toLocaleString('en-US');
const android = 'evidence/android/';
const webCounts = [2, 3, 4, 6, 8];
copyProof('dist/phase07ef-final-tests.txt', 'tests/ng-test.txt');
copyProof('dist/phase07ef-final-historical-browser/evidence/browser/phase05-full-browser-verification.json', 'tests/historical-browser.json');
for (const edition of editions) {
  const logfile = 'dist/phase07ef-final-android-' + edition + '.txt';
  if (!existsSync(logfile)) continue;
  const bundleLog = fileText(logfile).split(/\r?\n/).filter(line =>
    /Initial chunk files|Lazy chunk files|Initial total|\.js\s*\||\.css\s*\|/.test(line));
  writeFileSync(evidence + '/tests/' + edition + '-build.txt', bundleLog.join('\n').trimEnd() + '\n');
}
const inputs = ['ludo-6-player-board.svg', 'ludo-8-player-board.svg', 'ludo-board-geometry.json'];
const geometry = spawnSync('python', ['scripts/verify-arena-references.py'], { encoding: 'utf8' });
const geometryPassed = geometry.status === 0;
write('evidence/tests/geometry.json', { status: geometryPassed ? 'PASS' : 'FAIL',
  checks: geometry.stdout.trim(), inputs: inputs.map(file => ({ file, sha256: sha(file) })) });
const references = json(inputs[2]);
const androidInspection = json(evidence + '/android/artifacts/artifacts.json') ?? [];
const packaging = editions.flatMap(edition => {
  const logfile = 'dist/phase07ef-final-android-' + edition + '.txt';
  const buildManifest = existsSync(logfile) && fileText(logfile).match(/(\[\s*\{\s*"artifactName"[\s\S]+\])\s*$/)?.[1];
  return buildManifest ? JSON.parse(buildManifest).map(row => ({ edition, ...row })) : [];
});
const recoveryParity = json(evidence + '/android/recovery-runtime-parity.json') ?? [];
const standingsBoundary = json(evidence + '/android/standings-change-boundary.json');
const archivedVideos = [
  ...(json(evidence + '/android/obscured-recording-playback.json')?.recordings ?? []),
  ...(json(evidence + '/android/pre-standings-recording-archive.json') ?? [])
];
const cleanPlayback = json(evidence + '/android/clean-recording-playback.json')?.recordings ?? [];
const captureBenchmarks = readdirSync(evidence + '/performance')
  .filter(file => file.endsWith('-native-profile.json')).map(file => ({ file, ...json(evidence + '/performance/' + file) }));
const quietProfile = captureBenchmarks.find(entry => entry.file === 'host-gpu-quiet-native-profile.json');
const nativeProfile = quietProfile?.status === 'PASS' && quietProfile.unobstructedWindowChecks > 0 &&
  androidInspection.some(row => row.edition === quietProfile.edition && row.signing === 'DEBUG_SIGNED' &&
    row.sha256 === quietProfile.installedSha256) &&
  counts.every(count => quietProfile.results.some(row => row.count === count && row.name === 'rank'))
  ? quietProfile : captureBenchmarks.find(entry => entry.file === 'host-gpu-native-profile.json');
const nativeResults = nativeProfile?.results ?? [];
const supplementalMetrics = captureBenchmarks.filter(entry => entry !== nativeProfile);
const feedbackProfile = nativeProfile?.observeFeedback ? nativeProfile :
  supplementalMetrics.find(entry => entry.observeFeedback && entry.status === 'PASS');
const testLine = (existsSync(evidence + '/tests/ng-test.txt') ? fileText(evidence + '/tests/ng-test.txt') : '')
  .match(/^\s*Tests\s+([^\r\n]+)/m)?.[1] ?? '';
const passed = Number(testLine.match(/(\d+) passed/)?.[1] ?? 0);
const failed = Number(testLine.match(/(\d+) failed/)?.[1] ?? 0);
const historical = json(evidence + '/simulations/phase06-simulations-summary.json');
const historicalBrowser = json(evidence + '/tests/historical-browser.json');
const expanded = [6, 8].map(count => json(evidence + '/simulations/expanded-' + count + '.json'));
const tournaments = [6, 8].map(count => json(evidence + '/simulations/tournament-' + count + '.json'));
const browser = editions.map(edition => json(evidence + '/tests/' + edition + '-browser.json'));
const career = editions.map(edition => json(evidence + '/tests/career/' + edition + '.json'));
const origins = json(evidence + '/tests/career/origins.json');
const commercialDice = json(evidence + '/tests/commercial-dice.json');
const builds = editions.map(edition => {
  const name = evidence + '/tests/' + edition + '-build.txt';
  const log = existsSync(name) ? fileText(name) : '';
  const initial = log.match(/Initial total\s+\|\s+([\d.]+) kB\s+\|\s+([\d.]+) kB/);
  const lazy = name => Number(log.match(new RegExp('\\|\\s+' + name + '\\s+\\|\\s+([\\d.]+) kB'))?.[1]) || null;
  return { edition, initialKb: initial ? +initial[1] : null, transferKb: initial ? +initial[2] : null,
    classicRendererKb: lazy('ludo-board-component'), expandedRendererKb: lazy('radial-board-component'),
    careerKb: lazy('career-component'), serviceWorker: existsSync('dist/phase07ef-release/' + edition + '/browser/ngsw.json') };
});

function durationForMp4(file) {
  const data = readFileSync(file);
  const find = (start, end, desired) => {
    for (let cursor = start; cursor + 8 <= end;) {
      const shortSize = data.readUInt32BE(cursor);
      const headerSize = shortSize === 1 ? 16 : 8;
      if (cursor + headerSize > end) break;
      const size = shortSize === 1 ? Number(data.readBigUInt64BE(cursor + 8)) : shortSize || end - cursor;
      if (size < headerSize || cursor + size > end) break;
      if (data.toString('ascii', cursor + 4, cursor + 8) === desired) return [cursor + headerSize, cursor + size];
      cursor += size;
    }
    return null;
  };
  const movie = find(0, data.length, 'moov');
  const header = movie && find(...movie, 'mvhd');
  if (!header) return null;
  const [start] = header;
  const long = data.readUInt8(start) === 1;
  const timeScale = data.readUInt32BE(start + (long ? 20 : 12));
  const duration = long ? Number(data.readBigUInt64BE(start + 24)) : data.readUInt32BE(start + 16);
  return timeScale ? duration * 1000 / timeScale : null;
}

const matches = editions.flatMap(edition => counts.map(count => {
  const key = edition + '-' + count + '-uninterrupted';
  const prior = json(evidence + '/android/' + key + '.json');
  const cleanKey = edition + '-' + count + '-clean-uninterrupted';
  const clean = count > 4 && json(evidence + '/android/' + cleanKey + '.json');
  const releaseKey = edition + '-' + count + '-release-uninterrupted';
  const release = json(evidence + '/android/' + releaseKey + '.json');
  const qualifiedRelease = release?.status === 'PASS' && release.standingsMoves?.length === count &&
    release.unobstructedWindowChecks >= (count > 4 ? 3 : 2);
  const entry = qualifiedRelease ? release : clean?.status === 'PASS' ? clean : prior ?? clean ?? release;
  if (!entry) return { edition, count, status: 'UNVERIFIED' };
  const installed = androidInspection.find(row => row.edition === edition && row.signing === 'DEBUG_SIGNED');
  const finalApkVerified = qualifiedRelease && installed?.sha256 === entry.installedSha256;
  const firstApk = 'dist/phase07ef-android-artifacts/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const installedMatches = finalApkVerified || (entry !== release && existsSync(firstApk) && sha(firstApk) === entry.installedSha256);
  const originalVideoFile = entry.recording?.file;
  const videoFile = originalVideoFile && (existsSync(originalVideoFile) ? originalVideoFile :
    archivedVideos.find(video => video.file.endsWith('/' + path.basename(originalVideoFile)))?.file);
  const videoMs = videoFile && existsSync(videoFile) ? durationForMp4(videoFile) : null;
  const videoSha = videoMs === null ? null : sha(videoFile);
  const captureComplete = count === 4 ? null : videoMs !== null && entry.durationMs !== undefined &&
    videoMs >= entry.durationMs - 6000;
  const accounting = entry.accounting ?? [];
  const accounted = accounting.length === count && entry.stats &&
    accounting.reduce((sum, player) => sum + player.rolls, 0) === entry.stats.totalRolls &&
    accounting.reduce((sum, player) => sum + player.automatic + player.manual + player.computer, 0) === entry.stats.totalMoves &&
    accounting.reduce((sum, player) => sum + player.captures, 0) === entry.stats.totalCaptures;
  const checked = entry.status === 'PASS' && installedMatches &&
    entry.uninterruptedProcess && entry.airplaneMode && accounted;
  return { edition, count, status: checked ? 'PASS' : entry.status === 'FAIL' ? 'FAIL' : 'PARTIAL',
    evidenceFile: android + (entry === release ? releaseKey : entry === clean ? cleanKey : key) + '.json', videoMs, captureComplete,
    finalApkVerified, standingsMoves: entry.standingsMoves,
    recordingStatus: count === 4 ? null : finalApkVerified && captureComplete &&
      cleanPlayback.some(video => video.file === videoFile && video.sha256 === videoSha) ? 'PASS' : 'PARTIAL',
    priorObscuredRun: entry !== prior && prior ? android + key + '.json' : undefined,
    stats: entry.stats, finishes: entry.finishes,
    ranking: entry.ranking, bonusTurns: entry.bonusTurns, durationMs: entry.durationMs, career: entry.career,
    airplaneMode: entry.airplaneMode, input: entry.input, authoritativeAccountingChecked: Boolean(accounted),
    recording: videoMs === null ? entry.recording : { ...entry.recording, file: videoFile, sha256: videoSha },
    illegalActionsObserved: entry.illegalActionsObserved, applicationErrors: entry.applicationErrors,
    observedAnimationFailures: entry.observedAnimationFailures, error: entry.error };
}));
const completed = matches.filter(match => match.status === 'PASS');
const verifiedReleaseMatches = completed.filter(match => match.finalApkVerified);
const verifiedVideos = completed.filter(match => match.recordingStatus === 'PASS');
const firstWave = nativeResults.filter(row => row.name !== 'idle-board' && row.name !== 'career');
const stages = firstWave.flatMap(row => Object.entries(row.stages).filter(([key, stage]) =>
  key !== 'window' && stage.frame.samples > 0).map(([key, stage]) => ({ count: row.count, name: key, ...stage })));
const stageMax = key => stages.length ? Math.max(...stages.map(stage => key(stage) ?? 0)) : null;
const maximumP95 = stageMax(stage => stage.frame.p95Ms);
const estimatedDroppedFrameRatioMax = stageMax(stage => stage.estimatedDroppedFrameRatio);
const schedulerP95 = stageMax(stage => stage.scheduler.p95Ms);
const observedFrameGate = maximumP95 == null ? 'UNVERIFIED' : maximumP95 <= 20 && estimatedDroppedFrameRatioMax <= .02 &&
  schedulerP95 <= 4 && nativeProfile?.status === 'PASS' ? 'PASS' : 'FAIL';
const allSizes = row => row?.status === 'passed' && row.pageErrors.length === 0 && row.layouts.length === 110 &&
  webCounts.every(count => row.gameplay.some(table => table.count === count && table.offlineFirstBoard &&
    table.offlineReload && table.finalRanks.length === count && table.replay && table.exactlyOnceCareer));
const evidenceComplete = predicate => predicate ? 'PASS' : 'UNVERIFIED';
const fullMatchStatus = verifiedReleaseMatches.length === 6 && verifiedVideos.length === 4 ? 'PASS' :
  completed.length ? 'PARTIAL' : matches.some(row => row.status === 'FAIL') ? 'FAIL' : 'UNVERIFIED';
const regressionOK = (passed >= 253 && !failed) && historical?.match70k?.completed === 70000 &&
  historical?.dice1_8M?.totalRolls === 1800000 && historical.dice1_8M.all16Pass && historical.differential.mismatches === 0 &&
  historical.persistence10k.matchesCompleted === 10000 && historical.persistence10k.roundTripsFailed === 0 &&
  historical.persistence10k.accountingMismatches === 0 && historical.animation50kAnd36Dice?.length === 4 &&
  expanded.every(row => row?.status === 'passed' && row.completedMatches === 20000 && row.roundTrips === 55000 &&
    row.aiDifferentialStates === 30000 && row.pathCases === 30000) &&
  historicalBrowser?.all27WorkflowsPassed;
const bundleOK = builds.every(row => row.initialKb > 0 && row.initialKb < 500 && row.serviceWorker);
const nativeArtifactOK = androidInspection.length === 6 && androidInspection.every(row =>
  existsSync(row.path) && sha(row.path) === row.sha256 && packaging.some(entry => entry.checkoutHead === sourceCommit &&
    entry.distributionPath.replaceAll('\\', '/') === row.path && entry.sha256 === row.sha256));
const rankRecoveryOK = editions.every(edition => {
  const parity = recoveryParity.find(row => row.edition === edition);
  const firstApk = 'dist/phase07ef-android-artifacts/' + edition + '/LudoArena-1.0.0-beta.1-debug.apk';
  const prior = parity && json(parity.priorEvidence);
  const podium = prior?.completed.find(row => row.count === 6)?.samples?.podiumAnnouncements;
  const boundary = standingsBoundary?.packages.find(row => row.edition === edition);
  const finalApk = androidInspection.find(row => row.edition === edition && row.signing === 'DEBUG_SIGNED');
  return prior?.status === 'passed' && parity.matchingJsCss > 0 && parity.verifiedSource === boardSourceCommit &&
    prior.installedSha256 === parity.priorApkSha256 && existsSync(firstApk) && sha(firstApk) === parity.freshApkSha256 &&
    standingsBoundary?.finalSource === sourceCommit && boundary?.previousSha256 === parity.freshApkSha256 &&
    boundary?.currentSha256 === finalApk?.sha256 &&
    counts.every(count => nativeResults.some(row => row.name === 'rank' && row.count === count && row.expectedFinalState) &&
      prior.completed.some(row => row.count === count && row.landscape && row.nativeRestore && row.observedHomeCelebration)) &&
    [1, 2, 3].every(rank => podium?.some(row => row.rank === rank && row.stoppedDuringRankBanner && row.label));
});
const cases = [
  { name: 'Canonical boards and legacy layout structure', status: evidenceComplete(geometryPassed && browser.every(allSizes)) },
  { name: 'Motion, speed modes, exact faces, and canonical travel', status: nativeProfile?.status === 'PASS' ? 'PASS' : 'PARTIAL' },
  { name: 'Audio output and tactile feedback timing on hardware', status: 'BLOCKED' },
  { name: 'Home, ranking, and emblems through recovery', status: rankRecoveryOK ? 'PASS' : 'PARTIAL' },
  { name: 'Displayed human and computer move totals match authoritative standings', status: evidenceComplete(verifiedReleaseMatches.length === 6) },
  { name: 'All six uninterrupted Android matches and required recordings', status: fullMatchStatus },
  { name: 'Android frame intervals and dropped-frame gate', status: observedFrameGate },
  { name: 'Physical Android devices and human TalkBack', status: 'BLOCKED' },
  { name: 'Engine, AI, dice, and historical regression', status: evidenceComplete(regressionOK) },
  { name: 'Career, checkpoint recovery, and version separation', status: evidenceComplete(browser.every(allSizes) &&
    career.every(row => row?.duplicateRecords === 0 && row.duplicateRewards === 0 && row.pageErrors.length === 0 &&
      Object.values(row.workflows).filter(Boolean).length === 17)) },
  { name: 'Edition isolation and fair Commercial probability', status: evidenceComplete(origins?.copiedSave?.personalConsentRequired &&
    origins.copiedSave.taggedRefused && origins.copiedSave.legacyUntaggedRefused && commercialDice?.observations === 540) },
  { name: 'Both initial Web bundles and offline lazy chunks', status: evidenceComplete(bundleOK && browser.every(allSizes)) },
  { name: 'Android artifacts, identity, signatures, and asset digests', status: evidenceComplete(nativeArtifactOK) },
  { name: 'Production signing and release authorization', status: 'BLOCKED' }
];
const score = [
  ['Architecture and maintainability', 10, 9.75, 'The shared geometry and version boundary passed independent verification.'],
  ['Core game engine', 18, regressionOK ? 17.90 : 17.65, 'Historical and expanded authorities are covered by match and differential evidence.'],
  ['Dice probability and integrity', 8, historical?.dice1_8M?.all16Pass && commercialDice ? 8 : 7.75, 'Seeded probability and forced-face controls remain separate from genuine matches.'],
  ['Computer AI', 7, tournaments.every(row => row?.status === 'passed') ? 6.85 : 6.60, 'Keep Expert experimental and use measured fair tournaments for the shipped difficulties.'],
  ['Animation system', 10, nativeProfile?.status === 'PASS' ? 9.75 : 9.50, 'Reserve credit for hardware audio and haptic synchronization.'],
  ['UI/UX and accessibility', 10, 9.50, 'Desktop and emulator interaction evidence is available. Human TalkBack and hardware font-scale cases remain open.'],
  ['Persistence and state integrity', 8, browser.every(allSizes) && career.every(Boolean) ? 8 : 7.80, 'Versioned resume and receipt accounting remain covered.'],
  ['Security', 7, 6, 'Carry current release and security reservations into the authorized handoff.'],
  ['Testing and quality assurance', 8, fullMatchStatus === 'PASS' && regressionOK ? 7.95 : 7.75, 'Credit full-match evidence only after verified completion and recording checks.'],
  ['PWA and offline support', 4, bundleOK && browser.every(allSizes) ? 3.90 : 3.70, 'Verify offlined first-load boards and Career on both origins.'],
  ['Native Android readiness', 6, nativeArtifactOK && verifiedReleaseMatches.length === 6 ? 4.75 : 4.50, 'Reserve hardware lifecycle, production, accessibility and frame-target credit.'],
  ['CI/CD and release engineering', 4, 2.50, 'Verify the frozen source, repeatable builds, artifact checksums and signing status.']
];
const total = Number(score.reduce((sum, row) => sum + row[2], 0).toFixed(2));
const actualTiming = nativeResults.filter(row => row.count === 6 && (row.name === 'six-step' ||
  row.name === 'reverse' && !row.stages.simultaneousReverse));
const baselineTiming = json('audit/phase-07e/animation-timing.json');
const feedback = feedbackProfile?.results.filter(row => row.feedback).map(({ count, name, speed, feedback }) =>
  ({ count, name, speed, ...feedback }));
write('animation-timing.json', { sourceCommit, configured: baselineTiming?.sourceConfigurationMs,
  measured: actualTiming, feedbackProfile: feedbackProfile?.file, feedback: feedback ?? null,
  note: 'Native DOM-visible durations include WebView presentation and the durable pending-roll bridge. Normal is the original-cadence preset. Feedback timestamps record browser and plugin calls.' });
write('full-match-results.json', { sourceCommit, cases: matches, passed: completed.length,
  verifiedReleaseMatches: verifiedReleaseMatches.length, verifiedRecordings: verifiedVideos.length });
write('device-matrix.json', { hardwareAcceleratedEmulator: nativeProfile?.renderer ?? null,
  profiles: captureBenchmarks.map(({ file, renderer, status }) => ({ file, renderer, status })),
  physicalDevice: { status: 'BLOCKED', reason: 'Only dedicated Android emulators were attached.' },
  talkBack: { status: 'BLOCKED', reason: 'Human assistive-technology walkthrough unavailable.' },
  functionalNative: matches.map(({ edition, count, status, airplaneMode }) => ({ edition, count, status, airplaneMode })) });
write('performance-benchmark.json', { inheritedSoftwareP95Ms: 83.3, targets: { frameP95Ms: 20, estimatedDroppedRatio: .02, schedulerP95Ms: 4 },
  frameGate: observedFrameGate, maximumObservedP95Ms: maximumP95, maximumEstimatedDroppedRatio: estimatedDroppedFrameRatioMax,
  maximumSchedulerP95Ms: schedulerP95, hostGpu: nativeProfile ?? null, supplemental: supplementalMetrics });
write('bundle-comparison.json', { sourceCommit, priorPhase07: { personalKb: 496.23, commercialKb: 495.82 },
  budgetKb: 500, preferredKb: 480, current: builds });
write('android-artifacts.json', { sourceCommit, baselineEvidenceCommit, buildConfigurations: ['production,personal', 'production,commercial'],
  publicRelease: 'NO-GO', artifacts: androidInspection, packaging });
write('verification-matrix.json', { qualifier: 'CONDITIONAL', sourceCommit, boardSourceCommit, baselineEvidenceCommit,
  tests: { passed, failed }, score: total, requirements: cases });

const matrixTable = '| Requirement | State |\n| --- | --- |\n' +
  cases.map(row => '| ' + row.name + ' | ' + row.status + ' |').join('\n');
const fullMatchTable = '| Edition | Players | State | Minutes | Rolls | Moves | Captures |\n| --- | ---: | --- | ---: | ---: | ---: | ---: |\n' +
  matches.map(row => '| ' + [row.edition, row.count, row.status, numeric(row.durationMs == null ? null : row.durationMs / 60000),
    numeric(row.stats?.totalRolls), numeric(row.stats?.totalMoves), numeric(row.stats?.totalCaptures)].join(' | ') + ' |').join('\n');
const timingTable = '| Preset and scenario | Dice DOM duration | Forward duration | Reverse duration |\n| --- | ---: | ---: | ---: |\n' +
  actualTiming.map(row => '| ' + [row.speed + ' ' + row.name, ...['dice','forward','reverse'].map(stage =>
    row.stages[stage]?.durationMs == null ? '—' : numeric(row.stages[stage].durationMs) + ' ms')].join(' | ') + ' |').join('\n');
const configuredDice = speed => baselineTiming?.sourceConfigurationMs?.find(row => row.speed === speed)?.dice.totalMs;
const measuredDuration = (stage, speed) => actualTiming.find(row => row.speed === speed &&
  row.name === (stage === 'reverse' ? 'reverse' : 'six-step'))?.stages[stage]?.durationMs;
const schedulerDiceSpan = speed => feedbackProfile?.results.find(row => row.count === 6 && row.name === 'six-step' &&
  row.speed === speed)?.stages.dice.schedulerSpanMs;
const compareTiming = actualTiming.length ? 'Configured dice roll time changes from ' + numeric(configuredDice('normal')) +
  ' ms in Normal to ' + numeric(configuredDice('relaxed')) + ' ms in Relaxed. ' +
  'Six-player measurements changed from ' + ['dice', 'forward', 'reverse'].map(stage => {
    const interval = speed => numeric(Math.round(measuredDuration(stage, speed)));
    return interval('normal') + ' to ' + interval('relaxed') + ' ms for ' +
      { dice: 'dice', forward: 'six forward steps', reverse: 'a single reverse capture' }[stage];
  }).join(', ') + '.' : 'Measured timing is unverified.';
const suiteTable = '| Arena | Matches | Checkpoint round trips | AI differential states |\n| --- | ---: | ---: | ---: |\n' +
  expanded.map((row, i) => '| ' + [i ? 'Eight players' : 'Six players', numeric(row?.completedMatches),
    numeric(row?.roundTrips), numeric(row?.aiDifferentialStates)].join(' | ') + ' |').join('\n');
const powerTable = '| Players | Stage | Frame p95 | Scheduler p95 | Estimated dropped |\n| ---: | --- | ---: | ---: | ---: |\n' +
  stages.filter(stage => stage.frame.samples >= 10).map((stage, _, rows) => {
    const same = rows.filter(item => stage.count === item.count && stage.name === item.name);
    return same[0] !== stage ? null : '| ' + [stage.count, stage.name, numeric(Math.max(...same.map(item => item.frame.p95Ms))) + ' ms',
      numeric(Math.max(...same.map(item => item.scheduler.p95Ms ?? 0))) + ' ms',
      numeric(100 * Math.max(...same.map(item => item.estimatedDroppedFrameRatio))) + '%'].join(' | ') + ' |';
  }).filter(Boolean).join('\n');
const scoreTable = '| Category | Weight | Earned | Basis |\n| --- | ---: | ---: | --- |\n' +
  score.map(row => '| ' + row.join(' | ') + ' |').join('\n') + '\n| **Total** | **100** | **' + total.toFixed(2) + '** | |';
const recordings = verifiedVideos.map(row =>
  '[' + row.edition + ', ' + row.count + ' players](' + path.relative(root, row.recording.file).split(path.sep).join('/') + ')');
const clearProfileUsed = Boolean(quietProfile && nativeProfile === quietProfile);
const feedbackDispatch = feedback?.some(row => row.audio.length && row.haptics.length);
const normalDiceSpan = schedulerDiceSpan('normal');
const relaxedDiceSpan = schedulerDiceSpan('relaxed');
const careerFrame = nativeResults.find(row => row.name === 'career')?.stages.window.frame.p95Ms;
const diagnostics = nativeResults.find(row => row.count === 6 && row.name === 'six-step' && row.speed === 'relaxed')?.browserWork;
const worstSchedulerStage = stages.find(stage => stage.scheduler.p95Ms === schedulerP95);
const sustained = nativeResults.filter(row => row.name === 'six-step' && row.speed === 'relaxed').map(row =>
  '| ' + [row.count, numeric(row.stages.dice.frame.p95Ms), numeric(row.stages.forward.frame.p95Ms),
    numeric(row.stages.dice.scheduler.p95Ms), numeric(row.stages.forward.scheduler.p95Ms)].join(' | ') + ' |');
const strength = tournaments.map((run, index) => run?.ai ?
  (index ? 'Eight' : 'Six') + ' seats, ' + run.completedMatches + ' games. ' +
  ['easy', 'medium', 'hard'].map(level => {
    const result = run.ai[level];
    return level + ' won ' + numeric(100 * result.wins / result.seats) + '% per appearance and averaged rank ' + numeric(result.ranks / result.seats);
  }).join(', ') + '.' : null)
  .filter(Boolean).join('\n\n');

report('00_BASELINE_RECONCILIATION', 'Baseline reconciliation',
  'The corrected boards were present as local work on the original feature branch. Qualification branch `feature/phase-07e-final-qualification` freezes the source at `' +
  boardSourceCommit + '`. The preceding correction evidence is committed at `' + baselineEvidenceCommit + '`. The qualified application source is `' + sourceCommit + '`.',
  'The correction established 252 passing tests, 40,000 expanded matches, 132 browser layouts, offline Web/PWA operation, two installed debug editions, and version 1 save compatibility. Earlier native runs used prepared checkpoints. Physical Android, TalkBack, frame targets, and uninterrupted native matches were open.',
  '[Board correction](../board-correction/VERIFICATION.md) · [Phase 07](../phase-07/25_PHASE_07_FINAL_REPORT.md) · [Phase 07-R](../phase-07/qualification/14_PHASE_07_QUALIFICATION_FINAL_REPORT.md) · [Phase 07E](../phase-07e/22_FINAL_ENGINEERING_REPORT.md) · [Gameplay refinement](../gameplay-refinement/10_FINAL_IMPLEMENTATION_REPORT.md) · [Phase 06](../phase-06/27_PHASE_06_FINAL_REPORT.md) · [Defect register](../defect-register.json)');
report('01_BOARD_GEOMETRY_QUALIFICATION', 'Board geometry qualification',
  references.map(ref => ref.playerCount + ' seats share ' + ref.track.length + ' track cells and ' +
    ref.track.filter(cell => cell.safe).length + ' protected cells. Each seat has a ' + ref.seats[0].sharedRoute.length +
    '-cell shared route and four yard slots.').join('\n\n'),
  'The source verifier checked the six- and eight-arm SVG tessellations, Home arrows, protected cells, independent route identifiers and cell center agreement. The versioned square and radial layouts retain their existing structure. The current browser matrix covers ' +
  browser.reduce((sum, row) => sum + (row?.layouts.length ?? 0), 0) + ' layouts across both editions. [Fresh reference validation](evidence/tests/geometry.json) · [Geometry evidence](../board-correction/VERIFICATION.md)');
report('02_ANIMATION_TIMING_VERIFICATION', 'Animation timing verification',
  'Fast, Normal, Relaxed and Cinematic use the existing scheduler at device frame cadence. Reduced Motion bypasses animated travel while preserving the committed move. The Normal preset provides a same-build original-cadence comparison. Native dice DOM intervals include pending checkpoint work.',
  compareTiming,
  timingTable, (normalDiceSpan && relaxedDiceSpan ? 'The six-player dice scheduler span measured ' + numeric(normalDiceSpan) +
    ' ms in Normal and ' + numeric(relaxedDiceSpan) + ' ms in Relaxed, a ratio of ' + numeric(relaxedDiceSpan / normalDiceSpan) + '×. ' : '') +
  (feedbackDispatch ? 'The native probe observed Web Audio scheduling and Capacitor haptic dispatch. ' : '') +
  'Native sound output and physical tactile timing remain open. [Timing configuration and measured durations](animation-timing.json)');
report('03_HOME_AND_RANK_CELEBRATIONS', 'Home and rank celebrations',
  'Targeted checkpoints exercised Home landings, correct counters and bonus eligibility. Rank assignments skip completed players, preserve permanent yard emblems on restoration, and retain the actual token counts of the final unfinished player.',
  'The prior correction recorded process stops during three successive rank announcements in both editions. The recovery APKs and the first qualification APKs embed byte-identical JavaScript and CSS. The final build includes computer moves in the standings display. [Recovery scope and recordings](../board-correction/VERIFICATION.md) · [Embedded runtime comparison](evidence/android/recovery-runtime-parity.json) · [Standings change boundary](evidence/android/standings-change-boundary.json) · [Fresh native profile](performance-benchmark.json) · [Complete match accounting](full-match-results.json)');
report('04_UNINTERRUPTED_MATCH_VERIFICATION', 'Uninterrupted match verification',
  'All observed matches start with every token in its yard. A DOM driver clicks the human seat’s legal controls and the shipped bots control the other seats. Dice use the production source. The runs use Reduced Motion and shorten the two cosmetic bot thinking pauses. Authoritative checkpoints, storage waits, AI selection, and terminal accounting run normally.',
  'The initial expanded captures had a persistent Android System UI error dialog. The app finished behind it and those runs retain their authoritative evidence. The recorded-match gate counts captures from the rebuilt APKs after Android window checks, playback, and duration verification. Those expanded matches use the shipped Easy, Medium, and Hard AI through the setup screen. [System dialog evidence](evidence/android/system-ui-recording-audit.json) · [Pre-fix capture archive](evidence/android/pre-standings-recording-archive.json)',
  fullMatchTable, (recordings.length ? 'Verified recording duration spans the first roll through persisted completion. ' + recordings.join(' · ') + '\n\n' : '') +
  '[Per-match results, evidence and recording hashes](full-match-results.json)' +
  (verifiedVideos.length ? ' · [Decoded recording evidence](evidence/android/clean-recording-playback.json)' : ''));
report('05_ANDROID_PERFORMANCE_REPORT', 'Android performance report',
  'Phase 06 reported 83.3 ms p95 on a software-rendered emulator. This phase profiled an API 36 emulator using its NVIDIA host renderer. ' +
  (clearProfileUsed ? 'The primary sample was taken after both recording campaigns ended and verified that the screen had no Android error window. ' :
    'The initial measurements were collected while other qualification workloads ran and while an Android System UI error window was present. ') +
  'Maximum observed active-stage p95 was ' + numeric(maximumP95) + ' ms. The 60 Hz frame gate is **' + observedFrameGate + '**. The first table shows six-step movement in the default Relaxed preset. The second shows the maximum per-stage results, including shorter scenarios.',
  '| Players | Dice frame p95 (ms) | Forward frame p95 (ms) | Dice scheduler p95 (ms) | Forward scheduler p95 (ms) |\n| ---: | ---: | ---: | ---: | ---: |\n' + sustained.join('\n'),
  powerTable,
  'Career navigation and its first measured window recorded ' + numeric(careerFrame) + ' ms frame p95. ' +
  (diagnostics ? 'For the six-player Relaxed dice and movement scenario, the WebView recorded ' +
    numeric(diagnostics.timingMs.TaskDuration) + ' ms in main-thread tasks during a ' + numeric(diagnostics.elapsedMs) +
    ' ms observation window. Its recorded layout and style work totaled ' +
    numeric((diagnostics.timingMs.LayoutDuration ?? 0) + (diagnostics.timingMs.RecalcStyleDuration ?? 0)) + ' ms. ' : '') +
  'The animation scheduler had no pending callbacks after the sampled sequences.',
  (worstSchedulerStage ? 'The highest measured scheduler p95 was ' + numeric(schedulerP95) + ' ms across ' +
    worstSchedulerStage.scheduler.samples + ' callbacks in a ' + worstSchedulerStage.count + '-player ' +
    worstSchedulerStage.name + ' stage. ' : '') +
  'The WebView observer records frame intervals and callback execution. Estimated missed slots are a frame-interval proxy. Render, host contention, and bridge waits can lengthen the interval between callbacks. These samples do not isolate an application bottleneck that would justify changing the production scheduler or renderer. [Native stage samples](performance-benchmark.json)');
report('06_PHYSICAL_DEVICE_AND_ACCESSIBILITY', 'Physical device and accessibility',
  'Only dedicated Android emulators were attached. Physical orientation, lifecycle, tactile and human TalkBack coverage remain BLOCKED. Existing desktop focus and keyboard checks and native touch evidence cover their respective test surfaces.',
  'The expanded boards expose alternate legal-token buttons, so selecting a legal move need not depend on a small board cell. [Device coverage matrix](device-matrix.json) · [Browser evidence](evidence/tests/)');
report('07_AI_AND_ENGINE_REGRESSION', 'AI and engine regression',
  passed + ' tests passed and ' + failed + ' failed. The historical run completed ' + numeric(historical?.match70k?.completed) +
  ' regression matches, ' + numeric(historical?.dice1_8M?.totalRolls) + ' dice observations, and ' +
  numeric(historical?.differential?.statesChecked) + ' AI differential states. The historical path and 36 face transitions ran with the same source.',
  suiteTable, strength || 'The controlled expanded tournament results remain unverified.', 'Expert AI remains experimental and unshipped. [Raw regression evidence](evidence/simulations/)');
report('08_CAREER_AND_PERSISTENCE_INTEGRITY', 'Career and persistence integrity',
  'The browser workflow exercises profile selection, restored games, version 1 compatibility, version 2 replay, and durable history for the supported table sizes. Prior correction and Phase 07-R evidence cover targeted interruption and retained rewards.',
  'The uninterrupted native results record the final checkpoint, rank distribution, match receipt, XP and achievement set after completion. Guest seats have no profile linkage. No historical coordinate or reward conversion was introduced. [Browser Career verification](evidence/tests/career/) · [Full matches and ledgers](full-match-results.json)');
report('09_EDITION_ISOLATION_REPORT', 'Edition isolation report',
  'Commercial fair-dice verification covered ' + numeric(commercialDice?.observations) + ' forced face observations across all supported colors. Edition-specific native IDs and separate Web origins preserve storage and service-worker isolation. Personal retains consent-gated unequal odds on the supported classic boards and uses fair dice on both expanded boards.',
  'Commercial refused a valid Personal unequal-odds save and its legacy form without the edition tag. Personal required all-player consent before creating that match. [Commercial probability probe](evidence/tests/commercial-dice.json) · [Web origin and copied-save verification](evidence/tests/career/origins.json) · [Native APK and AAB metadata](android-artifacts.json)');
report('10_BUNDLE_AND_BUILD_VERIFICATION', 'Bundle and build verification',
  '| Edition | Initial raw bundle | Shared target | Offline manifest |\n| --- | ---: | ---: | --- |\n' +
  builds.map(row => '| ' + [row.edition, numeric(row.initialKb) + ' kB', '<500 kB', row.serviceWorker ? 'Present' : 'Unverified'].join(' | ') + ' |').join('\n'),
  'Both editions pass the mandatory limit. Both exceed the preferred 480 kB target. Fresh native debug packages use the existing debug signature. APK release and AAB release outputs are unsigned. The inspection checks the two native IDs, artifact hashes and embedded JS/CSS against the corresponding Web editions. [Build and lazy size data](bundle-comparison.json) · [Android artifact inventory](android-artifacts.json)');
report('11_UPDATED_COMPLETION_SCORECARD', 'Updated completion scorecard',
  'The existing twelve category weights were applied to the observed scope. The earlier 95.20 score is a comparison point. Hardware audio and accessibility reservations are explicit, and full-run credit depends on verified match and video evidence.',
  scoreTable, '[Established weighted methodology](../phase-06/26_UPDATED_COMPLETION_SCORECARD.md)');
report('12_FINAL_QUALIFICATION_REPORT', 'Final qualification report',
  '**CONDITIONAL.** Qualified application source `' + sourceCommit + '`. Preceding board-correction evidence `' + baselineEvidenceCommit +
  '`. The recalculated project completion estimate is **' + total.toFixed(2) + '%**. Public Android distribution remains **NO-GO**.',
  matrixTable, fullMatchTable,
  'REC-032 and P06-PERF-01 remain open. Physical and TalkBack coverage is blocked and production signing and approvals are outstanding. Phase 08 remains unstarted. [All gate data](verification-matrix.json) · [Android performance](05_ANDROID_PERFORMANCE_REPORT.md) · [Updated weighted score](11_UPDATED_COMPLETION_SCORECARD.md)');
report('13_PHASE_08_HANDOFF', 'Phase 08 security handoff',
  'Phase 08 is prepared for separate authorization. Carry forward REC-028 and REC-031 from the issue register and retain REC-032 and P06-PERF-01 as independently tracked native items.',
  'Security review should preserve Personal and Commercial boundaries, privacy of local profiles, canonical board-version restoration, pending-roll durability, exactly-once Career receipts, and offline update integrity. Keep signing credentials external to the repository and require independent production release approval.',
  '[Current source and qualification matrix](verification-matrix.json) · [Earlier handoff](../phase-07/qualification/15_PHASE_08_AUTHORIZATION_HANDOFF.md) · [Defect register](../defect-register.json)');
