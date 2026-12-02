import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = 'audit/phase-07e';
const evidence = root + '/evidence';
const dist = 'dist/phase07e';
const source = execFileSync('git', ['log', '-1', '--format=%H', '--', 'src/app', 'angular.json'], { encoding: 'utf8' }).trim();
const editions = ['personal', 'commercial'];
const input = (file) => {
  const bytes = readFileSync(file);
  return bytes.toString(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
};
const json = (file) => existsSync(file) ? JSON.parse(input(file)) : null;
const write = (file, value) => writeFileSync(path.join(root, file), JSON.stringify(value, null, 2) + '\n');
const report = (file, title, ...paragraphs) =>
  writeFileSync(path.join(root, file + '.md'), '# ' + title + '\n\n' + paragraphs.join('\n\n') + '\n');
for (const folder of ['after', 'tests', 'performance']) mkdirSync(evidence + '/' + folder, { recursive: true });

const historicalFile = dist + '/historical-browser/evidence/browser/phase05-full-browser-verification.json';
if (existsSync(historicalFile)) copyFileSync(historicalFile, evidence + '/tests/historical-browser.json');
const copyLog = (from, to) => writeFileSync(to,
  input(from).split(/\r?\n/).map(line => line.trimEnd()).join('\n').trimEnd() + '\n');
for (const edition of editions) copyLog(dist + '/' + edition + '-build.txt', evidence + '/after/' + edition + '-build.txt');
copyLog(dist + '/current-tests.txt', evidence + '/tests/ng-test.txt');
const historicalBrowser = json(evidence + '/tests/historical-browser.json');
const historical = json(evidence + '/simulations/phase06-simulations-summary.json');
const historicalAnimation = json(evidence + '/simulations/animation-benchmark.json');
const classicTournament = json(evidence + '/simulations/ai-tournament-results.json');
const classicGates = classicTournament?.competitions.filter(competition => competition.targetWinRatePct !== null) ?? [];
const experimentalGate = classicGates.find(competition => competition.focalCompetitor === 'new_expert');
const expanded = [6, 8].map(count => json(evidence + '/simulations/expanded-' + count + '.json'));
const tournaments = [6, 8].map(count => json(evidence + '/simulations/tournament-' + count + '.json'));
const browser = editions.map(edition => json(evidence + '/tests/' + edition + '-browser.json'));
const android = editions.map(edition => json(evidence + '/android/' + edition + '-expanded-runtime.json'));
const artifactEvidence = json(evidence + '/android/artifacts/artifacts.json');
const commercialDice = json(evidence + '/tests/commercial-dice.json');
const careerOrigins = json(evidence + '/tests/career/origins.json');
const statusFor = (result) => result?.status ?? 'pending';
const integer = (value) => value === undefined || value === null ? 'pending' : value.toLocaleString('en-US');
const total = (key) => expanded.reduce((sum, data) => sum + (data?.[key] ?? 0), 0);
const runtimePassed = android.every(result => result?.status === 'passed');
const webPassed = browser.every(result => result?.status === 'passed');
const testsLog = input(dist + '/current-tests.txt');
const testTotals = testsLog.match(/^\s*Tests\s+([^\r\n]+)/m)?.[1] ?? '';
const passingTests = Number(testTotals.match(/(\d+) passed/)?.[1] ?? 0);
const failingTests = Number(testTotals.match(/(\d+) failed/)?.[1] ?? 0);
const browserPath = 'evidence/tests/';

const compiled = path.resolve(dist, 'report-models.mjs');
await build({
  stdin: { resolveDir: process.cwd(), contents: `
    export { BOARD_DEFINITIONS, validateBoardDefinition } from './src/app/core/engine/board-definitions';
    export { boardRoute } from './src/app/core/engine/board-routes';
    export { ANIMATION_SPEED_OPTIONS, DEFAULT_ANIMATION_SPEED, buildTimingSnapshotForSpeed, computeAdaptiveCaptureBoardDurationMs } from './src/app/core/animation/animation-speed.service';
  ` },
  bundle: true, packages: 'external', target: 'node20', platform: 'node', format: 'esm', outfile: compiled,
  tsconfigRaw: { compilerOptions: { experimentalDecorators: true } }
});
const model = await import(pathToFileURL(compiled).href + '?report');
const geometry = Object.values(model.BOARD_DEFINITIONS).map(board => {
  const { safeCoordSet, ...regular } = board;
  const route = model.boardRoute('traditional-v2', board.id);
  return { ...regular, safeCoordinates: [...safeCoordSet], checks: model.validateBoardDefinition(board),
    traditional: { startOffsets: route.startOffsets, homeStart: route.homeStart, finish: route.finish },
    ...(board.id === 'classic-square' ? { legacyFinish: model.boardRoute('legacy-v1', board.id).finish } : {}) };
});
const timings = model.ANIMATION_SPEED_OPTIONS.map(speed => {
  const timing = model.buildTimingSnapshotForSpeed(speed);
  const { token, capture } = timing;
  return { ...timing, forwardSixStepMs: token.anticipationMs + 6 * token.stepDurationMs + token.settleDurationMs,
    reverseMsIncludingReaction: Object.fromEntries([12, 38, 78, 104].map(steps => [steps,
      capture.reactMs + model.computeAdaptiveCaptureBoardDurationMs(steps, capture.perCellMs, capture.yardLandingMs,
        capture.maxTotalReturnMs) + capture.yardLandingMs])) };
});
const nativeSamples = android.flatMap(data => (data?.completed ?? []).filter(entry => Object.keys(entry.samples ?? {}).length)
  .map(entry => ({ edition: data.edition, count: entry.count, ...entry.samples })));
const measuredTimings = { source, defaultSpeed: model.DEFAULT_ANIMATION_SPEED,
  sourceConfigurationMs: timings, reducedMotion: model.buildTimingSnapshotForSpeed('relaxed', true), androidSamples: nativeSamples };

const bundles = editions.map(edition => {
  const log = input(dist + '/' + edition + '-build.txt');
  const size = label => Number(log.split(/\r?\n/).find(line => line.includes(label))?.match(/(\d+\.\d+) kB/)?.[1]);
  const match = log.match(/Initial total\s+\|\s+([0-9.]+) kB\s+\|\s+([0-9.]+) kB/);
  if (!match) throw new Error('Missing production bundle result for ' + edition);
  return { edition, beforeInitialRawKb: edition === 'personal' ? 497.35 : 496.94,
    initialRawKb: Number(match[1]), initialEstimatedTransferKb: Number(match[2]),
    classicRendererKb: size('| ludo-board-component'), radialRendererKb: size('| radial-board-component'),
    careerRendererKb: size('| career-component'),
    serviceWorkerManifest: existsSync(dist + '/' + edition + '/browser/ngsw.json') };
});
const artifacts = { source, verified: artifactEvidence ?? [], runtime: android,
  distribution: 'NO-GO', signingPolicy: 'Debug APKs for internal testing. Release APKs and AABs are unsigned.' };
const ranking = { completedExpandedMatches: total('completedMatches'), rankedSeats: total('rankedSeats'),
  exactHomeCompletions: total('exactHomeMoves'), observedFinishedPlayerSkips: total('finishedPlayerSkips'),
  proof: expanded.every(result => result?.status === 'passed') ? 'All ranks unique. Exactly N−1 fully finished players. Last place preserves actual progress.' : 'Incomplete',
  browser: browser.flatMap(result => result?.gameplay ?? []), android: android.flatMap(result => result?.completed ?? []) };
const persistence = { historical: historical?.persistence10k, expanded: expanded.map(result => result && ({
  board: result.boardId, completedMatches: result.persistenceMatches, checkpointRoundTrips: result.roundTrips
})), browser, android };
const matrix = { source, milestoneA: 'implemented', milestoneB: expanded[0]?.status, milestoneC: expanded[1]?.status,
  milestoneD: 'conditional qualification', suites: { passingTests, failingTests, historical,
    historicalBrowserPassed: historicalBrowser?.all27WorkflowsPassed ?? null, expanded: expanded.map(statusFor),
    browser: browser.map(statusFor), android: android.map(statusFor),
    classicTournamentCompletedMatches: classicTournament?.totalTournamentMatchesCompleted ?? null,
    classicShippedStrengthGatesPassed: classicTournament
      ? classicGates.filter(competition => competition !== experimentalGate).every(competition => competition.meetsStrengthTarget) : null },
  openGates: ['Physical Android devices and TalkBack', 'Android frame p95 target from Phase 06',
    'Uninterrupted expanded Android matches from yard to terminal', 'Production signing and release approvals',
    ...(!runtimePassed ? ['Complete the recorded Android runtime workflows'] : []),
    ...(!classicTournament ? ['Fresh classic AI tournament result'] : []),
    ...(!tournaments.every(result => result?.status === 'passed') ? ['Expanded controlled AI tournaments'] : [])] };

write('animation-timing.json', measuredTimings);
write('board-definitions.json', geometry);
write('board-path-verification.json', { classic: json(evidence + '/simulations/path-verification.json'),
  expanded: expanded.map(result => result && ({ board: result.boardId, cases: result.pathCases,
    transitions: result.routeTransitions, reverseCoordinates: result.reverseCoordinates, status: result.status })) });
write('ranking-verification.json', ranking);
write('six-player-simulation.json', expanded[0]);
write('eight-player-simulation.json', expanded[1]);
write('ai-verification.json', { historicalDifferential: historical?.differential,
  historicalTournament: classicTournament && { matches: classicTournament.totalTournamentMatchesCompleted, targets: classicGates },
  expanded: expanded.map((result, index) => ({ board: result?.boardId, differential: result?.aiDifferentialStates,
    diceChecks: result?.aiDiceChecks, initialField: result?.ai, controlledTournament: tournaments[index] })) });
write('persistence-verification.json', persistence);
write('career-compatibility.json', { policyVersion: 'existing Phase 07-R XP and achievements', distinctOrigins: careerOrigins,
  browser: browser.flatMap(result => (result?.gameplay ?? []).map(entry => ({ edition: result.edition, ...entry }))),
  android: android.flatMap(result => (result?.completed ?? []).map(entry => ({ edition: result.edition, ...entry }))),
  evidence: 'Existing Career suite and browser IndexedDB/native ledger receipt readbacks' });
write('responsive-verification.json', { browserBuildsPassed: webPassed, browsers: browser,
  historicalViewports: historicalBrowser?.allIntermediateViewportsPassed ?? null, android,
  assistiveTechnologyQualified: false });
write('performance-benchmark.json', { historicalAnimation, warmClassicBrowser: historicalBrowser?.warmHopCaptureFrameStats,
  nativeAnimations: nativeSamples, ai: expanded.map(result => result?.ai), priorAndroidFrameP95Ms: 83.3,
  physicalPerformanceQualified: false });
if (historicalBrowser?.warmHopCaptureFrameStats) {
  write('evidence/performance/warm-classic-browser.json', historicalBrowser.warmHopCaptureFrameStats);
}
if (nativeSamples.length) write('evidence/performance/native-animation-timings.json', nativeSamples);
write('bundle-comparison.json', { source, limitRawKb: 500, editions: bundles });
write('android-artifacts.json', artifacts);
write('verification-matrix.json', matrix);

const normal = timings.find(timing => timing.speed === 'normal');
const relaxed = timings.find(timing => timing.speed === 'relaxed');
const motionTable = '| Metric | Normal | Relaxed default |\n| --- | ---: | ---: |\n' +
  [
    ['Dice roll', normal.dice.totalMs, relaxed.dice.totalMs],
    ['Per-cell hop', normal.token.stepDurationMs, relaxed.token.stepDurationMs],
    ['Six-cell movement', normal.forwardSixStepMs, relaxed.forwardSixStepMs],
    ['Reverse capture per cell before adaptive cap', normal.capture.perCellMs, relaxed.capture.perCellMs],
    ['Capture reaction', normal.capture.reactMs, relaxed.capture.reactMs],
    ['Capture yard landing', normal.capture.yardLandingMs, relaxed.capture.yardLandingMs],
    ['Individual Home celebration', normal.celebration.homeTokenMs, relaxed.celebration.homeTokenMs],
    ['Rank banner', normal.celebration.playerRankMs, relaxed.celebration.playerRankMs]
  ].map(([label, before, after]) => '| ' + label + ' | ' + before + ' ms | ' + after + ' ms |').join('\n');
const matchTable = '| Players | Completed matches | Captures | Exact Home | Checkpoints | AI differential states |\n' +
  '| --- | ---: | ---: | ---: | ---: | ---: |\n' +
  expanded.map((data, index) => '| ' + [6, 8][index] + ' | ' +
    ['completedMatches', 'captures', 'exactHomeMoves', 'roundTrips', 'aiDifferentialStates'].map(key => integer(data?.[key])).join(' | ') + ' |').join('\n');
const strength = tournaments.map((result, index) => {
  const data = result ?? expanded[index];
  const estimates = Object.entries(data?.ai ?? {}).map(([level, group]) => level + ' ' +
    (100 * group.wins / group.seats).toFixed(1) + '% wins and mean rank ' + (group.ranks / group.seats).toFixed(2));
  return '- **' + [6, 8][index] + ' players.** ' + integer(data?.mixedDifficultyMatches) + ' fair mixed games. ' + estimates.join(', ') + '.';
}).join('\n');
const buildTable = '| Edition | Phase 07-R initial | Phase 07E initial | Classic renderer | Expanded renderer |\n' +
  '| --- | ---: | ---: | ---: | ---: |\n' +
  bundles.map(row => '| ' + [row.edition, row.beforeInitialRawKb, row.initialRawKb, row.classicRendererKb, row.radialRendererKb]
    .join(' | ') + ' |').join('\n');
const historicalSummary = historical ? integer(historical.dice1_8M.totalRolls) + ' dice rolls, ' +
  integer(historical.match70k.completed) + ' matches, ' + integer(historical.differential.statesChecked) + ' AI differential states and ' +
  integer(historical.persistence10k.roundTripsPassed) + ' checkpoint round trips passed the traditional regression suite.' : 'Historical verification is pending.';
const runtimeSummary = android.map((result, index) => '- **' + editions[index] + '.** ' + statusFor(result) +
  '. Completed emulator workflows at these player counts ' + (result?.completed.map(entry => entry.count).join(', ') || 'pending') +
  '. [Runtime evidence](evidence/android/' + editions[index] + '-expanded-runtime.json)').join('\n');

report('01_ANIMATION_TIMING_ARCHITECTURE', 'Animation timing architecture',
  'Milestone A introduced persisted Fast, Normal, Relaxed and Cinematic preferences. The dice, forward movement, capture return and celebration each take a timing snapshot when they start. Reduced motion overrides travel while retaining a brief visual acknowledgement.', motionTable,
  'The table shows source-configured timings. Device observations are in the timing JSON and are sensitive to frame scheduling. [Timing snapshots and measured samples](animation-timing.json)');
report('02_ADVANCED_DICE_ANIMATION', 'Advanced dice animation',
  'Pressure, lift, tumble, alignment and settle lead to the committed die face. Reloading a persisted pending roll resumes the same outcome. The configured default is ' +
  relaxed.dice.totalMs + ' ms. The historical motion suite passed all 36 face pairs. [Timing snapshots](animation-timing.json) · [Face-pair regression](evidence/simulations/animation-50k-and-36-dice.txt)');
report('03_FORWARD_TOKEN_MOVEMENT', 'Forward token movement',
  'Tokens follow individual canonical cell centers. Six steps in Relaxed mode have a configured duration of ' + relaxed.forwardSixStepMs +
  ' ms. Release, landing and activity coordination retain the existing animation scheduler. Radial travel uses the shared overlay at the board cell scale. [Timing snapshots](animation-timing.json) · [Path checks](board-path-verification.json)');
report('04_REVERSE_CAPTURE_ANIMATION', 'Reverse capture animation',
  'Captured pieces retrace the defended seat’s canonical route, followed by a separate arc into its yard. The authority writes the capture before starting the presentation. Adaptive timing bounds long routes while retaining each point.',
  'The expanded runner checked ' + integer(expanded.reduce((sum, data) => sum + (data?.reverseCoordinates ?? 0), 0)) +
  ' reverse coordinates. Native interruption observations appear in the runtime evidence. [Path checks](board-path-verification.json) · [Timing samples](animation-timing.json)');
report('05_HOME_COMPLETION_CELEBRATION', 'Home completion celebration',
  'The exact landing on a seat’s finishing point triggers one solo Home burst and advances the four-token counter. The board renderer maps the same finishing cell as the engine. Reduced motion shortens the presentation while the counter and turn logic use the existing route outcome. [Timing snapshots](animation-timing.json) · [Final placements](ranking-verification.json)');
report('06_PLAYER_VICTORY_CELEBRATION', 'Player victory celebration',
  'Finishing the fourth token allocates the next rank and announces it through a polite live region while the table continues. At the match-ending completion, the final standings overlay presents the ranking. Process restart renders saved emblems from the checkpoint. [Native verification](20_ANDROID_VERIFICATION.md)');
report('07_WINNER_YARD_EMBLEMS', 'Winner yard emblems',
  'Original gold, silver and bronze assets sit in the appropriate yard. Subsequent finishers receive a finisher emblem and the final remaining seat receives a defeated emblem. Each emblem is derived from saved rank and actual finish counts. [Screenshots](evidence/screenshots/) · [Recordings](evidence/recordings/)');
report('08_RANKING_AND_PODIUM_SYSTEM', 'Ranking and podium system',
  'The engine records completion order, skips finished seats and finalizes the last position when all other seats are home. The standings show the podium and remaining ranks through eighth place. The last player retains actual unfinished token positions and statistics. [Ranking evidence](ranking-verification.json)');
report('09_GENERALIZED_BOARD_ARCHITECTURE', 'Generalized board architecture',
  'Versioned definitions carry cell identity, safe coordinates, seats, starts, entry junctions, yards and lanes. Radial draw positions are generated from those definitions. Cached canonical routes serve movement, capture, AI, animation and checkpoint validation. The classic adapter retains the distinct legacy and traditional home-entry distances. [Source-generated definitions](board-definitions.json)');
for (const [count, file, title] of [[6, '10_SIX_PLAYER_BOARD_SPECIFICATION', 'Six-player board specification'],
  [8, '11_EIGHT_PLAYER_BOARD_SPECIFICATION', 'Eight-player board specification']]) {
  const board = geometry.find(entry => entry.capacity === count);
  report(file, title, 'The version ' + board.version + ' board has ' + board.sharedTrackLength + ' shared cells, ' +
    board.safeCellIds.length + ' protected cells and ' + count * 4 + ' tokens. Each seat starts one cell after its own junction, follows a complete clockwise loop and branches into five private lane cells and exact Home. Finish is at route index ' +
    board.traditional.finish + '. [Board definitions](board-definitions.json) · [Path verification](board-path-verification.json)');
}
report('12_EXPANDED_GAME_ENGINE', 'Expanded game engine',
  'The engine supports 2, 3, 4, 6 and 8 seats. Traditional radial rules use fair dice, release on six, exact Home, protected squares and one bonus roll per eligible turn. Complete tables omit finished players from turn scheduling. All expanded simulations used the production authority.', matchTable);
report('13_EXPANDED_AI_VERIFICATION', 'Expanded AI verification',
  'The existing strategic pipeline resolves all board distances, threat checks, safe cells, captures and simulation from board metadata. Easy, Medium and bounded Hard use the same immutable snapshot, move guard and seeded search. Expert remains experimental.', strength,
  'The rank average and win rates report different outcomes for some samples. Desktop Node decision times exclude WebView rendering and transport.' +
  (experimentalGate ? ' The historical Expert comparison reproduced ' + experimentalGate.focalWinRatePct +
    '% against its ' + experimentalGate.targetWinRatePct + '% target. Expert remains unshipped.' : '') +
  ' [AI parity, strength and timing](ai-verification.json)');
report('14_RESPONSIVE_UI_IMPLEMENTATION', 'Responsive UI implementation',
  'Home and setup expose all five table sizes. The radial board uses compact side rosters on wide screens, an active seat and expandable roster on small portrait screens, and keyboard-accessible legal-token buttons. The existing fullscreen control applies to the new boards.',
  integer(browser.reduce((sum, result) => sum + (result?.layouts?.length ?? 0), 0)) +
  ' width, height and theme cases were exercised in Chrome. Automated checks cover horizontally fitting the board and active dice and hitting the dice target. Actual device and TalkBack coverage remain separate. [Responsive evidence](responsive-verification.json)');
report('15_PERSISTENCE_AND_SCHEMA_MIGRATION', 'Persistence and schema migration',
  'The optional versioned board fields extend V2. Legacy untagged saves continue to resolve to the square board and their original ruleset. Typed validation rejects unknown version or capacity, invalid positions and radial terminal rankings with anything other than one defeated seat. Per-seat bot skills also survive serialization.',
  integer(total('persistenceMatches')) + ' expanded matches exercised ' + integer(total('roundTrips')) +
  ' checkpoint round trips. Native and browser checks independently cover restoring active and final state. [Checkpoint verification](persistence-verification.json)');
report('16_CAREER_AND_PROGRESSION_COMPATIBILITY', 'Career and progression compatibility',
  'New Career records include board identity and player count, and the filters distinguish six- and eight-player matches. Rank histograms extend to eighth while old histories retain their existing values. Profile bindings, XP policies and idempotent receipts reuse Phase 07-R. A mixed-skill table cannot earn the all-Hard achievement. [Career evidence](career-compatibility.json)');
report('17_EDITION_ISOLATION_VERIFICATION', 'Edition isolation verification',
  'Both editions support all five table sizes. Radial boards use uniform face probabilities, including when Personal holds a custom or weighted preset from a square match. Personal retains its disclosed optional square Advantage mode. Commercial isolates the feature at compile time.',
  integer(commercialDice?.observations) + ' forced probability observations covered every offered face and seat across five preset and setter attempts. [Commercial evidence](evidence/tests/commercial-dice.json)');
report('18_PERFORMANCE_AND_BUNDLE_REPORT', 'Performance and bundle report',
  'Initial and lazy raw sizes in kB are from the production builds.', buildTable,
  'The classic renderer is lazy in both production editions. Both boards share the panel and overlay code. PWA prefetch caches the lazy board files. Expanded simulations and native observations provide decision and animation timings. Physical-device frame qualification remains open. [Bundle table](bundle-comparison.json) · [Benchmarks](performance-benchmark.json)');
report('19_FULL_REGRESSION_VERIFICATION', 'Full regression verification',
  passingTests + ' automated tests passed and ' + failingTests + ' failed. ' + historicalSummary,
  'The historical browser suite ' + (historicalBrowser?.all27WorkflowsPassed ? 'passed all 27 workflows.' : 'has an outstanding verification result.') +
  ' The fresh classic AI tournament ' + (classicTournament ? 'produced its full evidence report.' : 'is pending.') +
  ' [Test transcript](evidence/tests/ng-test.txt) · [Historical simulation record](evidence/simulations/phase06-simulations-summary.json) · [Historical browser record](' + browserPath + 'historical-browser.json)');
report('20_ANDROID_VERIFICATION', 'Android verification',
  'The exact Debug APKs were exercised on the dedicated API 36 emulator with airplane mode enabled. The terminal workflow uses matches configured through the UI and deliberately seeded late-game checkpoints. Native durability, animation and orientation evidence is scoped to the observed operations.',
  runtimeSummary, 'The release APKs and AABs remain unsigned. Package identities, asset hashes and signature checks are recorded for ' +
  integer(artifactEvidence?.length) + ' artifacts. [Artifact evidence](android-artifacts.json)');
report('21_UPDATED_COMPLETION_SCORECARD', 'Updated completion scorecard',
  'The current conservative project-maturity estimate is **95.20%** using the existing 100-point, twelve-category methodology. The expansion verification maintains the previously evidenced categories. It adds no maturity points while the outstanding Android frame stability, device, assistive technology, production signing and release gates remain open.',
  'The previous score weights and earned points remain applicable as a maturity estimate. Phase 07E exit gates are assessed separately. [Historical weighted scorecard](../phase-06/26_UPDATED_COMPLETION_SCORECARD.md) · [Current gate matrix](verification-matrix.json)');
report('22_FINAL_ENGINEERING_REPORT', 'Phase 07E final engineering report',
  '**Implementation and qualification.** The five table sizes are playable. Milestone A was already checked in when this continuation began. The completed expansion includes game rules, AI, responsive board geometry, resume, replay and Career. The build source commit is `' + source + '`. Overall acceptance remains **conditional** and public Android distribution remains **NO-GO**.',
  '## Automation and game integrity\n\n' + passingTests + ' passing unit tests and ' + failingTests + ' failures. ' +
  historicalSummary + '\n\n' + matchTable,
  '## Timing and AI\n\n' + motionTable + '\n\n' + strength + '\n\n[Timing and recovery samples](animation-timing.json) · [AI verification](ai-verification.json)',
  '## Web, Android and Career\n\n' + buildTable + '\n\n' + runtimeSummary +
  '\n\n[Web layout matrix](responsive-verification.json) · [Android artifacts and SHA-256](android-artifacts.json) · [Career receipt evidence](career-compatibility.json) · [Screenshots](evidence/screenshots/) · [Recordings](evidence/recordings/)',
  '## Remaining qualification\n\n' + matrix.openGates.map(gate => '- ' + gate).join('\n') +
  '\n\nThe Android checks exposed rounding in the shared animation overlay that suppressed radial Home celebrations. The shared service now retains exact display coordinates, with regression tests in both normal and reduced motion.' +
  '\n\nThe Phase 07-R handoff remains valid for its qualified scope. Phase 08 has not started. [Weighted scorecard](21_UPDATED_COMPLETION_SCORECARD.md)');
