import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';

const root = 'audit/phase-08/';
const evidence = 'evidence/';
const eds = ['personal', 'commercial'];
const baseline = '48deeac9bd199c54074f0e5acbb7ff7311c12a07';
const baselineEvidence = '36601e9049a6adc9897c0e64aa91a53341518da9';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const branch = git('branch', '--show-current');
const source = git('log', '-1', '--format=%H', '--', 'src/app', 'src/index.prod.html', 'android', 'angular.json', 'package-lock.json');
const developmentSource = git('log', '-1', '--format=%H', '--', 'src/index.html');
const evidenceCommit = git('log', '-1', '--format=%H', '--', root + evidence) || null;
const text = file => {
  if (!existsSync(root + file)) return '';
  const bytes = readFileSync(root + file);
  return bytes.toString(bytes[0] === 255 && bytes[1] === 254 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
};
const read = file => {
  const raw = text(file);
  return raw ? JSON.parse(raw) : null;
};
const write = (file, value) => writeFileSync(root + file + '.json', JSON.stringify(value, null, 2) + '\n');
const report = (file, title, ...paragraphs) =>
  writeFileSync(root + file + '.md', '# ' + title + '\n\n' + paragraphs.filter(Boolean).join('\n\n') + '\n');
const status = (value, missing = 'UNVERIFIED') => value ? 'PASS' : missing;
const value = n => n == null ? 'unverified' : new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(n);
const link = (title, file) => '[' + title + '](' + file + ')';
const baselineLink = link('Phase 07E-F evidence', '../phase-07e-final/12_FINAL_QUALIFICATION_REPORT.md');
const sections = (items, folder, suffix) => items.map(edition => read(evidence + folder + '/' + edition + suffix));
const latestUnits = ['final-toolchain-rerun.txt', 'final-toolchain-unit.txt', 'phase08-unit.txt']
  .map(file => text(evidence + 'tests/' + file)).find(log => /Tests\s+\d+ passed/.test(log)) ?? '';
const units = { passed: +(latestUnits.match(/Tests\s+(\d+) passed/)?.[1] ?? 0),
  failed: +(latestUnits.match(/Tests\s+(\d+) failed/)?.[1] ?? 0) };
const oldCoverage = read(evidence + 'before/coverage-summary.json')?.total;
const coverage = read(evidence + 'tests/coverage-summary.json')?.total;
const coverageTargets = { statements: 94, branches: 90, functions: 94, lines: 95 };
const coverageGate = coverage ? status(Object.entries(coverageTargets).every(([key, target]) => coverage[key].pct >= target), 'FAIL') : 'UNVERIFIED';
const browser = sections(eds, 'tests', '-browser.json');
const career = eds.map(edition => read(evidence + 'tests/career/' + edition + '.json'));
const layouts = browser.reduce((n, proof) => n + (proof?.layouts?.length ?? 0), 0);
const historicalBrowser = read(evidence + 'tests/historical-browser.json');
const historical = read(evidence + 'simulations/phase06-simulations-summary.json');
const expanded = [6, 8].map(n => read(evidence + 'simulations/expanded-' + n + '.json'));
const tournaments = [6, 8].map(n => read(evidence + 'simulations/tournament-' + n + '.json'));
const simulations = (historical?.match70k?.completed ?? 0) + expanded.reduce((n, proof) => n + (proof?.completedMatches ?? 0), 0);
const fixtures = read(evidence + 'security/persistence-career-fixtures.json');
const origins = read(evidence + 'tests/career/origins.json');
const dice = read(evidence + 'tests/commercial-dice.json');
const csp = eds.map(edition => read(evidence + 'csp/csp-runtime-' + edition + '.json'));
const developmentCsp = read(evidence + 'csp/development.json');
const cspComplete = csp.every(row => row?.allAttackProbesBlocked && row.legitimateCspViolationsCount === 0 &&
  row.networkTelemetryVerification.externalOriginRequestsCount === 0);
const fullAudit = read(evidence + 'dependencies/fresh-npm-audit.json');
const productionAudit = read(evidence + 'dependencies/fresh-npm-audit-prod.json');
const androidOsv = read(evidence + 'dependencies/android-osv.json');
const auditCounts = { full: fullAudit?.metadata?.vulnerabilities?.total ?? null, production: productionAudit?.metadata?.vulnerabilities?.total ?? null };
const bundle = eds.map((edition, i) => {
  const log = text(evidence + 'build/' + edition + '-web.txt');
  const result = log.match(/Initial total\s+\|\s+([\d.]+) kB\s+\|\s+([\d.]+) kB/);
  const folder = 'dist/phase08-final/' + edition + '/browser/';
  const entries = existsSync(folder) ? readdirSync(folder, { recursive: true }).map(name => statSync(folder + name)) : [];
  const ngsw = existsSync(folder + 'ngsw.json') ? JSON.parse(readFileSync(folder + 'ngsw.json', 'utf8')) : null;
  const prefetch = [...new Set(ngsw?.assetGroups.filter(group => group.installMode === 'prefetch').flatMap(group => group.urls) ?? [])];
  return { edition, beforeKb: [491.69, 491.26][i], rawKb: result ? +result[1] : null, transferKb: result ? +result[2] : null,
    totalPackagedBytes: entries.filter(entry => entry.isFile()).reduce((sum, entry) => sum + entry.size, 0),
    offlinePrefetchAssetBytes: prefetch.reduce((sum, url) => sum + statSync(folder + url.slice(1)).size, 0) };
});
const artifacts = read(evidence + 'android/artifacts/artifacts.json') ?? [];
const provenance = eds.flatMap(edition => {
  const match = text(evidence + 'build/' + edition + '-android-package.txt').match(/(\[\s*\{\s*"artifactName"[\s\S]+\])\s*$/);
  return match ? JSON.parse(match[1]).map(row => ({ edition, configuration: 'production,' + edition, node: '22.23.5', ...row })) : [];
});
const packaged = read(evidence + 'android/package-inventory.json');
const checkpoints = sections(eds, 'android', '-expanded-runtime.json');
const uninterrupted = sections(eds, 'android', '-4-release-uninterrupted.json');
const completeNativeMatches = uninterrupted.filter(match => match?.status === 'PASS' && match.uninterruptedProcess && match.airplaneMode);
const profiles = readdirSync(root + evidence + 'performance').filter(file => file.endsWith('-native-profile.json'))
  .map(file => ({ file, ...read(evidence + 'performance/' + file) }));
const native = profiles.find(p => p.file === 'phase08-host-native-profile.json' && p.status === 'PASS');
const software = profiles.find(p => p.file === 'phase08-software-native-profile.json');
const defaultTiming = native?.results.filter(row => row.name === 'six-step' && row.speed === 'relaxed') ?? [];
const softwareRelaxed = software?.results.find(row => row.name === 'six-step' && row.speed === 'relaxed');
const frameStages = native?.results.flatMap(row => Object.entries(row.stages)
  .filter(([key, stage]) => key !== 'window' && stage.frame.samples > 0).map(([, stage]) => stage)) ?? [];
const maximum = selector => frameStages.length ? Math.max(...frameStages.map(selector)) : null;
const timing = { p95Ms: maximum(stage => stage.frame.p95Ms), schedulerP95Ms: maximum(stage => stage.scheduler.p95Ms ?? 0),
  estimatedDroppedFrameRatio: maximum(stage => stage.estimatedDroppedFrameRatio ?? 0) };
const frameGate = timing.p95Ms == null ? 'UNVERIFIED' : status(timing.p95Ms <= 20 && timing.schedulerP95Ms <= 4 &&
  timing.estimatedDroppedFrameRatio <= .02, 'FAIL');
const devices = read(evidence + 'android/devices.json');
const reliability = sections(eds, 'stability', '-offline-reloads.json');
const reloads = reliability.reduce((count, proof) => count + (proof?.cycles ?? 0), 0);
const nativeOK = checkpoints.every(w => w?.status === 'passed' && w.completed.length === 3);
const bothEditions = layouts === 220 && browser.every(w => w?.status === 'passed' && w.pageErrors.length === 0);
const historicalOK = simulations === 110_000 && historicalBrowser?.all27WorkflowsPassed && tournaments.every(w => w?.status === 'passed');
const artifactOK = artifacts.length === 6 && packaged?.artifacts?.length === 6 && provenance.length === 6 &&
  provenance.every(row => row.checkoutHead === source && artifacts.some(artifact => artifact.sha256 === row.sha256));
const blocked = [
  ['Physical Android', 'No physical device was attached to the qualification host.'],
  ['Human TalkBack', 'Hands-on assistive-technology verification requires a supported physical device and tester.'],
  ['Hardware audio and haptics', 'Browser scheduling and bridge calls provide software timing. Physical playback and actuator timing are pending.'],
  ['Public signing and remote release governance', 'Only debug and unsigned release outputs were authorized during this phase.']
].map(([name, reason]) => ({ name, reason, status: 'BLOCKED' }));
const findings = [
  { id: 'REC-028', severity: 'Medium', surface: 'Production index and build dependency tree',
    cause: 'Critical CSS emitted an inline event handler. The transitive build tree carried advisories.',
    mitigation: 'Externalize critical CSS, enforce CSP and Trusted Types, and update the locked build tree.',
    status: cspComplete && auditCounts.full === 0 ? 'RESOLVED' : 'PARTIALLY_RESOLVED', evidence: 'csp-verification.json and dependency-audit.json' },
  { title: 'Native storage initialization and edition scoping', severity: 'Medium',
    cause: 'The preliminary key allowlist omitted the three native migration keys and allowed both Career editions in each package.',
    mitigation: 'Align the platform allowlists with the migration contract, restrict Career by edition, and bound UTF-8 writes.',
    status: nativeOK ? 'RESOLVED' : 'PARTIALLY_RESOLVED' },
  { title: 'Bounded match and Career parsing', severity: 'Medium',
    cause: 'Some storage reads parsed unbounded text and Career validated via a recursive JSON reviver.',
    mitigation: 'Enforce size ceilings before parsing and bound object inspection depth.',
    status: fixtures?.status === 'PASS' && units.failed === 0 && units.passed >= 255 ? 'RESOLVED' : 'PARTIALLY_RESOLVED' },
  { id: 'REC-031', severity: 'Medium', surface: 'Release governance and remote CI', status: 'DEFERRED' },
  { id: 'REC-032', severity: 'High', surface: 'Historical Android implementation and physical qualification', status: 'PARTIALLY_RESOLVED' },
  { id: 'P06-PERF-01', surface: 'Android frame qualification', status: frameGate === 'PASS' ? 'PARTIALLY_RESOLVED' : 'UNRESOLVED' }
];
const threats = [
  ['Tampering', 'Saved match and pending rolls', 'Web storage and Android checkpoint files', 'Medium', 'High', 'Versioned schema, bounded parsing and durable validation'],
  ['Tampering', 'Career XP and receipts', 'Concurrent tabs, retries and stale callbacks', 'Medium', 'Medium', 'Transactional ledger, receipts and reset markers'],
  ['Information disclosure', 'Names, profiles and match data', 'Native bridge, browser origins and backup', 'Low', 'High', 'Scoped keys, edition isolation, backup exclusions and same-origin policy'],
  ['Spoofing', 'Packaged application origin', 'WebView navigation and worker scopes', 'Low', 'High', 'Local HTTPS origin, no remote server URL and enforced CSP'],
  ['Elevation of privilege', 'Browser script and bridge calls', 'Angular template and module boundaries', 'Low', 'High', 'Text interpolation, Trusted Types and packaged WebView controls'],
  ['Denial of service', 'Turn continuity and storage availability', 'Untrusted save data and lifecycle transitions', 'Medium', 'Medium', 'Size caps, explicit volatile mode and recovery checks'],
  ['Repudiation', 'Local match history', 'Device owner or rooted device', 'High', 'Low', 'Local statistics with no remote competitive trust claim'],
  ['Tampering', 'Build assets and future signing credentials', 'Dependency registry and build runners', 'Low', 'High', 'Lockfile, provenance and unsigned qualification artifacts']
].map(([type, asset, boundary, likelihood, impact, control]) => ({ type, asset, boundary, likelihood, impact, control,
  severity: impact === 'High' && likelihood !== 'Low' ? 'High' : 'Medium', editions: eds,
  scope: 'Web/PWA and Android as applicable to the trust boundary', residual: 'Device-owner and platform trust remain outside app control' }));
const surfaces = [
  ['Presentation', 'Player and profile names, avatars, dialogs and SVG labels', 'Angular text and typed bindings'],
  ['Web state', 'LocalStorage, IndexedDB and cross-tab state', 'Validation, origin isolation and transaction boundaries'],
  ['Native state', 'Durable checkpoint files and legacy preferences', 'Bounded keys, atomic file writes and backup policy'],
  ['Runtime code', 'Service workers, lazy modules and AI workers', 'Same-origin scripts and narrowed Trusted Types policy'],
  ['Android host', 'Launcher activity, WebView navigation and bridge plugins', 'Packaged assets and Android application sandbox'],
  ['Distribution', 'npm/Gradle resolution and APK/AAB artifacts', 'Dependency inventory, signatures and digests']
].map(([area, entry, control]) => ({ area, entry, control }));
const privacy = [
  ['Player names and active match', 'LocalStorage or native checkpoint', 'Until replacement or discard', 'Discard from Home or app-data controls'],
  ['Profiles, avatars and Career', 'Edition-specific IndexedDB or checkpoint', 'Up to 12 profiles, 100 history rows and 20,000 completion receipts', 'Career controls'],
  ['Preferences', 'LocalStorage or app-private checkpoint', 'Until changed or app data cleared', 'Settings and platform storage controls'],
  ['Cached files', 'Service-worker cache', 'Service worker version and browser retention', 'Browser site data controls'],
  ['Diagnostics', 'Local browser or Android diagnostics', 'Platform retention', 'Platform controls']
].map(([category, storage, retention, deletion]) => ({ category, storage, retention, deletion,
  applicationTransmission: 'No transfer observed in the browser verification window', backup: 'Android gameplay and preference records excluded' }));
const controls = [
  ['ASVS 5.0.0 V1/V3', 'Encoding, sanitization and browser security', status(cspComplete)],
  ['ASVS 5.0.0 V2/V14', 'Validation and protection of local data', status(fixtures?.status === 'PASS')],
  ['MASVS-STORAGE / MASVS-PLATFORM', 'App-sandbox storage and local WebView origin', status(nativeOK)],
  ['MASVS-CODE / MASVS-PRIVACY', 'Dependency assessment and observed network behavior', status(cspComplete && auditCounts.production === 0)],
  ['ASVS authentication and session controls', 'Remote authentication and online sessions are outside this offline application', 'NOT_APPLICABLE']
].map(([control, scope, result]) => ({ control, scope, result }));
const gates = [
  ['Production Web CSP and Trusted Types', status(cspComplete)], ['Known npm advisories', status(auditCounts.full === 0 && auditCounts.production === 0)],
  ['Development-only CSP', status(developmentCsp?.status === 'PASS')],
  ['Android Maven advisories', status(androidOsv?.status === 'COMPLETE' && androidOsv.matched.length === 0)],
  ['Native workflows and durable portability', status(nativeOK)], ['Both Web/PWA editions and five tables', status(bothEditions)],
  ['Game, AI and historical regression', status(historicalOK && units.passed >= 255 && !units.failed)],
  ['Proposed overall coverage targets', coverageGate],
  ['Data integrity and edition safeguards', status(fixtures?.status === 'PASS' && origins?.copiedSave?.legacyUntaggedRefused && dice?.observations === 540)],
  ['Long-running elapsed soak', reloads > 0 ? 'PARTIAL' : 'UNVERIFIED'],
  ['Android performance', frameGate], ['Fresh Android artifacts', status(artifactOK)], ...blocked.map(row => [row.name, row.status])
].map(([name, result]) => ({ name, status: result }));
const priorWeights = [['Architecture and maintainability',10,9.75],['Core game engine',18,17.90],['Dice probability and integrity',8,8],
  ['Computer AI',7,6.85],['Animation system',10,9.75],['UI/UX and accessibility',10,9.50],['Persistence and state integrity',8,8],
  ['Security',7,6],['Testing and quality assurance',8,7.95],['PWA and offline support',4,3.90],
  ['Native Android readiness',6,4.75],['CI/CD and release engineering',4,2.50]];
const scores = priorWeights.map(([category, weight, before]) => ({ category, weight, before,
  after: category === 'Security' ? before + (cspComplete ? .25 : 0) + (auditCounts.full === 0 ? .15 : 0) +
    (fixtures?.status === 'PASS' ? .15 : 0) + (nativeOK ? .15 : 0) : before }));
const score = Math.round(scores.reduce((sum, row) => sum + row.after, 0) * 100) / 100;
const phase = cspComplete && units.passed >= 255 ? 'CONDITIONAL' : 'INCOMPLETE';
const release = { internalWeb: 'GO', internalAndroid: nativeOK ? 'CONDITIONAL' : 'NO-GO', publicWebBeta: 'CONDITIONAL',
  productionWeb: 'NO-GO', publicAndroid: 'NO-GO', googlePlay: 'NO-GO', phase09: 'CONDITIONAL' };
const regression = { units, coverage: { before: oldCoverage, after: coverage, targets: coverageTargets, status: coverageGate },
  layouts, simulations, workflows27: historicalBrowser?.all27WorkflowsPassed ?? false, historical, expanded, tournaments };
const metrics = { before: { score: 94.85, units: 253, layouts: 220, simulations: 110000, worstStageP95Ms: 83.4 },
  after: { score, units, layouts, simulations, worstStageP95Ms: timing.p95Ms, npmAdvisories: auditCounts }, bundle };
write('threat-model', threats); write('attack-surface', surfaces); write('security-findings', findings);
write('csp-verification', { status: status(cspComplete), development: developmentCsp, results: csp });
write('dependency-audit', { counts: auditCounts, full: fullAudit, production: productionAudit, androidOsv });
write('permission-inventory', packaged?.permissions ?? { status: 'UNVERIFIED' });
write('edition-security-results', { origins, dice });
write('persistence-security-results', { fixtures, native: checkpoints });
write('career-integrity-results', { fixtures, browser: career, native: checkpoints });
write('privacy-data-inventory', privacy); write('owasp-control-matrix', { assessment: '2026-12-03', internalAssessment: true, controls });
write('performance-benchmark', { beforeWorstStageP95Ms: 83.4, targets: { p95Ms: 20, schedulerP95Ms: 4, droppedRatio: .02 }, timing, frameGate, profiles });
write('device-matrix', { devices, rendererWorkloads: profiles.map(({ file, renderer, edition, status }) => ({ file, renderer, edition, status })), blockers: blocked });
write('accessibility-results', { keyboardBrowser: career.map(row => row?.workflows?.keyboardOnly ?? null), talkBack: 'BLOCKED' });
write('reliability-results', { engineSimulationMatches: simulations, deterministicFixtures: fixtures, offlineReloads: reliability,
  elapsed8hWeb: 'UNVERIFIED', elapsed4hAndroid: 'UNVERIFIED', native: checkpoints, uninterrupted });
write('security-fixture-results', fixtures ?? { status: 'UNVERIFIED' });
write('regression-results', regression); write('android-artifacts', { source, artifacts, packaged, provenance });
write('bundle-comparison', { budgetKb: 500, preferredKb: 480, editions: bundle });
write('qualification-blockers', blocked); write('verification-matrix', { source, gates });
write('before-after-metrics', metrics); write('phase-08-summary', { phase, branch, source, developmentSource, baseline,
  baselineEvidence, evidenceCommit, completion: score, release, gates });

const gateTable = '| Gate | Result |\n| --- | --- |\n' + gates.map(g => `| ${g.name} | ${g.status} |`).join('\n');
const modelTable = '| Threat | Asset | Trust boundary | Likelihood | Impact | Control |\n| --- | --- | --- | --- | --- | --- |\n' +
  threats.map(r => `| ${r.type} | ${r.asset} | ${r.boundary} | ${r.likelihood} | ${r.impact} | ${r.control} |`).join('\n');
const dashboard = '| Metric | Phase 07E-F | Phase 08 |\n| --- | ---: | ---: |\n' + [
  ['Weighted completion', '94.85%', score + '%'], ['Automated tests', 253, units.passed],
  ['Browser layouts', 220, layouts], ['Regression matches', '110,000', value(simulations)],
  ['Personal initial Web bundle', '491.69 kB', value(bundle[0].rawKb) + ' kB'],
  ['Commercial initial Web bundle', '491.26 kB', value(bundle[1].rawKb) + ' kB'],
  ['Host GPU worst stage p95', '83.4 ms', value(timing.p95Ms) + ' ms'],
  ['npm production advisories', 'Prior build', value(auditCounts.production)],
  ['Physical Android devices qualified', 0, 0]
].map(row => `| ${row.join(' | ')} |`).join('\n');
const releaseTable = '| Release gate | Decision |\n| --- | --- |\n' + [
  ['Internal Web/PWA development', release.internalWeb], ['Internal Android testing', release.internalAndroid],
  ['Public web beta', release.publicWebBeta], ['Production Web release', release.productionWeb],
  ['Public Android distribution', release.publicAndroid], ['Google Play production', release.googlePlay],
  ['Phase 09 development', release.phase09]
].map(row => `| ${row.join(' | ')} |`).join('\n');
report('00_BASELINE_RECONCILIATION', 'Baseline reconciliation', `Branch \`${branch}\` descends from qualification evidence \`${baselineEvidence}\` and application source \`${baseline}\`. The ancestor relationship was checked locally. ${baselineLink}`,
  'The prior six native matches exercised genuine gameplay using Reduced Motion and shorter bot presentation pauses. Default-animation timing and physical-device behavior have separate qualification. The working tree already held preliminary Phase 08 CSP, native and dependency changes.');
report('01_APPLICATION_THREAT_MODEL', 'Application threat model', modelTable,
  'Player input crosses presentation validation, typed application services and engine authority before persistence. The packaged WebView crosses an additional Capacitor boundary. Device-owner and rooted-device tampering remain limitations of local competitive records. [Structured inventory](threat-model.json)');
report('02_ATTACK_SURFACE_INVENTORY', 'Attack surface inventory', surfaces.map(s => `- **${s.area}** covers ${s.entry.toLowerCase()}. ${s.control}.`).join('\n'), '[Structured inventory](attack-surface.json)');
report('03_ANGULAR_SECURITY_AUDIT', 'Angular security audit',
  'The presentation review covered names, Career history details, unit labels, locally authored SVG templates, worker messages, dynamic styles and error display. Angular text binding protects untrusted display names. The runtime probe checks that markup-like profile text remains text. [DOM inventory](evidence/security/angular-dom-scan.json) · [Runtime verification](csp-verification.json)');
report('04_STRICT_CSP_IMPLEMENTATION', 'Strict CSP implementation',
  `Both production builds disable critical CSS inlining. Local hosted response verification is **${status(cspComplete)}**. The policy restricts scripts, workers and connections to the app origin. The CSS element policy allows Angular’s component style elements. Styles set through HTML attributes remain disallowed.`,
  'The packaged and offline document carries a meta policy. The hosted header additionally enforces framing restrictions. Capacitor injects its trusted runtime before the HTML meta policy. The separate development policy permits local HMR connections and development style/script handling. [CSP results](csp-verification.json) · [Angular security guide](https://angular.dev/best-practices/security)');
report('05_TRUSTED_TYPES_AND_DOM_SECURITY', 'Trusted Types and DOM security',
  'The Chromium policy permits Angular, the Angular bundler and one named registration policy that accepts the exact local Angular service worker path. The production probe verifies disallowed HTML assignment and disallowed policy registration. Platforms without Trusted Types retain Angular’s contextual handling. [CSP results](csp-verification.json)');
report('06_PWA_SECURITY_VERIFICATION', 'PWA security verification',
  'The service-worker manifest identifies the edition. Verification checks registration, edition metadata, offline Career and offline board chunks. Origins isolate Web Storage, IndexedDB and service worker scope. [Origin check](edition-security-results.json) · [CSP results](csp-verification.json)');
report('07_ANDROID_WEBVIEW_HARDENING', 'Android WebView hardening',
  'The native host disables file and content access, mixed content, geolocation, form saving, popup creation and multiple windows. Debug WebView inspection follows the build variant. Navigation inside the host is restricted to the local HTTPS origin. [Native evidence](android-artifacts.json) · [Android WebView guidance](https://developer.android.com/privacy-and-security/risks/webview-unsafe-file-inclusion)');
report('08_NATIVE_BRIDGE_SECURITY', 'Native bridge security',
  'Capacitor’s message listener checks the configured origins and main frame when supported. Its older bridge fallback relies on the packaged origin and blocked frame policy. The checkpoint plugin independently checks local configuration, storage keys, edition and write size. Native packaging excludes the generic Preferences plugin. Existing private preference reads remain available through explicit migration keys.',
  'The Personal and Commercial WebView probes exercise an allowed atomic checkpoint and require rejection of unknown keys and the opposite edition’s Career key. [Native probe data](performance-benchmark.json) · [Android bridge guidance](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges)');
report('09_ANDROID_PERMISSION_AUDIT', 'Android permission audit',
  'The manifest policy allows vibration and the app-specific non-exported receiver signature permission. The launcher is exported for normal launch. AndroidX ProfileInstaller declares an exported receiver protected by Android’s DUMP permission. Final APK inventories record the actual merged entries. [Permission inventory](permission-inventory.json)');
report('10_DEPENDENCY_SECURITY_REPORT', 'Dependency security report',
  `The fresh registry audit reported ${value(auditCounts.full)} advisories in the full npm tree and ${value(auditCounts.production)} in its production subset. OSV checked ${value(androidOsv?.scanned)} Maven components with ${value(androidOsv?.matched.length)} matches. The patched tar 8 line requires Node 22. The isolated Node-20-compatible tar 7 candidate reported high-severity advisories and was rejected. [Audit evidence](dependency-audit.json) · [Maintainer advisories](https://github.com/isaacs/node-tar/security/advisories)`);
report('11_SBOM_AND_SUPPLY_CHAIN_SECURITY', 'SBOM and supply-chain security',
  'CycloneDX inventories describe the npm lockfile and the Android dependency graph. Preserve build provenance and keep debug signatures and future upload keys separate. Registry audit and component inventory cover different supply-chain questions. [Web SBOM](web-sbom.json) · [Android SBOM](android-sbom.json)');
report('12_EDITION_ISOLATION_VERIFICATION', 'Edition isolation verification',
  'Commercial enforces fair dice at the probability service. Restore rejects tagged and legacy untagged unequal-odds snapshots. Personal requires informed consent before shared unequal-odds gameplay starts. Separate package IDs and storage keys constrain cross-edition data. [Results](edition-security-results.json)');
report('13_DICE_AND_GAME_INTEGRITY', 'Dice and game integrity',
  `The verified workloads include ${value(historical?.dice1_8M?.totalRolls)} historical dice observations and ${value(dice?.observations)} controlled Commercial face observations. Authoritative RNG stays in the engine path and Career remains outside it. The existing ruleset, Home bonuses, safe cells and AI availability are preserved. [Regression data](regression-results.json)`);
report('14_PERSISTENCE_SECURITY_AUDIT', 'Persistence security audit',
  'Saved match parsing applies a size limit before decoding and a depth limit during structural validation. Canonical route version and cross-field validation run before hydration. Native writes use bounded UTF-8 input and an atomic rename. Browser quota fallback still reports volatile storage. [Persistence evidence](persistence-security-results.json)');
report('15_CAREER_INTEGRITY_VERIFICATION', 'Career integrity verification',
  `${value(fixtures?.duplicateCompletionRejections)} duplicate completion attempts were rejected with an unchanged ledger. The ledger rejects malformed counters and validates ranking distributions and streak invariants. Native and browser integration evidence covers checkpoint completion and exactly-once rewards. [Career evidence](career-integrity-results.json)`);
report('16_PRIVACY_AND_DATA_INVENTORY', 'Privacy and data inventory',
  'Ludo Arena stores local game and Career data to resume matches and display statistics. The browser navigation scenarios recorded zero external requests from the application where the production CSP probe passed. Hosting and operating-system services have their own data practices. [Data inventory](privacy-data-inventory.json)',
  'Privacy notice draft. Ludo Arena stores names, chosen avatars, saved games, results and preferences on your device to provide offline play and progression. Use Career controls to remove profiles or reset records. Browser or Android system controls can clear the application’s local storage. Hosting providers may record ordinary requests for web files.');
report('17_DATA_DELETION_VERIFICATION', 'Data deletion verification',
  'Career has confirmation flows for deleting a profile, clearing history and resetting progression or statistics. The validator fixture verifies profile redaction and refusal of a stale duplicate completion. Receipt identifiers and reset markers continue to prevent duplicate or stale rewards. [Results](career-integrity-results.json)');
report('18_OWASP_CONTROL_MAPPING', 'OWASP control mapping',
  'This internal assessment dated 3 December 2026 uses ASVS 5.0.0, the online MASVS and MASTG, and the installed Angular and Capacitor major versions. Network accounts, remote authentication and server-side sessions are outside this app scope. [Mapping](owasp-control-matrix.json) · [ASVS](https://asvs.owasp.org/) · [MASVS](https://mas.owasp.org/MASVS/) · [MASTG](https://mas.owasp.org/MASTG/)');
report('19_ANDROID_PERFORMANCE_INVESTIGATION', 'Android performance investigation',
  `Phase 07E-F recorded 83.4 ms worst stage p95 on its profile. The current host-GPU sample recorded ${value(timing.p95Ms)} ms worst stage p95 and ${value(timing.schedulerP95Ms)} ms worst scheduler p95. Device activity and application edition differed across samples. These observations do not isolate an application-wide performance delta.`,
  '| Default Relaxed board | Dice p95 (ms) | Six-step forward p95 (ms) |\n| --- | ---: | ---: |\n' +
  defaultTiming.map(row => `| ${row.count} players | ${value(row.stages.dice.frame.p95Ms)} | ${value(row.stages.forward.frame.p95Ms)} |`).join('\n'),
  `SwiftShader’s six-player Relaxed sample recorded ${value(softwareRelaxed?.stages.dice.frame.p95Ms)} ms dice p95 and ${value(softwareRelaxed?.stages.forward.frame.p95Ms)} ms forward p95. The software emulator showed Android startup dialogs before the test. Profiling checked that dialogs were absent during sampled gameplay. The separate data includes Reduced Motion and software feedback dispatch. [Phase 08 performance](performance-benchmark.json) · [Prior benchmark](../phase-07e-final/performance-benchmark.json)`);
report('20_ANDROID_PERFORMANCE_REMEDIATION', 'Android performance remediation',
  'Ordinary bounded checkpoint text avoids an extra JavaScript UTF-8 allocation. Native code applies the same upper-bound method before encoding. This reduces avoidable validation work while preserving persistence durability and animation timing. The frame gate tracks observed end-to-end results independently. [Performance metrics](performance-benchmark.json)');
report('21_PHYSICAL_DEVICE_QUALIFICATION', 'Physical device qualification',
  'Physical-device qualification is **BLOCKED**. Local attached hardware discovery listed Android emulators. Qualification still requires physical handset coverage for supported OS and device classes. [Device matrix](device-matrix.json)');
report('22_ACCESSIBILITY_AND_TALKBACK', 'Accessibility and TalkBack',
  'Browser Career evidence includes keyboard-only interaction. Hit targets, focus and layout are exercised separately by the scoped browser suites. Human TalkBack and physical font-scale verification remain **BLOCKED**. [Results](accessibility-results.json)');
report('23_AUDIO_AND_HAPTIC_VERIFICATION', 'Audio and haptic verification',
  'WebView profile evidence captures software audio scheduling and native haptic bridge dispatch where available. Physical playback latency, actuator timing and perceived synchronization remain **BLOCKED**. [Profile data](performance-benchmark.json)');
report('24_LONG_RUNNING_STABILITY_REPORT', 'Long-running stability report',
  `${value(simulations)} match simulations cover accelerated engine progression and recovery. Deterministic Career repetitions exercise idempotence. Browser work completed ${value(reloads)} production offline reloads and sampled heap, DOM nodes and listeners. ${completeNativeMatches.length} fresh native four-player matches ran to completion using production dice and Reduced Motion with shortened bot presentation pauses. The eight-hour Web and four-hour Android elapsed sessions remain unverified. [Stability data](reliability-results.json)`);
report('25_SECURITY_FIXTURE_VERIFICATION', 'Security fixture verification',
  'Local fixtures exercise malformed match counters and positions, duplicate seats, Commercial edition mismatches, invalid Career totals and repeated completion callbacks. The browser verifier uses inert markup and isolated policy checks. [Fixture counts](security-fixture-results.json)');
report('26_HISTORICAL_REGRESSION_REPORT', 'Historical regression report',
  `${units.passed} tests passed with ${units.failed} failures. ${value(layouts)} browser layouts and ${value(simulations)} regression matches were observed. Coverage was ${value(coverage?.lines?.pct)}% for lines and ${value(coverage?.branches?.pct)}% for branches, compared with ${value(oldCoverage?.lines?.pct)}% and ${value(oldCoverage?.branches?.pct)}% at baseline. The proposed coverage gate is ${coverageGate}. [Regression results](regression-results.json)`);
report('27_BUILD_AND_ARTIFACT_SECURITY', 'Build and artifact security',
  bundle.map(row => `${row.edition} measured ${value(row.rawKb)} kB initial raw against a 500 kB maximum and ${value(row.transferKb)} kB estimated transfer.`).join(' '),
  `The artifact verifier recorded ${artifacts.length} metadata rows. Debug APKs are for local qualification. Release signing remains pending. [Bundle evidence](bundle-comparison.json) · [Artifact inventory](android-artifacts.json)`);
report('28_DEFECT_RECONCILIATION_REGISTER', 'Defect reconciliation register',
  findings.map(row => `- **${row.id ?? row.title}** is ${row.status}. ${row.mitigation ?? row.surface}.`).join('\n'),
  '[Phase 08 findings](security-findings.json) · [Authoritative defect register](../defect-register.json) · [Qualification blockers](qualification-blockers.json)');
report('29_UPDATED_COMPLETION_SCORECARD', 'Updated completion scorecard',
  'The prior project score fell from 95.20% to 94.85% when hardware animation feedback and physical accessibility credit were reserved. This phase awards incremental security credit for evidenced CSP, dependency, state-validation and native controls.',
  '| Category | Weight | Before | After |\n| --- | ---: | ---: | ---: |\n' + scores.map(row => `| ${row.category} | ${row.weight} | ${row.before} | ${row.after} |`).join('\n') + `\n| **Total** | **100** | **94.85** | **${score}** |`);
report('30_PHASE_08_FINAL_REPORT', 'Ludo Arena — Phase 08 final engineering report',
  `**${phase}** on \`${branch}\`. Baseline application \`${baseline}\`. Verified candidate source \`${source}\`. Project completion estimate **${score}%**. Public Android and Google Play production release remain **NO-GO**.`,
  `Development-only configuration \`${developmentSource}\`. Qualification evidence ${evidenceCommit ? '\`' + evidenceCommit + '\`' : 'is awaiting its local commit'}.`,
  dashboard, gateTable, releaseTable, 'Internal Web work can proceed. Internal Android use depends on the verified package scope. Production and a public web beta require release governance and deployment verification. Device, accessibility, hardware feedback and signing limitations retain separate gates.',
  '[Before and after metrics](before-after-metrics.json) · [Blockers](qualification-blockers.json) · [Findings](security-findings.json)');
report('31_PHASE_09_HANDOFF', 'Phase 09 handoff',
  'Carry forward REC-031, the verified source and artifact hashes, Node 22 build compatibility, dependency and SBOM scanning policy, remote CI qualification, branch protection and reproducibility. Plan separate edition Web origins, PWA update and rollback, protected signing, Google Play App Signing, versioning and privacy-compatible monitoring. Retain physical-device, TalkBack, feedback and performance gates in release acceptance. [Gate matrix](verification-matrix.json)');
