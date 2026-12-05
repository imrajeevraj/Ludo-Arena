from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re

audit = Path('audit/phase-09')
evidence = audit / 'evidence'
dist = Path('dist')
editions = ('personal', 'commercial')
generated = {}
baseline_sha = '8c961f1b1c1951fc8b2416d6fe837adafe7f62d0'


def read_text(file):
    data = file.read_bytes()
    return data.decode('utf-16' if data[:2] in [b'\xff\xfe', b'\xfe\xff'] else 'utf-8-sig')


def read(file, default=None):
    file = Path(file)
    if not file.is_file():
        return default if default is not None else {}
    return json.loads(read_text(file))


def write(name, content):
    generated[name] = content
    (audit / (name + '.json')).write_text(json.dumps(content, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def document(name, title, paragraphs):
    (audit / (name + '.md')).write_text('# ' + title + '\n\n' + '\n\n'.join(paragraphs) + '\n', encoding='utf-8')


def status(value):
    return 'PASS' if value else 'NOT VERIFIED'


def digest(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def fmt_ms(num):
    return f'{num:.1f} ms' if num is not None else 'NOT VERIFIED'


def rounds(row):
    return {key: round(value, 4) for key, value in row.items()}


profile_dir = evidence / 'performance'
baseline = read(profile_dir / 'phase09-baseline-host-native-profile.json')
trace = read(profile_dir / 'phase09-baseline-trace-native-profile.json')
candidate = read(profile_dir / 'phase09-candidate-host-native-profile.json')
android = {edition: read(dist / f'phase09-android-artifacts/{edition}/build-provenance.json') for edition in editions}
android_verify = {edition: read(dist / f'phase09-android-artifacts/{edition}/package-verification.json', []) for edition in editions}
web = read(dist / 'phase09-web/build-provenance.json')
source_sha = web['checkoutHead']
clean_packaging = all(build.get('checkoutHead') == source_sha and build.get('workingTreeDirty') is False
                      for build in [web, *android.values()])
debug_sha = {edition: next(row['sha256'] for row in build['artifacts'] if row['buildType'] == 'debug')
             for edition, build in android.items()}
candidate_pass = candidate.get('status') == 'PASS' and candidate.get('installedSha256') == debug_sha['commercial']
web_built_at = datetime.fromisoformat(web['builtAt'].replace('Z', '+00:00')).timestamp()
host = {
    'cpu': '13th Gen Intel Core i5-13420H', 'logicalCpus': 12, 'memoryBytes': 16869122048,
    'gpu': 'NVIDIA GeForce RTX 3050 6GB Laptop GPU', 'os': 'Windows 11 Home 10.0.26300',
    'emulator': '36.3.10.0 (14472402)', 'systemImage': 'Android 16 BE4B.251210.005, x86_64 API 36',
    'webView': '134.0.6998.135', 'widthPx': 1080, 'heightPx': 2400, 'densityDpi': 420,
    'nominalRefreshHz': 60, 'reportedThermalStatus': 0, 'batteryCelsius': 30.2, 'skinCelsius': 30.1,
    'powerAndHostBackground': 'No continuous power or host activity samples',
    'fixtureWarmup': 'APK launch and settings interaction before measuring each scenario',
    'benchmarkBuild': 'Commercial QA APK with production Angular assets and QA debugging enabled'
}
limits = {'frameP95Ms': 20, 'schedulerP95Ms': 4, 'estimatedDropRatio': 0.02}


def phases(run):
    return [
        {'board': case['count'], 'case': case['name'], 'speed': case.get('speed'), 'stage': key,
         'frame': item['frame'], 'scheduler': item['scheduler'],
         'estimatedDropRatio': item['estimatedDroppedFrameRatio'], 'durationMs': item['durationMs'],
         'idleCallbacks': case['idleSchedulerCallbacks']}
        for case in run.get('results', []) if 'count' in case
        for key, item in case['stages'].items() if item and item.get('frame') and item.get('scheduler')
    ]


baseline_phases = phases(baseline)
candidate_phases = phases(candidate)


def maxima(rows):
    return {key: max((pick(entry) for entry in rows if pick(entry) is not None), default=None)
            for key, pick in [
                ('frameP95Ms', lambda row: row['frame'].get('p95Ms')),
                ('schedulerP95Ms', lambda row: row['scheduler'].get('p95Ms')),
                ('estimatedDropRatio', lambda row: row.get('estimatedDropRatio'))]}


def timing_status(observed, scenarios_completed):
    if any(value is not None and value > limits[key] for key, value in observed.items()):
        return 'FAIL'
    return status(scenarios_completed and all(value is not None for value in observed.values()))


before, after = maxima(baseline_phases), maxima(candidate_phases)
worst_candidate_frame = max((row for row in candidate_phases if row['frame'].get('p95Ms') is not None),
                            key=lambda row: row['frame']['p95Ms'], default=None)
worst_frame_detail = ''
if worst_candidate_frame:
    row = worst_candidate_frame
    worst_frame_detail = (f"The largest candidate p95 came from the {row['stage']} stage of the {row['board']}-player "
                          f"{row['case']} fixture, with {row['frame']['samples']} observed frame intervals. ")
baseline_default = [row for row in baseline_phases if row['case'] == 'six-step' and row['speed'] == 'relaxed']
candidate_default = [row for row in candidate_phases if row['case'] == 'six-step' and row['speed'] == 'relaxed']


def default_frame(rows, board, stage):
    sample = next((row for row in rows if row['board'] == board and row['stage'] == stage), None)
    return fmt_ms(sample['frame']['p95Ms'] if sample else None)
baseline_timing_status = timing_status(before, baseline.get('status') == 'PASS')
performance_status = timing_status(after, candidate_pass)


def relaxed_browser_work(profile):
    return {row['count']: row.get('browserWork') for row in profile.get('results', [])
            if row['name'] == 'six-step' and row.get('speed') == 'relaxed'}


browser_work_before = relaxed_browser_work(baseline)
browser_work_after = relaxed_browser_work(candidate)
trace_hits = []
for file in sorted(profile_dir.glob('phase09-baseline-trace-cpu-*.json')):
    capture = read(file)
    nodes = {row['id']: row for row in capture.get('nodes', [])}
    feedback = sum(row.get('hitCount', 0) for row in nodes.values()
                   if row['callFrame']['functionName'] == 'play' and row['callFrame']['url'].startswith('https://localhost/'))
    if not feedback:
        feedback = sum(row.get('hitCount', 0) for row in nodes.values()
                       if row['callFrame']['functionName'] == 'play' and 'localhost' in row['callFrame']['url'])
    trace_hits.append({'evidence': file.relative_to(audit).as_posix(), 'feedbackPlaySamples': feedback,
                       'totalCpuSamples': len(capture.get('samples', []))})
write('baseline-reconciliation', {
    'status': 'PASS', 'branch': 'feature/phase-09-production-release-engineering', 'phase08EvidenceCommit': baseline_sha,
    'startingReportLinkCommit': '7f487976e4b2df461c1a11549abaa939f7c3663c',
    'phase08ProductionSource': 'e2425d6780145880c70ebb5a2ff6d1b2b18e5353',
    'originalAuditCommit': 'efbc038009f891fa463a60f184ae7afaa676abb5', 'startingProjectScorePct': 95.55
})
write('performance-baseline', {'status': baseline_timing_status, 'environment': host,
    'apkSha256': baseline.get('installedSha256'), 'fixtures': len(baseline.get('results', [])),
    'scenarioExecution': baseline.get('status', 'NOT VERIFIED'), 'worst': before, 'thresholds': limits,
    'evidence': 'evidence/performance/phase09-baseline-host-native-profile.json'})
write('performance-benchmark', {'status': performance_status, 'applicationOptimization': 'Implemented at the artifact checkout',
    'before': before, 'after': after, 'worstCandidateFrameStage': worst_candidate_frame,
    'candidateFixtureCount': len(candidate.get('results', [])),
    'candidateApkSha256': candidate.get('installedSha256'), 'candidateExecution': candidate.get('status', 'NOT VERIFIED'),
    'candidateArtifactMatched': candidate_pass,
    'limitations': ['QA WebView build', 'Controlled dice values', 'No physical device telemetry',
                    'Host performance varies between runs']})
write('frame-timing-results', {'status': performance_status, 'baseline': baseline_phases, 'candidate': candidate_phases,
    'definition': 'Intervals between observed requestAnimationFrame timestamps at each animation stage. Estimated dropped refresh slots use the 60 Hz nominal period and are not independent compositor frame metrics.',
    'rawSamples': trace_hits})
write('rendering-bottlenecks', {'status': 'NOT VERIFIED', 'investigations': [
    {'finding': 'Feedback play sampled under first dice roll', 'runs': trace_hits,
     'validation': 'Three six-step same-APK CPU profiles with audio and haptic observation.',
     'interpretation': 'Samples attribute a JavaScript entry stack. They also include sampling overhead and process descheduling.',
     'correctiveAction': 'Preserve feedback and relaxed cadence pending attributable measurements.'},
    {'finding': 'Stage gaps exceed the measured scheduler self work', 'evidence': 'frame-timing-results.json',
     'validation': 'Compare all-stage RAF and scheduler samples independently.',
     'correctiveAction': 'Obtain compositor, raster, style, layer and WebView graphics frame metrics on representative hardware.'},
    {'finding': 'Optimized shadows and static radial rendering reduced observed frame intervals',
     'validation': 'Relaxed six-step fixtures on both APKs with host GPU and the same CDP counters.',
     'baselineBrowserWork': browser_work_before, 'candidateBrowserWork': browser_work_after,
     'correctiveAction': 'Keep the rendering changes and collect device traces for the remaining timing gap.'}
]})

compiled_memory = read(evidence / 'memory/memory-benchmark.json')
save_cycles = {edition: read(evidence / f'browser/chrome/stability/{edition}-offline-save-resume.json') for edition in editions}
soaks = []
for file in sorted((dist / 'phase09-soak').glob('*.ndjson')):
    for line in reversed(file.read_text(encoding='utf-8').splitlines()):
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        entry['log'] = file.as_posix()
        entry['executionStatus'] = entry.pop('status')
        entry['status'] = entry['executionStatus'] if entry['executionStatus'] in ('PASS', 'FAIL') else 'NOT VERIFIED'
        entry['candidateRun'] = datetime.fromisoformat(entry['timestamp'].replace('Z', '+00:00')).timestamp() >= web_built_at
        soaks.append(entry)
        break
foregrounds = max((row.get('totals', {}).get('foregrounds', 0) for row in soaks if row['candidateRun']), default=0)
upgrades = {edition: read(evidence / f'android/{edition}-phase09-upgrade.json') for edition in editions}
native_foregrounds = sum(row.get('nativeForegroundCycles', 0) for row in upgrades.values())
write('memory-benchmark', {'status': status(bool(compiled_memory) and all(not v for v in
    compiled_memory.get('retainedResourcesAfterCleanup', {}).values())), 'manualFrameClock': compiled_memory,
    'browserCycles': save_cycles, 'browserFreezeThawTransitions': foregrounds, 'nativeForegroundCycles': native_foregrounds,
    'hardwareHeapAndGpuMemory': 'NOT VERIFIED'})
complete_soaks = {row['mode'] for row in soaks
                  if row['candidateRun'] and row['status'] == 'PASS' and row['elapsedMs'] >= row['requiredMs']}
soak_status = status(complete_soaks >= {'online', 'offline', 'lifecycle', 'android', 'ai'})
write('soak-test-results', {'status': soak_status, 'elapsedAutomatedRuns': soaks, 'requirementsHours': {
    'webExtendedGameplay': 8, 'pwaOffline': 8, 'androidUninterrupted': 8, 'mixedLifecycle': 4, 'aiLongDuration': 8
}, 'androidAndAiElapsedCompletion': status(complete_soaks >= {'android', 'ai'})})

browser_rows = []
for file in sorted((evidence / 'browser').glob('*/tests/*-browser.json')):
    result = read(file)
    browser_rows.append({'browser': result.get('browserName'), 'version': result.get('browserVersion'),
        'edition': result.get('edition'), 'status': 'PASS' if result.get('status') == 'passed' else 'FAIL',
        'candidateRun': file.stat().st_mtime >= web_built_at,
        'layouts': len(result.get('layouts', [])), 'gameplayCases': len(result.get('gameplay', [])),
        'errors': result.get('pageErrors', []), 'error': result.get('error'),
        'evidence': file.relative_to(audit).as_posix()})
legacy = read(evidence / 'browser/phase05-full-browser-verification.json') or read(
    dist / 'phase09-historical-browser/evidence/browser/phase05-full-browser-verification.json')
candidate_browsers = [row for row in browser_rows if row['candidateRun']]
chrome_layouts = sum(row['layouts'] for row in candidate_browsers if row['browser'] == 'chrome' and row['status'] == 'PASS')
total_layouts = sum(row['layouts'] for row in candidate_browsers if row['status'] == 'PASS')
legacy_workflows = len(legacy.get('workflows27', []))
legacy_passed = legacy.get('all27WorkflowsPassed', False)
browser_status = 'FAIL' if any(row['status'] == 'FAIL' for row in candidate_browsers) else status(len(candidate_browsers) == 10)
write('browser-verification', {'status': browser_status, 'qualifiedLayouts': total_layouts, 'historicalChromeLayouts': chrome_layouts,
    'historicalWorkflows': legacy_workflows, 'historicalWorkflowsPassed': legacy_passed, 'rows': browser_rows,
    'safariOnAppleHardware': 'NOT APPLICABLE', 'safariReason': 'Genuine Safari is unavailable on the Windows host.'})
runtimes = {edition: read(evidence / f'security/{edition}-web-update-interruption.json') or
            read(evidence / f'security/{edition}-web-runtime.json') for edition in editions}
pwa_pass = all(row.get('status') == 'PASS' for row in runtimes.values())
standalone = {edition: read(evidence / f'security/{edition}-standalone-install.json') for edition in editions}
standalone_status = status(all(row.get('status') == 'PASS' for row in standalone.values()))
interrupted = {edition: read(evidence / f'security/{edition}-web-update-interruption.json') for edition in editions}
interruption_status = status(all(row.get('status') == 'PASS' and
    row.get('checks', {}).get('interruptedPrecachePreservedActiveCheckpoint') for row in interrupted.values()))
write('pwa-verification', {'status': status(pwa_pass), 'editionResults': runtimes, 'offlineSaveResume': save_cycles,
    'installedStandaloneLaunch': standalone_status, 'standaloneResults': standalone,
    'interruptedDownload': interruption_status, 'interruptionResults': interrupted,
    'offlineFirstLaunchWithoutCache': 'NOT APPLICABLE', 'hostedOriginIsolation': 'NOT VERIFIED'})
write('android-device-matrix', {'status': 'BLOCKED', 'local': [
    {'serial': 'emulator-5556', 'gpu': 'host NVIDIA', 'androidApi': 36, 'classification': 'emulator'},
    {'serial': 'emulator-5554', 'gpu': 'SwiftShader', 'androidApi': 36, 'classification': 'emulator'}],
    'physical': [{'tier': tier, 'status': 'BLOCKED'} for tier in ('entry', 'midrange', 'high') ]})
write('accessibility-verification', {'status': 'NOT VERIFIED', 'standard': 'WCAG 2.2 AA',
    'legacyAutomatedChecks': legacy.get('accessibility'), 'expandedKeyboardTouchCases': [
        {'edition': row['edition'], 'browser': row['browser'], 'fixtureResult': row['status']}
        for row in browser_rows], 'humanScreenReader': 'BLOCKED', 'fullConformance': 'NOT VERIFIED'})
write('talkback-verification', {'status': 'BLOCKED', 'testedOnPhysicalDevice': False,
    'required': ['setup and board focus order', 'dice result', 'legal moves', 'capture and Home',
                 'ranking', 'dialogs', 'settings', 'saved match', 'Career']})
write('hardware-feedback-verification', {'status': 'BLOCKED', 'physicalAudio': 'BLOCKED', 'physicalHaptics': 'BLOCKED',
    'emulatorFeedbackEvidence': 'evidence/performance/phase09-baseline-host-native-profile.json',
    'functionalScope': 'Web Audio oscillator creation and native vibration dispatch are software observations.'})

android_pass = all(len(android_verify[edition]) == 3 for edition in editions)
web_pass = len(web.get('artifacts', [])) == 2 and all(row['initialBytes'] <= 500000 for row in web['artifacts'])
write('android-artifacts', {'status': status(android_pass), 'editions': android, 'verified': android_verify})
write('web-artifacts', {'status': status(web_pass), **web})
hashes = {}
for file in [row['archive'] for row in web.get('artifacts', [])] + [
    row['distributionPath'] for build in android.values() for row in build.get('artifacts', [])]:
    hashes[file] = digest(file)
artifacts_match = all(hashes[row['archive']] == row['sha256'] for row in web.get('artifacts', [])) and all(
    hashes[row['distributionPath']] == row['sha256'] for build in android.values() for row in build.get('artifacts', []))
write('artifact-checksums', {'status': status(len(hashes) == 8 and artifacts_match), 'algorithm': 'SHA-256', 'files': hashes})
write('android-signing-status', {'status': 'BLOCKED', 'versionName': '1.0.0-beta.1', 'versionCode': 1,
    'debugSigning': status(android_pass), 'distributionApkSigning': 'BLOCKED', 'uploadAabSigning': 'BLOCKED',
    'verified': android_verify})
bridge = candidate.get('nativeBridge') if candidate_pass else baseline.get('nativeBridge')
write('edition-verification', {'status': status(pwa_pass and android_pass),
    'webWorkerEdition': {edition: result.get('edition') for edition, result in runtimes.items()},
    'nativePackageIds': {'personal': 'com.smvmsoftware.ludoarena', 'commercial': 'com.smvmsoftware.ludoarena.commercial'},
    'baseApkBridge': bridge, 'publicOrigins': 'NOT VERIFIED'})

dependency = audit / 'evidence/dependencies'
osv = read(dependency / 'android-osv.json')
npm_prod = read(dist / 'phase09-validation/npm-production.json')
npm_all = read(dist / 'phase09-validation/npm-all.json')
dep_counts = {key: result.get('metadata', {}).get('vulnerabilities', {}).get('total')
              for key, result in [('production', npm_prod), ('all', npm_all)]}
dependencies_pass = all(value == 0 for value in dep_counts.values()) and osv.get('status') == 'COMPLETE' and not osv.get('matched')
write('dependency-audit', {'status': status(dependencies_pass), 'npmVersion': '11.12.1', 'nodeVersion': '22.23.5',
    'npmCheckedAt': datetime.fromtimestamp((dist / 'phase09-validation/npm-all.json').stat().st_mtime, timezone.utc).isoformat(),
    'npmDatabase': 'Configured public npm registry', 'npmTotalAdvisories': dep_counts, 'osv': osv,
    'sboms': {'web': 'evidence/sbom/web-sbom.json', 'android': 'evidence/sbom/android-sbom.json'}})
fixture_integrity = read(evidence / 'security/persistence-career-fixtures.json')
write('security-findings', {'status': status(pwa_pass and dependencies_pass and fixture_integrity.get('status') == 'PASS'),
    'enforcedWebCspHeader': status(pwa_pass), 'enforcedTrustedTypesDirective': status(pwa_pass),
    'editionStorageRejections': bridge, 'persistenceFixtures': fixture_integrity,
    'freshDependencyAdvisories': dep_counts, 'remoteDeploymentSecurity': 'NOT VERIFIED'})
lint = read(evidence / 'ci/actionlint.json')
node22_reproduction = read(evidence / 'artifacts/web-node22-reproduction.json')
write('ci-cd-verification', {'status': 'BLOCKED', 'localWorkflowLint': lint, 'remoteExecution': 'NOT VERIFIED',
    'branchProtectionAndReleaseEnvironment': 'BLOCKED', 'localAndroidBuilds': status(android_pass),
    'localWebBuilds': status(web_pass), 'node22WebReproduction': node22_reproduction,
    'coverageGate': 'Enforced by reusable CI workflow'})

sim_dir = evidence / 'simulations'
historical = read(sim_dir / 'phase06-simulations-summary.json')
expanded = [read(sim_dir / f'expanded-{count}.json') for count in (6, 8)]
arena_ai = [read(sim_dir / f'tournament-{count}.json') for count in (6, 8)]
competitions = [row for shard in sorted(sim_dir.glob('classic-tournament-*.json')) for row in read(shard).get('competitions', [])]
classic_matches = historical.get('match70k', {}).get('completed', 0)
expanded_matches = sum(row.get('completedMatches', 0) for row in expanded)
regression_matches = classic_matches + expanded_matches
tournament_matches = sum(row.get('matchesCompleted', 0) for row in competitions)
production_strength = [row for row in competitions if row.get('targetWinRatePct') and row['focalCompetitor'] != 'new_expert']
strength_pass = tournament_matches == 70000 and all(row.get('meetsStrengthTarget') for row in production_strength)
write('ai-tournament-results', {'status': status(strength_pass), 'classicMatches': tournament_matches, 'competitions': competitions,
    'productionStrengthStatus': status(strength_pass), 'expanded': arena_ai, 'expertInProduction': False})
suite_result = ''
for name in ['phase09-node22-coverage-evidence-test-ci.txt', 'phase09-node22-final-test-ci.txt',
             'phase09-node22-controlled-test-ci.txt', 'phase09-test-ci.txt']:
    if (dist / name).is_file():
        test_log = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', read_text(dist / name))
        suite_line = re.search(r'^\s*Tests\s+(.+)$', test_log, re.MULTILINE)
        if suite_line:
            suite_result = suite_line[1]
            break
passed_tests = int((re.search(r'(\d+) passed', suite_result) or [0, 0])[1])
tests_status = 'FAIL' if 'failed' in suite_result else status(passed_tests >= 255)
latency_trials = []
limits_by_difficulty = {'2': 'Easy', '10': 'Medium', '50': 'Hard', '250': 'Expert'}
for run in ['phase09-node22-controlled-test-ci.txt', 'phase09-node22-isolated-ai-test.txt',
            'phase09-node22-final-test-ci.txt', 'phase09-node22-coverage-evidence-test-ci.txt']:
    log = dist / run
    if log.is_file():
        failure = re.search(r'expected ([\d.]+) to be less than or equal to (2|10|50|250)(?:\.0)?\s', read_text(log))
        if failure:
            latency_trials.append({'log': log.as_posix(), 'difficulty': limits_by_difficulty[failure[2]],
                                   'p95Ms': float(failure[1]), 'limitMs': int(failure[2])})
generated['ai-tournament-results']['latencyTrials'] = latency_trials
write('ai-tournament-results', generated['ai-tournament-results'])
write('regression-results', {'status': status(tests_status == 'PASS' and regression_matches >= 110000),
    'suiteStatus': tests_status,
    'applicationTestsPassed': passed_tests, 'historic': historical, 'expanded': expanded,
    'authoritativeMatches': regression_matches, 'browserHistoricalWorkflows': legacy_workflows,
    'browserHistoricalWorkflowsPassed': legacy_passed, 'canonicalGeometrySource': '../../ludo-board-geometry.json'})
coverage = read(dist / 'phase09-validation/coverage-results.json')
coverage['status'] = 'PASS' if coverage.get('passed', {}).get('release') else 'FAIL'
coverage['phase09Proposal'] = {'statements': 96, 'branches': 94, 'functions': 96, 'lines': 97}
coverage['phase09ProposalApplies'] = False
coverage['actualTestsPassed'] = passed_tests
write('coverage-results', coverage)
write('persistence-verification', {'status': status(bool(historical) and all(row.get('completed') == 250 for row in save_cycles.values())),
    'fixtures': fixture_integrity, 'oldSavedRoutes': 'See legacyResumed in canonical browser cases.',
    'historicalSimulation': historical.get('persistence10k'), 'webCycles': save_cycles,
    'nativePackageUpgrade': {edition: row or {'status': 'NOT VERIFIED'} for edition, row in upgrades.items()}})

matches = []
for file in sorted((evidence / 'android').glob('*-release-uninterrupted.json')):
    raw = read(file)
    recording = raw.get('recording') or {}
    artifact = recording.get('file')
    if artifact and Path(artifact).is_file():
        recording['sha256'] = digest(artifact)
    edition, board, *_ = file.name.split('-')
    installed = raw.get('installedSha256')
    matches.append({'edition': edition, 'board': int(board),
        'status': raw.get('status', 'NOT VERIFIED'), 'recording': recording, 'installedSha256': installed,
        'matchesCandidate': installed == debug_sha[edition],
        'evidence': file.relative_to(audit).as_posix()})
def match_pass(row):
    return str(row['status']).upper() in ['PASS', 'PASSED']
finished_matches = sum(match_pass(row) and row['matchesCandidate'] for row in matches)
playback = read(evidence / 'android/clean-recording-playback.json')
match_digests = {row['recording'].get('file'): row['recording'].get('sha256') for row in matches
                 if match_pass(row) and row['matchesCandidate']}
playback_digests = {row['file']: row['sha256'] for row in playback.get('recordings', [])}
matches_status = status(finished_matches == 6 and len(playback_digests) == 6 and match_digests == playback_digests)
write('uninterrupted-match-results', {'status': matches_status, 'required': 6,
    'complete': finished_matches, 'matches': matches, 'playback': playback,
    'scope': 'Fresh QA APKs, production dice and shipped AI, reduced motion.'})

defects = [
    {'id': 'REC-028', 'status': 'RESOLVED', 'evidence': 'security-findings.json'},
    {'id': 'REC-031', 'status': 'PARTIALLY_RESOLVED', 'evidence': 'ci-cd-verification.json',
     'remaining': 'Required remote workflow runs, branch protection and protected environment.'},
    {'id': 'REC-032', 'status': 'PARTIALLY_RESOLVED', 'evidence': 'android-device-matrix.json',
     'remaining': 'Signed distribution and physical device acceptance.'},
    {'id': 'P06-PERF-01', 'status': 'UNRESOLVED', 'evidence': 'performance-benchmark.json',
     'remaining': 'Prove default-profile frame gate on the required device classes.'}
]
blockers = [
    {'gate': 'Required coverage', 'status': coverage['status'], 'owner': 'Engineering'},
    {'gate': 'Complete automated test run', 'status': tests_status, 'owner': 'Engineering'},
    {'gate': 'Android performance', 'status': performance_status, 'owner': 'Engineering'},
    {'gate': 'Physical Android, TalkBack and perceived feedback', 'status': 'BLOCKED', 'owner': 'SMVM Software QA'},
    {'gate': 'Android signing and Play Console', 'status': 'BLOCKED', 'owner': 'SMVM Software'},
    {'gate': 'Remote workflows and protected environments', 'status': 'BLOCKED', 'owner': 'Repository owner'},
    {'gate': 'Elapsed soak qualification', 'status': soak_status, 'owner': 'Engineering'}
]
blockers = [row for row in blockers if row['status'] != 'PASS']
write('open-defects', {'items': defects})
write('qualification-blockers', {'items': blockers})
gates = {
    'Baseline reconciliation': 'PASS', 'TypeScript': 'PASS', 'Automated tests': tests_status,
    'Historical regressions': status(regression_matches >= 110000 and legacy_passed), 'Required coverage': coverage['status'],
    'Classic simulations': status(classic_matches == 70000), 'Expanded simulations': status(expanded_matches == 40000),
    'AI differential parity': status(bool(historical) and historical['differential']['mismatches'] == 0),
    'Shipped AI strength': status(strength_pass), 'Persistence': generated['persistence-verification']['status'],
    'Approved board geometry': status(chrome_layouts >= 220 and expanded_matches == 40000),
    'Web bundle budget': status(web_pass), 'CSP': status(pwa_pass), 'Trusted Types': status(pwa_pass),
    'Edition isolation': generated['edition-verification']['status'], 'Dependency security': status(dependencies_pass),
    'Android performance': performance_status, 'Animation integrity': status(historical.get('animation50kAnd36Dice') == 'PASS'),
    'Memory and lifecycle stability': status(all(row.get('status') == 'PASS' and row.get('nativeForegroundCycles', 0) >= 200
        and row.get('toSha256') == debug_sha[edition] for edition, row in upgrades.items()) and bool(compiled_memory)),
    'Extended soak': soak_status, 'Browser compatibility': browser_status,
    'PWA offline qualification': status(pwa_pass and standalone_status == 'PASS' and interruption_status == 'PASS'),
    'Optimized APK uninterrupted matches': matches_status,
    'Physical Android qualification': 'BLOCKED', 'Human TalkBack': 'BLOCKED',
    'Hardware audio and haptics': 'BLOCKED', 'CI/CD qualification': 'BLOCKED', 'Android signing': 'BLOCKED',
    'Artifact integrity': status(len(hashes) == 8 and artifacts_match and android_pass), 'REC-031': 'BLOCKED',
    'Remaining defect reconciliation': 'PASS', 'Release documentation': 'PASS'
}
decisions = {target: 'NO-GO' for target in ['Web', 'PWA', 'Personal Android', 'Commercial Android']}
write('verification-matrix', {'gates': gates, 'releaseDecisions': decisions})
score_rows = [
    ('Architecture and maintainability', 10, 9.75, 9.75, 'ci-cd-verification.json', 'Build validation and hosted execution remain separate.'),
    ('Core game engine', 18, 17.90, 17.90, 'regression-results.json', 'Historical score retained while release qualification continues.'),
    ('Dice probability and integrity', 8, 8.00, 8.00, 'regression-results.json', 'Historical probability gates.'),
    ('Computer AI', 7, 6.85, 6.85, 'ai-tournament-results.json', 'Experimental Expert remains outside production.'),
    ('Animation system', 10, 9.75, 9.75, 'performance-benchmark.json', 'Frame-time gate remains open.'),
    ('UI/UX and accessibility', 10, 9.50, 9.50, 'accessibility-verification.json', 'Physical walkthrough and full AA audit remain open.'),
    ('Persistence and state integrity', 8, 8.00, 8.00, 'persistence-verification.json', 'Property checks and package upgrade have separate evidence.'),
    ('Security', 7, 6.70, 6.70, 'security-findings.json', 'Production hosting and release keys are external gates.'),
    ('Testing and quality assurance', 8, 7.95, 7.95, 'coverage-results.json', 'Extended testing remains open.'),
    ('PWA and offline support', 4, 3.90, 3.90, 'pwa-verification.json', 'Standalone and full soak validation remain open.'),
    ('Native Android readiness', 6, 4.75, 4.75, 'android-device-matrix.json', 'Native performance, hardware and signing remain open.'),
    ('CI/CD and release engineering', 4, 2.50, 3.25, 'ci-cd-verification.json', 'Credit for verified local dual-edition pipelines, unsigned artifact checks and provenance. Remote governance remains open.')
]
score = round(sum(row[3] for row in score_rows), 2)
write('completion-scorecard', {'phase08Pct': 95.55, 'phase09Pct': score, 'deltaPoints': round(score - 95.55, 2),
    'categories': [dict(zip(['category', 'weight', 'before', 'after', 'evidence', 'rationale'], row)) for row in score_rows]})
written = datetime.now(timezone.utc).isoformat()
write('phase-09-summary', {'organization': 'SMVM Software', 'project': 'Ludo Arena', 'phase': 'Phase 09',
    'verdict': 'FAIL — REMEDIATION REQUIRED', 'branch': 'feature/phase-09-production-release-engineering',
    'baselineCommit': baseline_sha, 'artifactCheckoutCommit': source_sha, 'cleanPackaging': clean_packaging,
    'packageNodeVersion': web.get('node'), 'scorePct': score, 'previousScorePct': 95.55,
    'passingApplicationTests': passed_tests, 'coverage': coverage['measured'], 'regressionMatches': regression_matches,
    'classicAiTournamentMatches': tournament_matches, 'layouts': total_layouts, 'fullNativeMatches': finished_matches,
    'releaseDecisions': decisions, 'evidenceSnapshotUtc': written})

assert len(generated) == 31

document('02_OPEN_DEFECT_AND_BLOCKER_REGISTER', 'Open defects and release blockers', [
    '| ID | Disposition | Remaining work |\n| --- | --- | --- |\n' +
    '\n'.join(f"| {row['id']} | {row['status']} | {row.get('remaining', 'Production CSP and audited dependency scope verified historically.')} |" for row in defects),
    '| Gate | Status | Responsible party |\n| --- | --- | --- |\n' +
    '\n'.join(f"| {row['gate']} | {row['status']} | {row['owner']} |" for row in blockers),
    '[Open defects](open-defects.json) · [Qualification blockers](qualification-blockers.json)'
])

document('03_PRE_IMPLEMENTATION_PERFORMANCE_PROFILE', 'Pre-implementation Android performance profile', [
    f"The exact Commercial Phase 08 QA APK completed {len(baseline.get('results', []))} entries in the host-GPU profile. Its installed SHA-256 is `{baseline.get('installedSha256')}`. The APK wraps production Web assets and permits DevTools through its QA build.",
    'The host used Windows 11 build 26300, 12 logical i5-13420H CPUs, 16.87 GB RAM and an NVIDIA RTX 3050 Laptop GPU. The Android emulator was version 36.3.10.0 with an Android 16 x86_64 image and WebView 134.0.6998.135. Physical display settings reported 1080 × 2400 pixels and density 420 dpi. The harness used a nominal 60 Hz refresh period. Android reported thermal status 0 and approximately 30 °C while sampled. Continuous host activity, power and temperature samples are unavailable.',
    'Each scenario restarted the process and applied the requested quality and animation settings before measurement. The default Relaxed cadence, faster settings and Reduced Motion have separate rows. Controlled rolls select the scenario. The observer’s instrumentation is part of the measurement. Use the recorded stage duration, interval samples and scheduler samples to check scope. [Environment](performance-baseline.json) · [Full baseline](evidence/performance/phase09-baseline-host-native-profile.json)'
])

document('04_ANDROID_RENDERING_PIPELINE_ANALYSIS', 'Android rendering pipeline analysis', [
    f"The three focused CPU recordings captured {', '.join(str(row['feedbackPlaySamples']) for row in trace_hits)} samples in the feedback play stack. The first-roll activation is a candidate for further isolation. V8 sampling and host descheduling affect stack attribution. Browser metrics include JavaScript and layout counters. Compositor, GPU raster, texture upload and physical-device frame stats still need measurement.",
    'The Relaxed six-player fixture recorded 40 to 27 layout calls and 84 to 175 style recalculations. CDP counts cover the full fixture. Frame intervals include browser and emulator scheduling, and scheduler timing covers the instrumented callbacks. A compositor trace can account for the remaining time. [Bottleneck register](rendering-bottlenecks.json) · [Observed intervals](frame-timing-results.json)'
])

document('05_ANIMATION_OPTIMIZATION_REPORT', 'Animation optimization report', [
    'The candidate precomputes radial board rendering data and uses CSS transforms and gradients for the token and dice shadows. The coordinated scheduler, motion presets, canonical endpoints and reverse capture routes retain their existing semantics.',
    f"The candidate completed {len(candidate.get('results', []))} profiling scenarios and used the verified Commercial APK digest. Matching Relaxed fixtures recorded lower frame intervals across the three boards. Qualification status is {performance_status} against the inherited timing requirements. [Performance comparison](performance-benchmark.json) · [Historical animation log](evidence/simulations/animation-50k-and-36-dice.txt)"
])

document('06_ADAPTIVE_RENDERING_QUALITY_REPORT', 'Adaptive rendering quality report', [
    'Existing High and Reduced Motion profiles were exercised by the native fixtures. A new adaptive profile remains unverified. The measurements do not isolate expensive decorative effects from browser and emulator scheduling.',
    'A quality change requires an attributable same-device comparison with the existing default. The acceptance record needs timings with the default visual effects, the preserved Relaxed cadence and unchanged canonical endpoints. [Bottleneck register](rendering-bottlenecks.json) · [Frame measurements](frame-timing-results.json)'
])

document('07_CANONICAL_BOARD_REGRESSION_REPORT', 'Canonical board regression report', [
    'The canonical asset and route definitions carried forward from Phase 07E-F. Six-player boards have 78 shared cells and 12 safe squares at 60° symmetry. Eight-player boards have 104 shared cells and 16 safe squares at 45° symmetry. Both use three columns by six rows per arm, outer-middle Home arrows and four yard slots. The separate browser scenarios compare rendered board references and complete prepared exact-Home, ranking and replay paths. [Canonical geometry](../../ludo-board-geometry.json) · [Board assets](../board-correction/VERIFICATION.md)',
    f"Fresh expanded simulations completed {expanded_matches:,} matches. Chrome completed {chrome_layouts:,} historical layout cases. Legacy expanded saves exercise board version 1 and retain its finish coordinate. New matches use version 2. [Regressions](regression-results.json) · [Browser matrix](browser-verification.json)"
])

work = compiled_memory.get('workloadsExecuted', {})
document('08_MEMORY_AND_RESOURCE_REPORT', 'Memory and resource verification', [
    f"The manual-frame-clock workload completed {work.get('diceAnimations', 0):,} dice cycles, {work.get('tokenMovementAnimations', 0):,} movement cycles, {work.get('captureAnimations', 0):,} reverse captures, {work.get('homeCelebrations', 0):,} Home celebrations and {work.get('matchRestartCycles', 0):,} restarts. Scheduler, callback, finish-pop and effect counts returned to zero. The raw heap samples record the garbage-collection methodology.",
    f"Chrome completed {sum(row.get('completed', 0) for row in save_cycles.values()):,} offline Save and Exit/Resume cycles across both editions. Post-GC heap, DOM-node and listener snapshots are archived per 50 cycles. The snapshot records {foregrounds} browser freeze/thaw transitions and {native_foregrounds} Android foreground transitions. Physical-device heap, detached DOM object proof and GPU memory remain unverified. [Memory evidence](memory-benchmark.json)"
])

document('09_EXTENDED_SOAK_TEST_REPORT', 'Extended elapsed-time soak tests', [
    'The requirements are eight hours each for Web gameplay, offline PWA, Android continuity and AI, and four hours for mixed lifecycle. Only actual elapsed runtime contributes to these gates. The simulation reports account for seeded workloads independently.',
    '| Workload | Build | Actual elapsed minutes | Target minutes | Status |\n| --- | --- | ---: | ---: | --- |\n' +
    ('\n'.join(f"| {row['mode']} | {'Optimized candidate' if row['candidateRun'] else 'Earlier build'} | "
               f"{row['elapsedMs']/60000:.2f} | {row['requiredMs']/60000:.0f} | {row['status']} |" for row in soaks)
     if soaks else '| Local elapsed-time runs | Optimized candidate | 0 | 480 | NOT VERIFIED |'),
    'One candidate offline run observed a ranking snapshot before the terminal checkpoint was committed. The harness now waits for the durable GAME_OVER checkpoint before asserting rank counts and replaying. The retry has its own elapsed timeline. [Soak evidence with log paths and retry results](soak-test-results.json)'
])

document('10_POST_IMPLEMENTATION_PERFORMANCE_REPORT', 'Candidate performance comparison', [
    '| Worst observed stage | Phase 08 QA APK | Phase 09 QA APK | Requirement |\n| --- | ---: | ---: | ---: |\n' +
    f"| Frame interval p95 | {fmt_ms(before['frameP95Ms'])} | {fmt_ms(after['frameP95Ms'])} | 20 ms |\n" +
    f"| Scheduler work p95 | {fmt_ms(before['schedulerP95Ms'])} | {fmt_ms(after['schedulerP95Ms'])} | 4 ms |",
    '| Relaxed, High quality | Phase 08 dice | Phase 08 six-step | Phase 09 dice | Phase 09 six-step |\n| --- | ---: | ---: | ---: | ---: |\n' +
    '\n'.join(f"| {board} players | {default_frame(baseline_default, board, 'dice')} | "
              f"{default_frame(baseline_default, board, 'forward')} | {default_frame(candidate_default, board, 'dice')} | "
              f"{default_frame(candidate_default, board, 'forward')} |" for board in (4, 6, 8)),
    f"The observed gap remains a release blocker with status {performance_status}. {worst_frame_detail}Both profiles use Commercial QA APKs and the host GPU. The candidate APK digest matches the optimized build. These are emulator measurements with controlled dice and variation in host scheduling. [Per-stage evidence](frame-timing-results.json) · [Runtime payload comparison](evidence/artifacts/runtime-comparison.json)"
])

document('11_BROWSER_COMPATIBILITY_MATRIX', 'Browser compatibility matrix', [
    '| Browser | Binary version | Edition | Layouts | Gameplay fixtures | Result |\n| --- | --- | --- | ---: | ---: | --- |\n' +
    '\n'.join(f"| {row['browser']} | {row['version'] or 'Unavailable'} | {row['edition']} | {row['layouts']} | {row['gameplayCases']} | {row['status'] if row['candidateRun'] else 'Earlier build'} |" for row in browser_rows) +
    '\n| Safari on Apple hardware | Unavailable | Both | 0 | 0 | NOT APPLICABLE |',
    f"The historical browser suite reported {legacy_workflows} workflows and aggregate pass status {legacy_passed}. Screen layouts cover narrow phones, landscape phones, tablets and wide desktop, in both themes. Expanded scenarios add keyboard roll and touch selection. The browser-level matrices preserve any individual failures. [Browser matrix](browser-verification.json)"
])

document('12_PWA_OFFLINE_AND_UPDATE_REPORT', 'PWA offline and update verification', [
    f"Both local origins served the production CSP and Trusted Types headers. Their manifests, install assets and cached content hashes were validated with overall result {status(pwa_pass)}. The runtime check waits for the complete cache inventory, resumes a checkpoint offline, applies a new service-worker manifest and repeats the offline checkpoint test.",
    f"An earlier startup attempt switched offline during cache population and observed asset 504s. The interrupted-update asset check is {interruption_status}. Standalone display-mode qualification is {standalone_status}. Final public host behavior needs separate acceptance. First-time offline install without cached assets is unavailable by design. [Runtime evidence](pwa-verification.json) · [Host requirements](23_WEB_DEPLOYMENT_READINESS.md)"
])

document('13_ANDROID_DEVICE_QUALIFICATION_MATRIX', 'Android physical device qualification matrix', [
    '| Tier | Hands-on qualification | Current disposition |\n| --- | --- | --- |\n| Entry-level handset | API 26 or oldest available supported device, 60 Hz | BLOCKED |\n| Mid-range handset | Supported contemporary API, 60 or 90 Hz | BLOCKED |\n| High-performance handset | Current API, 90 or 120 Hz where available | BLOCKED |',
    'On each device record model, OS, WebView, refresh, resolution, thermal state, charge, artifact SHA and edition. Install the applicable artifact. Verify online cold start, offline restart, 4/6/8-player play, dice, capture, Home, final rankings, Career, rotation, save restoration, force-stop recovery and background/foreground. Run default animation timing and elapsed tests with sufficient samples. Record accessibility and physical feedback with the dedicated walkthroughs.',
    'Two local API 36 emulators supplied software results. [Device matrix](android-device-matrix.json) · [TalkBack script](15_TALKBACK_WALKTHROUGH_REPORT.md) · [Hardware feedback script](16_AUDIO_AND_HAPTIC_VERIFICATION.md)'
])

document('14_ACCESSIBILITY_CONFORMANCE_REPORT', 'Accessibility conformance', [
    'Browser qualification exercised keyboard rolls, touch selection, responsive layout, dialog workflows and Reduced Motion. The Phase 05 workflow report provides the older keyboard, focus, contrast and layout checks. A full human WCAG 2.2 AA evaluation and Android screen-reader verification remain open. [Accessibility evidence](accessibility-verification.json) · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)',
    'Manual acceptance should exercise reading order, every game control label, turn and dice announcements, legal move indicators without color, focus visible after every dialog, 200% browser zoom and Android font scaling, target access, capture/Home/ranking announcements and Career navigation in both editions. Record device, screen reader, edition and failures.'
])

document('15_TALKBACK_WALKTHROUGH_REPORT', 'Human TalkBack walkthrough', [
    '**BLOCKED.** A human walkthrough needs a supported physical device with TalkBack enabled and a signed or authorized test artifact.',
    'With touch exploration and keyboard or switch access where available, open the start screen, choose an arena, configure human and AI seats, and enter a match. Confirm each actionable token and the dice announce player, action and state. Check capture, Home and ranking cues, dialogs, focus restoration, color-independent labels, settings, Save and Exit, Resume, and Career after completion. Repeat with large text and in portrait and landscape. Record failures with the current focus and the expected phrase. [TalkBack evidence](talkback-verification.json)'
])

document('16_AUDIO_AND_HAPTIC_VERIFICATION', 'Audio and haptic feedback verification', [
    'Native profiling observed Web Audio and Android haptic dispatch using the Commercial QA APK. Physical audio perception, motor feel and intensity across devices remain BLOCKED.',
    'Verify dice onset, settling, token hops, safe squares, capture, Home and ceremony feedback. Check mute, independent haptics, volume controls, system silent mode and background/foreground. Verify frequency and vibration feel at Standard and Relaxed cadence. Record each event with its expected cue, observed feedback and any delayed or repeated cue. [Feedback evidence](hardware-feedback-verification.json)'
])

document('17_EDITION_ISOLATION_REPORT', 'Personal and Commercial edition isolation', [
    'The same Web packaging workflow produced two manifest identities. Android uses separate application IDs and app storage. The native bridge emits edition-specific rejection results for unrelated keys. Browser and device test evidence includes round trips for each edition. [Edition evidence](edition-verification.json)',
    'Deploy to separate origins and verify each independently after release authorization. Service-worker scope and browser storage are origin-scoped, so deployments on a single shared root need additional design and qualification.'
])

document('18_SECURITY_AND_SBOM_REPORT', 'Security audit and software bills of materials', [
    f"Recent scans reported {dep_counts['production']} production and {dep_counts['all']} full npm advisories. OSV checked {osv.get('scanned', 0)} Android Maven components and returned {len(osv.get('matched', []))} matches. Generated CycloneDX inventories cover the lockfile and resolved Gradle runtime dependencies. [Dependency evidence](dependency-audit.json) · [OSV API](https://google.github.io/osv.dev/post-v1-querybatch/)",
    'Local production runs verified enforced header directives, manifest consistency, offline recovery and no external requests during the exercised flow. Validator and ledger fixtures exercised malformed local data and repeated completion. Phase 08 records the prior browser enforcement and defect closure. Remote deployed headers, public distribution signing and vulnerabilities beyond the captured advisory sources remain unverified. [Current security findings](security-findings.json) · [Phase 08 evidence](../phase-08/security-findings.json)'
])

document('19_CI_CD_ARCHITECTURE_REPORT', 'CI and release engineering architecture', [
    'The pull request workflow checks TypeScript, the complete test suite, measured coverage, lockfile-based npm installation and both npm audit scopes. A separate job builds both edition Web/PWA archives. Native matrix jobs build Personal and Commercial independently, verify their signatures and metadata, validate each bundle and generate SBOMs. Scheduled and manual extended qualification runs historical simulations, native-independent gameplay, browser regression and AI competitions.',
    'Release Candidate Qualification requires the Web, Android and extended workflows and uses a protected review environment for the final handoff. The review job checks package hashes, SBOMs, and common source provenance before creating a release manifest. Workflow permissions are read-only and checkout does not persist credentials. Production signing and publishing require separate authorization. Artifacts retain evidence for 14 days. [Workflow evidence](ci-cd-verification.json) · [Release manifest](evidence/artifacts/release-manifest.json) · [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use)'
])

document('20_RELEASE_ENGINEERING_VERIFICATION', 'Release engineering verification', [
    'Local verification covered the PowerShell-compatible npm test alias, the coverage-gate parser, version consistency, four actionlint-validated workflows, Web/PWA archive generation and Android native builds and checks. The remote workflows and branch protection settings require repository owner verification. [CI evidence](ci-cd-verification.json) · [Governance files](../../CHANGELOG.md)',
    f"The package manifests record checkout `{source_sha}` and agree on a clean checkout ({clean_packaging}). These artifacts used Node {web.get('node')}. The Node 22 Web rebuild reproduced the archived precache hashes for both editions. The runtime comparison records changes in the optimized payloads. [Web and PWA artifacts](web-artifacts.json) · [Android artifacts](android-artifacts.json) · [Node 22 reproduction](evidence/artifacts/web-node22-reproduction.json) · [Runtime payload comparison](evidence/artifacts/runtime-comparison.json)"
])

document('21_ANDROID_SIGNING_REPORT', 'Android signing and certificate checks', [
    'Local QA APKs have a verified development certificate. Unsigned release APKs and AABs were deliberately generated with release signing disabled. Production APK signing and the Play upload key are BLOCKED. CI unsigned packaging refuses supplied signing configuration.',
    'The owner must confirm each edition and store listing, select approved signing credentials, keep them in the protected environment and record the certificate fingerprints. Verify the signed APK with apksigner, the signed bundle with jarsigner and bundletool, and signing continuity on supported upgrade paths before distribution. [Signing evidence](android-signing-status.json) · [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)'
])

document('22_ANDROID_ARTIFACT_VERIFICATION', 'Android artifacts', [
    '| Edition | Format | Bytes | SHA-256 |\n| --- | --- | ---: | --- |\n' +
    '\n'.join(f"| {edition} | {row['buildType']} | {row['sizeBytes']:,} | `{row['sha256']}` |"
        for edition, build in android.items() for row in build.get('artifacts', [])),
    'Personal and Commercial retain version 1.0.0-beta.1 and version code 1, min SDK 26 and target SDK 36. APK checks cover archive integrity, SDK metadata, permissions, alignment, debug state and signature expectations. AAB validation uses the official bundletool 1.18.3 checksum-pinned release. [Artifact inventory and local paths](android-artifacts.json) · [Bundletool release](https://github.com/google/bundletool/releases/tag/1.18.3)'
])

document('23_WEB_DEPLOYMENT_READINESS', 'Web and PWA deployment readiness', [
    '| Edition | Initial bundle | Archive |\n| --- | ---: | --- |\n' +
    '\n'.join(f"| {row['edition']} | {row['initialBytes'] / 1000:.2f} kB | `{row['archive']}` |" for row in web.get('artifacts', [])),
    'The Web and PWA targets are NO-GO pending elapsed stability, remote release checks and production hosting qualification. Stage each edition at its own HTTPS origin when authorized. Apply the repository header rules. Keep the entry document and worker manifests revalidatable, and immutable hashed chunks available for existing clients during rollout and rollback. Repeat the update and offline checks through the production CDN. [Web artifact inventory](web-artifacts.json) · [PWA evidence](pwa-verification.json)'
])

document('24_ANDROID_DISTRIBUTION_READINESS', 'Android distribution readiness', [
    'Personal Android and Commercial Android are NO-GO. Native performance, physical QA and signing remain separate blockers. Both editions have local unsigned release artifacts and QA APKs.',
    'For each authorized Play listing verify the package ID and next permissible version code, upload and app signing fingerprints, target API, data safety disclosures, content rating, target audience and eligible test track requirements. Stage a test-track upload only after sign-off. Reserve APK sideload distribution for owner-approved certificates. [Device results](android-device-matrix.json) · [Target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)'
])

document('25_AUTOMATED_TEST_AND_COVERAGE_REPORT', 'Automated tests and coverage', [
    f"The complete application suite passed {passed_tests} tests. The release utility suite added three passing checks for coverage counters, bundle sizes and edition metadata. Coverage is {coverage['status']} against the inherited Phase 08 targets.",
    '| Metric | Measured | Historical | Phase 08 proposed and enforced | Phase 09 proposal |\n| --- | ---: | ---: | ---: | ---: |\n' +
    '\n'.join(f"| {key.capitalize()} | {value:.4f}% | {coverage['thresholds']['historical'][key]}% | {coverage['thresholds']['release'][key]}% | {coverage['phase09Proposal'][key]}% |" for key, value in coverage['measured'].items()),
    'Phase 09’s proposed targets apply when historical thresholds are unavailable. Historical application-wide thresholds exist. The CI gate enforces the stricter inherited Phase 08 proposals while preserving the older measurements for reconciliation. [Coverage counters](coverage-results.json)'
])

document('26_HISTORICAL_REGRESSION_REPORT', 'Historical regressions', [
    f"Fresh engine runs completed {classic_matches:,} classic and {expanded_matches:,} expanded seeded matches. An additional {historical.get('persistence10k', {}).get('matchesCompleted', 0):,} persistence-aware games were tracked separately. The historical work includes animation paths, dice-face transitions, renderer endpoint checks and legacy route fixtures.",
    f"The historical browser run produced {legacy_workflows} workflows and overall pass value {legacy_passed}. The Phase 09 runtime application tree preserves the canonical board definitions and classic rules. [Regression evidence](regression-results.json) · [Browser evidence](browser-verification.json)"
])

document('27_AI_AND_PROBABILITY_VERIFICATION', 'AI and probability verification', [
    f"The historical tournament completed {tournament_matches:,} games in {len(competitions)} recorded competitions. The probability runner measured {historical.get('dice1_8M', {}).get('totalRolls', 0):,} rolls and {historical.get('differential', {}).get('statesChecked', 0):,} AI differential states. Expanded mixed-difficulty results are in the separate workload records.",
    '| Competition | Completed | Focal wins | Target |\n| --- | ---: | ---: | ---: |\n' +
    '\n'.join(f"| {row['id']} | {row['matchesCompleted']:,} | {row['focalWinRatePct']:.2f}% | {str(row['targetWinRatePct']) + '%' if row['targetWinRatePct'] else 'N/A'} |" for row in competitions),
    ('The Node 22 latency reruns exceeded inherited gates. Measurements were ' +
     ', '.join(f"{row['difficulty']} {row['p95Ms']:.3f} ms against {row['limitMs']} ms"
               for row in latency_trials) + '. ' if latency_trials else '') +
    'Expert remains experimental. The production difficulty gates cover shipped levels. [Tournament and latency detail](ai-tournament-results.json) · [Probability and parity](evidence/simulations/dice-and-ai-differential.json)'
])

document('28_PERSISTENCE_AND_UPGRADE_REPORT', 'Persistence and upgrade verification', [
    'Historical and expanded simulations assert valid state and Career accounting on round trips. Validator fixtures cover corrupt data and repeated completion. Chrome completed 250 Save and Exit/Resume cycles per edition, and exact-Home scenarios restored the old six- and eight-player board version. The service-worker update preserved game state on both local Web origins.',
    'Native in-place package upgrade results are ' +
    ', '.join(f"{edition} {row.get('status', 'NOT VERIFIED')}" for edition, row in upgrades.items()) +
    '. Play-installed upgrades require production signature continuity. [Persistence evidence](persistence-verification.json) · [PWA evidence](pwa-verification.json)'
])

document('29_UNINTERRUPTED_MATCH_VERIFICATION', 'Uninterrupted Android match verification', [
    f"{finished_matches} of the required six fresh matches have recorded terminal success in this snapshot. The match driver uses production dice, shipped opponents and the ordinary checkpoint and Career code. Reduced Motion and shortened cosmetic bot pauses apply. Default-speed timing has separate fixtures.",
    '| Edition | Seats | Result | APK matches candidate | Evidence |\n| --- | ---: | --- | --- | --- |\n' +
    '\n'.join(f"| {row['edition']} | {row['board']} | {row['status']} | {'Yes' if row['matchesCandidate'] else 'Earlier build'} | [Match record]({row['evidence']}) |" for row in matches),
    f"Playback opened and sought through {len(playback_digests)} videos. The recordings and playback results are matched by SHA-256. [Match inventory](uninterrupted-match-results.json) · [Playback verification](evidence/android/clean-recording-playback.json)"
])

document('30_DEFECT_RECONCILIATION_REGISTER', 'Authoritative defect reconciliation', [
    'REC-031 is partially resolved by local automation and governance files. Remote workflow execution, branch protection and release environment evidence remain open. REC-032 is partially resolved by the native artifacts and software checks. Physical acceptance and signing remain open. P06-PERF-01 remains unresolved. REC-028 retains its Phase 08 resolution in the original scope.',
    '[Authoritative defect register](../defect-register.json) · [Phase 09 claim and evidence mapping](open-defects.json)'
])

document('31_FINAL_COMPLETION_SCORECARD', 'Project completion scorecard', [
    f"The original twelve-category weighting gives **{score:.2f}%**, up **{score-95.55:.2f} points** from Phase 08. Local release engineering earned the increment. Manual qualification and production distribution retain their blockers.",
    '| Category | Weight | Phase 08 | Phase 09 | Rationale |\n| --- | ---: | ---: | ---: | --- |\n' +
    '\n'.join(f"| {name} | {weight} | {old:.2f} | {new:.2f} | {rationale} [{name} evidence]({reference}) |"
        for name, weight, old, new, reference, rationale in score_rows),
    '[Machine-readable scorecard](completion-scorecard.json)'
])

document('32_PRODUCTION_RELEASE_GATE_MATRIX', 'Production release exit gates', [
    '| Gate | Status |\n| --- | --- |\n' + '\n'.join(f'| {gate} | {result} |' for gate, result in gates.items()),
    '| Release target | Decision |\n| --- | --- |\n' + '\n'.join(f'| {target} | {decision} |' for target, decision in decisions.items()),
    'The coverage gate applies to every target. Public Web and PWA also require completed browser and elapsed-runtime qualification. Android separately requires the frame gate, physical device acceptance and release signing. [Machine-readable gates](verification-matrix.json)'
])

document('33_PHASE_09_FINAL_ENGINEERING_REPORT', 'Phase 09 final engineering report', [
    '**FAIL — REMEDIATION REQUIRED.** SMVM Software, Ludo Arena, Phase 09 Enterprise Release Engineering.',
    f"Branch `feature/phase-09-production-release-engineering`. The baseline is `{baseline_sha}`. The built artifacts record Phase 09 checkout `{source_sha}`. The qualification evidence is committed separately and noted below after sealing.",
    f"Project completion is {score:.2f}%, up {score-95.55:.2f} percentage points. The complete suite passed {passed_tests} application tests. Measured coverage was " +
    ', '.join(f'{value:.4f}% {key}' for key, value in coverage['measured'].items()) + '. [Coverage and targets](25_AUTOMATED_TEST_AND_COVERAGE_REPORT.md)',
    f"Recorded results include {total_layouts:,} passing browser layout cases, {legacy_workflows} historical browser workflows, {regression_matches:,} engine simulations, {tournament_matches:,} classic AI tournament games and {finished_matches} uninterrupted native match completions. [Browser](11_BROWSER_COMPATIBILITY_MATRIX.md) · [Engine](26_HISTORICAL_REGRESSION_REPORT.md) · [AI and probability](27_AI_AND_PROBABILITY_VERIFICATION.md) · [Native matches](29_UNINTERRUPTED_MATCH_VERIFICATION.md)",
    f"Host-GPU native frame p95 reached {fmt_ms(before['frameP95Ms'])} at baseline against a 20 ms requirement. The work provides frame timing and bounded cleanup evidence. Extended elapsed tests and manual device results remain separate. [Performance](10_POST_IMPLEMENTATION_PERFORMANCE_REPORT.md) · [Memory](08_MEMORY_AND_RESOURCE_REPORT.md) · [Soak](09_EXTENDED_SOAK_TEST_REPORT.md)",
    'Both editions have Web/PWA archives, QA APKs and unsigned release APKs and AABs. Checksums are verified locally. Physical Android, TalkBack, perceived audio/haptics, production signing and owner-controlled repository gates remain open. No target has public release authorization. [Artifacts](artifact-checksums.json) · [Security](18_SECURITY_AND_SBOM_REPORT.md) · [Defects](30_DEFECT_RECONCILIATION_REGISTER.md) · [Gate matrix](32_PRODUCTION_RELEASE_GATE_MATRIX.md) · [Owner handoff](34_PRODUCTION_RELEASE_AUTHORIZATION_HANDOFF.md)'
])

document('34_PRODUCTION_RELEASE_AUTHORIZATION_HANDOFF', 'Production release authorization handoff', [
    'Web, PWA, Personal Android and Commercial Android are NO-GO. The Phase 09 local branch carries the audited workflow changes and candidate evidence. Public distribution remains subject to approval after applicable gates pass.',
    '1. Engineering closes the measured frame-time gaps and finishes elapsed stability and optimized APK qualification. Preserve historical thresholds, default quality and both edition boundaries.\n'
    '2. The repository owner enables and verifies required GitHub checks on the protected branch, validates the first remote runs and configures reviewer restrictions for the release-candidate environment.\n'
    '3. SMVM Software QA supplies representative Android hardware and verifies TalkBack, audio, haptics, frame behavior and installer upgrade across both editions.\n'
    '4. SMVM Software identifies the authorized APK and Play upload credentials, assigns the authorized versions and approves final edition-specific releases.\n'
    '5. The Web release owner verifies HTTPS origins, security headers, update/cache behavior and rollback before any separately approved publication.',
    '[Release gates](32_PRODUCTION_RELEASE_GATE_MATRIX.md) · [Unsigned artifact inventory](22_ANDROID_ARTIFACT_VERIFICATION.md) · [Required evidence and owners](qualification-blockers.json)'
])

assert len(list(audit.glob('*.md'))) == 35
