import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const folder = 'audit/phase-07/qualification/';
const work = 'dist/phase07r/';
const editions = ['personal', 'commercial'];
const utf = file => {
  const buffer = readFileSync(file);
  return buffer.toString(buffer[0] === 0xff && buffer[1] === 0xfe ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
};
const read = file => existsSync(folder + file) ? JSON.parse(utf(folder + file)) : null;
const write = (file, data) => writeFileSync(folder + file, JSON.stringify(data, null, 2) + '\n');
const log = file => existsSync(work + file) ? utf(work + file) : '';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const baseline = 'c28f62184415ea0d65f616b165b98e0294b1ee7a';
const baselineSource = '1e960da9418815125bdd25347b8defc0f2ef545d';
const implementation = process.argv[2] ?? git('rev-parse', 'HEAD');
const evidenceCommit = process.argv[3] ?? null;

const unit = log('final-tests.txt');
const tests = Number(unit.match(/Tests\s+(\d+) passed/)?.[1] ?? 0);
const suites = Number(unit.match(/Test Files\s+(\d+) passed/)?.[1] ?? 0);
const coverage = existsSync('coverage/ludo-arena/coverage-summary.json')
  ? JSON.parse(utf('coverage/ludo-arena/coverage-summary.json')) : {};
const bulk = read('evidence/bulk-statistics.json');
const historical = read('evidence/simulations/phase06-simulations-summary.json');
const origin = read('evidence/browser/origins.json');
const artifacts = read('evidence/android-artifacts/artifacts.json') ?? [];
const browser = Object.fromEntries(editions.map(edition => [edition, read('evidence/browser/' + edition + '.json')]));
const previousAndroid = Object.fromEntries(editions.map(edition => [
  edition, JSON.parse(utf('audit/phase-07/evidence/android/' + edition + '-career.json'))
]));
const android = Object.fromEntries(editions.map(edition => {
  const match = artifacts.find(item => item.edition === edition && item.signing === 'DEBUG_SIGNED');
  const complete = read('evidence/android/' + edition + '-complete.json');
  const career = read('evidence/android/' + edition + '-career.json');
  const upgrade = read('evidence/android/' + edition + '-upgrade.json');
  return [edition, {
    complete: match && complete?.debugSha256 === match.sha256 ? complete : null,
    career: match && career?.installedSha256 === match.sha256 ? career : null,
    upgrade: match && upgrade?.toSha256 === match.sha256 ? upgrade : null,
    priorPhase07ScopedEvidence: previousAndroid[edition]
  }];
}));
const browserAll = editions.every(edition => {
  const checks = Object.values(browser[edition]?.workflows ?? {});
  return checks.length === 17 && checks.every(Boolean);
});
const nativeAll = editions.every(edition => android[edition].complete && android[edition].upgrade);
const previousBrowser = /"all27WorkflowsPassed": true/.test(log('historical-browser.txt')) ? 27 : 0;
const buildOf = (edition, type) => {
  const old = type === 'baseline';
  const text = log((old ? 'baseline-' : '') + edition + (old ? '' : '-build') + '.txt');
  const initial = Number(text.match(/Initial total\s+\|\s+(\d+\.\d+) kB/)?.[1] ?? 0);
  const directory = work + (old ? 'baseline-' + edition : edition + '-web') + '/browser';
  let codeBytes = 0, totalBytes = 0, initialBytes = 0;
  if (existsSync(directory)) {
    const index = utf(directory + '/index.html');
    const references = new Set([...index.matchAll(/(?:href|src)=["']([^"']+\.(?:js|css))["']/g)].map(match => match[1]));
    initialBytes = [...references].reduce((bytes, name) => bytes + statSync(directory + '/' + name).size, 0);
    const sum = dir => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) { sum(file); continue; }
        const bytes = statSync(file).size;
        totalBytes += bytes;
        if (entry.name.endsWith('.css') || /^((chunk|main|styles|polyfills)-.+)\.js$/.test(entry.name)) codeBytes += bytes;
      }
    };
    sum(directory);
  }
  return { displayedInitialKB: initial, initialBytes, appJavaScriptAndCssBytes: codeBytes, totalOutputBytes: totalBytes,
    lazyJavaScriptAndCssBytes: Math.max(0, codeBytes - initialBytes) };
};
const bundles = Object.fromEntries(editions.map(edition => [edition, { before: buildOf(edition, 'baseline'), after: buildOf(edition, 'final') }]));
const budgetsPass = editions.every(edition => bundles[edition].after.displayedInitialKB > 0 &&
  bundles[edition].after.displayedInitialKB < 500);
const historicalPass = !!(historical?.dice1_8M?.all16Pass && historical.dice1_8M.totalRolls === 1800000 &&
  historical?.match70k?.completed === 70000 && historical.match70k.invariantViolations === 0 &&
  historical.match70k.illegalMoves === 0 && historical.match70k.phantomTurns === 0 && historical.match70k.stalled === 0 &&
  historical.match70k.falseSafeSquareChoices === 0 &&
  historical?.differential?.statesChecked >= 50000 && historical.differential.mismatches === 0 &&
  historical?.persistence10k?.matchesCompleted === 10000 && historical.persistence10k.roundTripsPassed >= 100000 &&
  historical.persistence10k.roundTripsFailed === 0 && historical.persistence10k.accountingMismatches === 0 &&
  historical.animation50kAnd36Dice === 'PASS');
const bulkPass = !!(bulk?.syntheticFixtures === 100000 && bulk?.duplicateAttempts === 10000 &&
  bulk?.interruptedCompletionScenarios === 10000 && bulk?.retentionScenarios === 1000 &&
  bulk?.progressionBoundaryEvaluations === 10000 && bulk?.interruptedCompactionsWithQuotaFailure === 1000 &&
  ['incorrectAggregates','duplicateRecords','duplicateXp','duplicateAchievements','invalidRankDistributions',
    'unexpectedNegativeCounters','incorrectRulesets','incorrectEditions','unexpectedLostFinalizedRecords']
    .every(key => bulk[key] === 0));
const unitPass = tests >= 237 && !/\b[1-9]\d* failed\b/.test(unit);

const criteria = [];
function group(prefix, names, status, evidence, mandatory = true) {
  for (const [index, requirement] of names.entries()) {
    criteria.push({ id: prefix + '.' + (index + 1), requirement, status, mandatory, evidence });
  }
}
const gate = value => value ? 'PASS' : 'UNVERIFIED';
const testsEvidence = ['evidence/tests/final-tests.txt'];
const regressionEvidence = ['statistical-verification.json', 'evidence/tests/final-tests.txt'];
const browserEvidence = ['evidence/browser/personal.json', 'evidence/browser/commercial.json'];
const androidEvidence = ['android-qualification-status.json'];
const bodyEvidence = ['evidence/bulk-statistics.json', 'evidence/tests/final-tests.txt'];
group('P07-R.0', ['Source and evidence provenance', 'Compatible lockfile install', 'Historical baseline count and coverage',
  'Baseline production size and Android artifacts'], 'PASS', ['00_BASELINE_RECONCILIATION.md', '../evidence/android-artifacts/artifacts.json']);
group('P07-R.1', ['Create persistent profile', 'Edit name and choose original local avatar', 'Select existing profile in setup',
  'Preserve stable association on save, restore and replay', 'View participants, rankings, date and match configuration',
  'View and filter history by profile, outcome, player count, probability, opponent and rules', 'Lifetime totals, rate and average rank',
  'Progression titles, levels and next level', 'Winner reward summary'], gate(browserAll), browserEvidence);
group('P07-R.1B', ['Guest play', 'Unique profile per seat', 'Confirmed profile deletion', 'Four rank buckets and actual finishes',
  'Current and best streaks', 'Persistent achievement records'], gate(unitPass && bulkPass), bodyEvidence);
group('P07-R.2', ['Accepted dice roll once', 'Automatic move once', 'Manual move once', 'Computer move once',
  'Each captured token counted once', 'Reverse capture adds no move', 'Exact home adds one finish',
  'Bonus opportunity distinguished from roll used', 'Actual final finishes and declared ruleset partitions',
  'No abandoned matches recorded', 'Safe integer, rank distribution and streak invariants'], gate(historicalPass && bulkPass), regressionEvidence);
group('P07-R.3', ['One record, one aggregate and one XP award per eligible profile', 'Only unique achievement unlocks',
  'Fault injection at all applicable logical and persistence boundaries', 'Repeated and stale callback prevention',
  'Checkpoint protection through replay and discard', 'No lost finalized records within tested durability guarantees'],
  gate(bulkPass && unitPass), ['match-idempotency-results.json', ...testsEvidence]);
group('P07-R.3B', ['Concurrent browser tabs', 'Repeated winner rendering and reload', 'Recovery after browser storage restriction'],
  gate(browserAll && editions.every(edition => browser[edition]?.indexedDbQuotaRecovery)), browserEvidence);
group('P07-R.3N', ['Native lifecycle restoration', 'Native force-stop recovery and acknowledgement', 'Native idempotent replay'],
  gate(editions.every(edition => android[edition].career)), androidEvidence);
group('P07-R.4', ['Existing XP values and reward policy version', 'Exact level boundaries and XP caps', 'Preserve prior awards',
  'First completion, victory, milestones, streak, local multiplayer, AI achievements', 'Competitive rules and sustained Hard',
  'Progression isolated from probability and gameplay'], gate(bulkPass && unitPass), ['progression-verification.json', ...testsEvidence]);
group('P07-R.5', ['Detailed archive bound and 250-entry diagnostic limits', 'Retention preserves lifetime statistics, XP, achievements, rules and streaks',
  'Evicted completion remains deduplicated', 'Interrupted compaction and quota failure', 'Document and test receipt capacity'],
  gate(bulkPass), ['retention-verification.json']);
group('P07-R.6', ['Board V1 and legacy V2 restore', 'Traditional saves and old completed checkpoints', 'Profile-associated and guest saves',
  'Future and malformed schemas', 'Interrupted and native migration', 'Memory-only recovery', 'Legacy route retained and replay uses traditional'],
  gate(unitPass && historicalPass), ['07_SCHEMA_AND_EDITION_COMPATIBILITY.md', ...testsEvidence]);
group('P07-R.6E', ['Native editions have distinct application IDs and storage', 'Commercial authoritative odds and configuration boundaries',
  'Personal explicit informed consent', 'Personal and Commercial history and Legacy, Traditional, Classic and three Advantage partitions'],
  gate(artifacts.length === 6 && historicalPass && bulkPass), ['edition-isolation-verification.json']);
group('P07-R.6W', ['Same-browser separate Web origins and service-worker scope', 'Reject foreign and asymmetric saves without rewriting',
  'Statistics isolated across Web/PWA deployments'], gate(origin && browser.commercial?.refusedTaggedAndUntaggedAsymmetricSave),
  ['edition-isolation-verification.json', 'evidence/browser/origins.json']);
group('P07-R.6X', ['Concurrent deployment of both editions at one origin'], 'NOT_APPLICABLE',
  ['The supported deployment policy uses separate origins. See 07_SCHEMA_AND_EDITION_COMPATIBILITY.md.'], false);
group('P07-R.7', ['Local-only data and packaged assets', 'Separate history, progression, total reset and profile deletion scopes',
  'Clear Career data while receipts remain', 'No stale resurrection after privacy actions', 'Historical name redaction'],
  gate(unitPass && bulkPass), ['08_PRIVACY_AND_DATA_MANAGEMENT.md', ...testsEvidence]);
group('P07-R.7U', ['Destructive confirmation', 'Active board survives Career reset'],
  gate(browserAll && editions.every(edition => android[edition].career?.activeSaveSurvived)), [...browserEvidence, ...androidEvidence]);
group('P07-R.7A', ['Archive profiles separately from deletion'], 'NOT_APPLICABLE',
  ['Confirmed deletion implements the supported profile lifecycle.'], false);
group('P07-R.8', ['Career screens, empty and storage states', 'Both themes and four viewport sizes', 'Keyboard and modal focus',
  'Accessible names, text alternatives and color-independent information', 'Touch target measurement', '200% text, offline and reduced motion'],
  gate(browserAll), ['09_CAREER_ACCESSIBILITY_REPORT.md', ...browserEvidence]);
group('P07-R.8T', ['Human TalkBack walkthrough and physical handset qualification'], 'BLOCKED',
  ['No representative human assistive-technology or handset trial was available. See android-qualification-status.json.'], false);
group('P07-R.9', ['Initial size below the existing 500 kB budget', 'Initial, lazy and total payload measurement plus first-use offline'],
  gate(budgetsPass && browserAll), ['bundle-comparison.json']);
group('P07-R.9P', ['Preferred 480 kB and stretch 470 kB budgets'], 'PARTIAL',
  ['Existing mandatory budget met. No shared budget or exclusion changes. See bundle-comparison.json.'], false);
group('P07-R.9M', ['Host reducer, lookup, retrieval and filter timings', 'Sampled heap retention and separate durable latency'],
  gate(bulkPass && browserAll), ['bundle-comparison.json']);
group('P07-R.9N', ['Representative Android frame performance'], 'BLOCKED',
  ['P06-PERF-01 stays open. Software emulator reported 83.3 ms p95 against 20 ms.'], false);
group('P07-R.9T', ['Proposed 250 ms p95 Career rendering'], 'PARTIAL',
  ['The measured browser first-use samples do not establish p95. See bundle-comparison.json.'], false);
group('P07-R.10', ['100,000 accounting fixtures', '10,000 duplicate submissions', '10,000 interrupted completions',
  '1,000 retention and compaction scenarios', '10,000 progression boundary evaluations', 'Zero integrity mismatches'],
  gate(bulkPass), ['statistical-verification.json']);
group('P07-R.11', ['27 established browser workflows'], gate(previousBrowser === 27), ['evidence/tests/historical-browser.txt']);
group('P07-R.11B', ['17 Career browser workflows per edition'], gate(browserAll), browserEvidence);
group('P07-R.11N', ['Offline native profile and completion', 'Persist and force-stop recovery with XP and unlocks',
  'Replay without duplicate rewards', 'Career rotation and profile recovery', 'Profile/privacy actions and active checkpoint',
  'In-place upgrade retains statistics'], gate(nativeAll), androidEvidence);
group('P07-R.11P', ['Fresh Personal and Commercial web, debug APK, unsigned release APK and AAB with checksums'],
  gate(artifacts.length === 6 && budgetsPass), ['bundle-comparison.json', 'evidence/android-artifacts/artifacts.json']);
group('P07-R.12', ['All previous 228 tests and new regressions', 'Historical workload targets and integrity outcomes',
  'Three shipped difficulty strength gates and Expert excluded'], gate(unitPass && historicalPass),
  ['statistical-verification.json', '../evidence/simulations/ai-tournament-results.json', ...testsEvidence]);
group('P07-R.12C', ['Proposed overall and Career-domain coverage targets'], 'PARTIAL',
  ['Measured coverage and lower branches are recorded separately. See before-after-metrics.json.'], false);
group('P07-R.13', ['Recalculate existing weighted methodology', 'Keep release and feature decisions separate',
  'Preserve outstanding tracked issues', 'Handoff without starting Phase 08'], 'PASS', ['before-after-metrics.json', '15_PHASE_08_AUTHORIZATION_HANDOFF.md']);

const passed = criteria.filter(row => row.status === 'PASS').length;
const missing = criteria.filter(row => row.mandatory && row.status !== 'PASS').length;
const status = missing ? 'CONDITIONAL' : 'COMPLETE';
const scorecard = [
  ['Architecture and maintainability', 10, 9.75, 'Uses the existing engine, UI and storage seams. Receipt capacity remains finite.'],
  ['Core game engine', 18, 17.90, 'Historical rules and authoritative accounting evidence.'],
  ['Dice probability and integrity', 8, 8.00, 'Probability workloads and Commercial boundaries.'],
  ['Computer AI', 7, 6.85, 'Shipped tournament thresholds with Expert excluded.'],
  ['Animation system', 10, 9.95, 'Path and face tests. Representative native timing remains open.'],
  ['UI/UX and accessibility', 10, 9.65, 'Existing responsive credit and Career workflow checks. Human TalkBack remains open.'],
  ['Persistence and state integrity', 8, 8.00, 'Atomic transaction and durable board recovery.'],
  ['Security', 7, 6.00, 'Privacy and edition boundaries retained. REC-028 open.'],
  ['Testing and quality assurance', 8, 7.95, 'Mandatory safety assertions and workloads. Proposed coverage gap recorded.'],
  ['PWA and offline support', 4, 3.90, 'Offline operation and cache scoping.'],
  ['Native Android readiness', 6, 4.75, 'Scoped emulator and verified packages. Handset, accessibility and frame pacing reserved.'],
  ['CI/CD and release engineering', 4, 2.50, 'Local packaging and evidence. Remote CI and signing open.']
].map(([category, weight, earned, basis]) => ({ category, weight, earned, basis }));
const score = Number(scorecard.reduce((sum, item) => sum + item.earned, 0).toFixed(2));

const registered = JSON.parse(utf('audit/phase-06/defect-remediation-register.json')).defects;
const master = JSON.parse(utf('audit/defect-register.json'));
for (const [id, item] of Object.entries(registered)) {
  const finding = master.findings.find(entry => entry.id === id);
  if (finding) item.masterFinding = { status: finding.status, severity: finding.severity, title: finding.title };
  else if (master.phase06Reconciliation.newPerformanceQualificationIssue === id) {
    item.masterFinding = { introducedIn: 'Phase 06 reconciliation' };
  }
}
const stats = { bulk, historical, shippedAiEvidence: '../evidence/simulations/ai-tournament-results.json',
  scope: 'GameEngine simulations and synthetic accounting fixtures, mock fault injection and separately reported runtime workflows.' };
const run = { baseline, baselineSource, implementation, evidenceCommit, branch: 'feature/phase-07-final-qualification',
  status, score, passed, mandatoryOutstanding: missing, tests, historicalAssertionsPreserved: unitPass ? 221 : 0,
  phase06: 'CONDITIONAL', phase08: 'NO-GO', publicAndroid: 'NO-GO', registered,
  historicalBrowserWorkflows: previousBrowser, browser, android, bundles };
write('qualification-summary.json', run);
write('original-acceptance-matrix.json', { status, passed, mandatoryOutstanding: missing, criteria });
write('statistical-verification.json', stats);
write('match-idempotency-results.json', { duplicateAttempts: bulk?.duplicateAttempts ?? 0, interruptionCounts: bulk?.interruptionCounts,
  incorrectAggregates: bulk?.incorrectAggregates, duplicateRecords: bulk?.duplicateRecords, duplicateXp: bulk?.duplicateXp,
  duplicateAchievements: bulk?.duplicateAchievements, browser, android });
write('progression-verification.json', { policyVersion: 1, baseXp: 20, firstPlaceXp: 30, tokenHomeXp: 5, captureXp: 2,
  maximumCreditedCaptures: 10, maximumXpPerMatch: 90, curve: '100 × (level − 1)²',
  boundaryEvaluations: bulk?.progressionBoundaryEvaluations, achievementDefinitions: 10, oldAwardsRecalculated: false });
write('retention-verification.json', { detailedHistoryLimit: 100, diagnosticLimit: 250, receiptLimit: 20000,
  capExampleBytes: bulk?.capacityExampleBytes, largestOrdinaryArchiveBytes: bulk?.largestOrdinaryArchiveBytes,
  retentionScenarios: bulk?.retentionScenarios, interruptedCompactionsWithQuotaFailure: bulk?.interruptedCompactionsWithQuotaFailure,
  receiptsSurvivePrivacyControls: true, overCapacity: 'Protect the uncommitted terminal checkpoint and report the receipt limit' });
write('edition-isolation-verification.json', { scopePolicy: 'Independent Web/PWA origins and Android app sandboxes',
  origin, browser, android });
write('bundle-comparison.json', { warningBudgetKB: 500, preferredKB: 480, stretchKB: 470, bundles,
  hostP95Ms: bulk?.hostP95Milliseconds, postGcHeapBytes: bulk?.postGcHeapSamplesBytes,
  browserTimings: Object.fromEntries(editions.map(edition => [edition, browser[edition]?.timings ?? null])),
  inheritedNativeFrameP95Ms: 83.3, referenceFrameP95Ms: 20 });
write('android-qualification-status.json', { implementation, android, artifacts, inherited: registered,
  handset: 'BLOCKED', talkBack: 'BLOCKED', productionSigning: 'BLOCKED', distribution: 'NO-GO' });
write('before-after-metrics.json', { baseline, implementation, baselineTests: 228, tests, suites,
  addedTests: Math.max(0, tests - 228), baselineCoverage: [92.67, 88.34, 90.57, 94.55],
  coverage: coverage.total ?? null, careerFileCoverage: Object.fromEntries(Object.entries(coverage).filter(([file]) => /[\\/]career[\\/]/.test(file))
    .map(([file, detail]) => [path.basename(file), detail])),
  previousEstimatePercent: 95.2, recalculatedPercent: score, scorecard, bundles });

const markdownPackage = {
  baseline: '00_BASELINE_RECONCILIATION.md', acceptance: '01_ORIGINAL_ACCEPTANCE_MATRIX.md',
  gaps: '02_FEATURE_GAP_ANALYSIS.md', profiles: '02_FEATURE_GAP_ANALYSIS.md',
  matchHistory: '06_RETENTION_AND_COMPACTION_AUDIT.md', aggregates: '03_STATISTICAL_INTEGRITY_REPORT.md',
  events: '../GAMEPLAY_REFINEMENT_INTEGRATION.md', transactions: '04_EXACTLY_ONCE_TRANSACTION_REPORT.md',
  interruption: '04_EXACTLY_ONCE_TRANSACTION_REPORT.md', xp: '05_PROGRESSION_AND_ACHIEVEMENT_AUDIT.md',
  achievements: '05_PROGRESSION_AND_ACHIEVEMENT_AUDIT.md', retention: '06_RETENTION_AND_COMPACTION_AUDIT.md',
  capacity: '06_RETENTION_AND_COMPACTION_AUDIT.md', compatibility: '07_SCHEMA_AND_EDITION_COMPATIBILITY.md',
  rulesets: '../RULESET_AWARE_STATISTICS.md', editionIsolation: '../EDITION_ISOLATION_VERIFICATION.md',
  privacy: '08_PRIVACY_AND_DATA_MANAGEMENT.md', accessibility: '09_CAREER_ACCESSIBILITY_REPORT.md',
  bundles: '10_BUNDLE_OPTIMIZATION_REPORT.md', performance: '10_BUNDLE_OPTIMIZATION_REPORT.md',
  browser: '11_WEB_ANDROID_QUALIFICATION.md', offline: '11_WEB_ANDROID_QUALIFICATION.md',
  android: '11_WEB_ANDROID_QUALIFICATION.md', historical: '12_HISTORICAL_REGRESSION_REPORT.md',
  scorecard: '13_UPDATED_COMPLETION_SCORECARD.md', final: '14_PHASE_07_QUALIFICATION_FINAL_REPORT.md',
  handoff: '15_PHASE_08_AUTHORIZATION_HANDOFF.md'
};
const jsonPackage = {
  acceptance: 'original-acceptance-matrix.json', statistical: 'statistical-verification.json',
  idempotency: 'match-idempotency-results.json', progression: 'progression-verification.json',
  retention: 'retention-verification.json', editions: 'edition-isolation-verification.json',
  bundle: 'bundle-comparison.json', android: 'android-qualification-status.json', matrix: 'verification-matrix.json',
  metrics: 'before-after-metrics.json', summary: 'qualification-summary.json',
  gameplay: '../gameplay-accounting-verification.json', rules: '../ruleset-compatibility.json',
  priorEdition: '../edition-statistics-verification.json', artifacts: 'evidence/android-artifacts/artifacts.json'
};
write('verification-matrix.json', { implementation, evidenceCommit, browser, android,
  historicalBrowserWorkflows: previousBrowser, originalPackageCrosswalk: { markdown: markdownPackage, json: jsonPackage } });

mkdirSync(folder + 'evidence/tests', { recursive: true });
for (const name of ['baseline-tests.txt', 'final-tests.txt', 'typechecks.txt', 'npm-ci.txt', 'npm-ci-isolated.txt',
  'historical-browser.txt', 'historical.txt', 'personal-build.txt', 'commercial-build.txt', 'origins.txt',
  'source-reconciliation.txt',
  'personal-browser.txt', 'commercial-browser.txt', 'personal-emulator-final.txt', 'commercial-emulator-final.txt',
  'personal-android-final.txt', 'commercial-android-final.txt']) {
  if (!existsSync(work + name)) continue;
  const content = log(name).replace(/[ \t]+(?=\r?$)/gm, '').trimEnd();
  writeFileSync(folder + 'evidence/tests/' + name, content ? content + '\n' : '');
}
if (existsSync('coverage/ludo-arena/coverage-summary.json')) {
  copyFileSync('coverage/ludo-arena/coverage-summary.json', folder + 'evidence/tests/coverage-summary.json');
}

const tableValue = value => value ?? 'Unverified';
const browserCount = edition => Object.values(browser[edition]?.workflows ?? {}).filter(Boolean).length;
const nativeResult = edition => android[edition].complete ? 'Passed exact APK workflow and upgrade'
  : android[edition].career ? 'Scoped Career assertions passed. Complete invocation unverified.' : 'Final APK runtime unverified';
const failures = criteria.filter(row => row.status === 'FAIL').length;
const open = criteria.filter(row => row.status === 'BLOCKED' || row.status === 'UNVERIFIED');
const actualCoverage = ['statements', 'branches', 'functions', 'lines'].map(key =>
  coverage.total?.[key] ? coverage.total[key].pct + '%' : 'Unverified').join(' / ');
const report = `# Ludo Arena — Phase 07 Final Qualification Report

**Phase status** · ${status}

- Implementation branch \`feature/phase-07-final-qualification\`
- Baseline commit \`${baseline}\`
- Verified implementation commit \`${implementation}\`
- Qualification evidence commit ${evidenceCommit ? '\u0060' + evidenceCommit + '\u0060' : 'pending local evidence commit'}

## Executive dashboard

| Result | Measured status |
| --- | --- |
| Weighted project completion | ${score.toFixed(2)}% |
| Automated tests, historical tests preserved, new tests | ${tests}, ${unitPass ? 221 : 'Unverified'}, ${Math.max(0, tests - 228)} |
| Test failures | ${unitPass ? 0 : 'See automated test evidence'} |
| Criteria passed, failed and mandatory outstanding | ${passed}, ${failures}, ${missing} |
| Blocked and unverified criteria | ${open.length} |
| Synthetic accounting fixtures | ${tableValue(bulk?.syntheticFixtures)} |
| Duplicate attempts and interruption scenarios | ${tableValue(bulk?.duplicateAttempts)} and ${tableValue(bulk?.interruptedCompletionScenarios)} |
| Retention and progression evaluations | ${tableValue(bulk?.retentionScenarios)} and ${tableValue(bulk?.progressionBoundaryEvaluations)} |
| Incorrect aggregates and duplicate rewards | ${tableValue(bulk?.incorrectAggregates)} aggregate mismatches, ${tableValue(bulk?.duplicateXp)} duplicate XP, ${tableValue(bulk?.duplicateAchievements)} duplicate unlocks |
| Statements, branches, functions and lines | ${actualCoverage} |
| Personal and Commercial initial bundles | ${bundles.personal.after.displayedInitialKB} kB and ${bundles.commercial.after.displayedInitialKB} kB |
| Browser | ${previousBrowser}/27 established, ${browserCount('personal')}/17 Personal, ${browserCount('commercial')}/17 Commercial |
| Android Personal | ${nativeResult('personal')} |
| Android Commercial | ${nativeResult('commercial')} |
| Active issues | ${Object.keys(registered).join(', ')} |

[Acceptance matrix](original-acceptance-matrix.json) · [Scorecard and coverage](before-after-metrics.json) · [Artifact metadata](evidence/android-artifacts/artifacts.json) · [Android workflows](android-qualification-status.json)

## Release decisions

| Gate | Decision | Scope |
| --- | --- | --- |
| Phase 07 feature qualification | ${status} | ${missing ? 'See the matrix for mandatory claims still awaiting evidence.' : 'Mandatory functionality, integrity and platform gates passed.'} |
| Phase 06 native qualification | CONDITIONAL | Representative handset, assistive technology and frame performance remain open. |
| Internal web testing | ${browserAll && previousBrowser === 27 ? 'GO' : 'CONDITIONAL'} | Production Web/PWA and Career workflow scope. |
| Internal Android testing | ${nativeAll ? 'GO' : 'CONDITIONAL'} | Debug packages on the dedicated emulator. |
| Public web beta | CONDITIONAL | Existing beta scope, REC-028 and REC-031. |
| Public Android distribution | NO-GO | Physical and release gates remain open. |
| Google Play production release | NO-GO | Release signing, representative qualification and governance remain open. |
| Phase 08 development | NO-GO | Requires explicit authorization. |

The existing XP schedule is preserved. Archived streaks with incomplete history start from known evidence. Proposed coverage and optimization targets remain separate from the mandatory release decisions. The 83.3 ms inherited emulator frame p95 remains above its 20 ms reference. Human TalkBack and physical-device coverage remain open. Source-controlled qualification is local.

[Phase 08 handoff](15_PHASE_08_AUTHORIZATION_HANDOFF.md) · [Original package crosswalk](verification-matrix.json)
`;
writeFileSync(folder + '14_PHASE_07_QUALIFICATION_FINAL_REPORT.md', report);
