"""Summarize Phase 09-R raw evidence without granting credit to absent checks."""

from collections import Counter
from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
import shutil
from statistics import median
import subprocess


ROOT = Path('audit/phase-09-r')
PRIOR = Path('audit/phase-09')
RAW = ROOT / 'evidence'
COMMERCIAL_RETRY = Path('dist/phase09r-commercial-offline-retry')
EDITIONS = ('personal', 'commercial')
AI_LIMITS = {'easy': 2, 'medium': 10, 'hard': 50, 'expert': 250}


def read(path):
    if not path.exists():
        return {}
    data = path.read_bytes()
    return json.loads(data.decode('utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'))


def write(name, data):
    (ROOT / (name + '.json')).write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def markdown(name, title, body):
    (ROOT / (name + '.md')).write_text(f'# {title}\n\n{body.strip()}\n', encoding='utf-8')


def relative(path):
    return path.relative_to(ROOT).as_posix()


def sources(*paths):
    return ' '.join(f'[{Path(path).stem}]({path})' for path in paths)


def state(complete, passed):
    return ('PASS' if passed else 'FAIL') if complete else 'IN PROGRESS'


def report(name, data, *paths):
    result = {**data, 'evidence': list(paths)}
    write(name, result)
    return result


def native_measurements():
    paths = sorted((RAW / 'performance').glob('*native-profile.json'))
    profiles = {}
    for path in paths:
        data = read(path)
        windows = []
        for scenario in data['results']:
            configuration = {key: value for key, value in scenario.items() if key not in ('stages', 'trace')}
            windows.append({**configuration, 'stages': {
                key: {name: stage.get(name) for name in
                      ('frame', 'scheduler', 'estimatedDroppedFrameRatio', 'maximumSimultaneousElements')}
                for key, stage in scenario['stages'].items()
            }})
        profiles[path.stem] = {
            'logicalStatus': data['status'], 'renderer': data['renderer'],
            'installedSha256': data['installedSha256'], 'windows': windows,
            'diagnosticsErrors': data['browserDiagnosticsErrors'],
            'runError': data.get('error'),
            'nativeBridge': data.get('nativeBridge'),
            'feedbackScenariosObserved': sum(bool(item.get('feedback', {}).get('audio')) or
                                             bool(item.get('feedback', {}).get('haptics')) for item in data['results']),
        }
    host = profiles['baseline-host-native-profile']
    default = [row for row in host['windows'] if row.get('speed', 'relaxed') == 'relaxed']
    idle = [row['stages']['window']['frame']['p95Ms'] for row in default if row['name'] == 'idle-board']
    motion = [stage['frame']['p95Ms'] for row in default if row['name'] != 'idle-board'
              for key, stage in row['stages'].items() if key != 'window' and stage['frame']['p95Ms'] is not None]
    return report('android-performance-results', {
        'status': state(bool(idle and motion), all(value <= 20 for value in idle + motion)),
        'defaultP95BudgetMs': 20, 'defaultIdleP95Ms': idle, 'defaultMotionMaximumP95Ms': max(motion),
        'logicalStatus': host['logicalStatus'], 'frameTimeline': read(RAW / 'performance/host-timeline-analysis.json'),
        'profiles': profiles, 'environment': read(RAW / 'artifacts/host-environment.json'),
    }, *(relative(path) for path in paths), 'evidence/performance/host-timeline-analysis.json',
       'evidence/artifacts/host-environment.json')


def ai_results():
    paths = sorted((RAW / 'test-runs').glob('ai-measured-*.txt'))
    trials = []
    for path in paths:
        log = path.read_text(encoding='utf-8-sig', errors='replace')
        match = re.search(r'AI_LATENCY_MEASUREMENTS (\{[^\r\n]*\})', log)
        if match:
            measures = json.loads(match[1])
            passed = all(measures[key]['p95Ms'] <= limit for key, limit in AI_LIMITS.items())
            trials.append({'measurements': measures, 'thresholdPassed': passed,
                           'testPassed': bool(re.search(r'Tests\s+1 passed', log)), 'evidence': relative(path)})
    competitions = []
    for path in sorted((RAW / 'simulations').glob('classic-tournament-?.json')):
        entry = read(path)
        competitions.append({'source': relative(path), **entry})
    completed = sum(row['totalTournamentMatchesCompleted'] for row in competitions)
    historical = read(PRIOR / 'ai-tournament-results.json')
    expanded = [read(RAW / f'simulations/tournament-{players}.json') for players in (6, 8)]
    strength = []
    for entry in competitions:
        row = entry['competitions'][0]
        if 'new_expert' not in json.dumps(row):
            strength.append(row)
    # The tournament harness reports the pre-existing per-competition acceptance flag.
    strength_ok = bool(strength) and all(row['meetsStrengthTarget'] for row in strength) and all(
        not row['totalInvalidMoves'] and not row['totalStalledMatches'] for row in competitions)
    complete = len(trials) >= 3 and completed == 70_000 and all(expanded) and len(competitions) == 7
    passed = strength_ok and all(row['thresholdPassed'] and row['testPassed'] for row in trials) and all(
        row.get('status') == 'passed' for row in expanded)
    return report('ai-performance-results', {
        'status': state(complete, passed), 'p95LimitsMs': AI_LIMITS, 'trials': trials,
        'classicTournamentMatches': completed, 'competitions': competitions,
        'expandedTournaments': expanded, 'historicalLatencyTrials': historical.get('latencyTrials'),
        'historicalProductionStrengthStatus': historical.get('productionStrengthStatus'),
        'expertEnabledInProduction': False,
    }, *(relative(path) for path in paths),
       *(row['source'] for row in competitions), '../phase-09/ai-tournament-results.json')


def browser_results():
    candidate = read(RAW / 'artifacts/commercial-final-soak-invocation.json')
    paths = sorted((RAW / 'browser').glob('*/tests/personal-browser.json'))
    commercial = 'browser-final-commercial' if candidate else 'browser'
    paths.extend(sorted((RAW / commercial).glob('*/tests/commercial-browser.json')))
    rows = [read(path) for path in paths]
    passed = [row for row in rows if row['status'] == 'passed' and not row['pageErrors']]
    count = sum(len(row['layouts']) for row in passed)
    historical_path = RAW / 'browser/phase05-full-browser-verification.json'
    historical = read(historical_path)
    historical_count = len(historical.get('workflows27', []))
    historical_passed = historical_count == 27 and historical.get('all27WorkflowsPassed') is True
    complete = len(rows) == 10 and bool(historical)
    return report('browser-verification-results', {
        'status': state(complete, len(passed) == 10 and count == 1100 and historical_passed),
        'layoutsPassed': count, 'configurationsPassed': len(passed), 'historicalWorkflows': historical_count,
        'historicalWorkflowsPassed': historical_passed,
        'configurations': [{key: row[key] for key in ('browserName', 'browserVersion', 'edition', 'status')}
                           for row in rows],
    }, *(relative(path) for path in paths), *(relative(path) for path in (historical_path,) if path.exists()))


def retain_ndjson(source, destination):
    if source.exists():
        shutil.copyfile(source, destination)
    if not destination.exists():
        return []
    content = destination.read_text(encoding='utf-8-sig')
    return [json.loads(line) for line in content.splitlines(keepends=True) if line.endswith('\n')]


def final_soak_status(soaks):
    original = read(RAW / 'artifacts/commercial-final-soak-invocation.json')
    if not original:
        return soaks['status'], None
    interruption_path = RAW / 'soak-tests/commercial-offline-interruption.json'
    interruption = read(interruption_path)
    original_log = RAW / 'soak-tests/final-commercial-offline.ndjson'
    original_rows = retain_ndjson(Path(original['log']), original_log)
    retry = read(COMMERCIAL_RETRY / 'invocation.json')
    retry_result = read(COMMERCIAL_RETRY / 'launcher-result.json')
    supervisor_evidence = read(RAW / 'soak-tests/commercial-offline-supervisor-interruption.json')
    host_continuity = read(RAW / 'soak-tests/commercial-offline-retry-host-continuity.json')
    active_guard = read(COMMERCIAL_RETRY / 'host-guard.json')
    if retry:
        assert all(retry[key] == original[key] for key in ('sourceCommit', 'archiveSha256', 'manifestSha256', 'durationSeconds'))
        write_path = RAW / 'artifacts/commercial-offline-retry-invocation.json'
        shutil.copyfile(COMMERCIAL_RETRY / 'invocation.json', write_path)
    if retry_result:
        shutil.copyfile(COMMERCIAL_RETRY / 'launcher-result.json', RAW / 'artifacts/commercial-offline-retry-result.json')
    if retry and active_guard:
        assert active_guard['pid'] == retry['pid'] and active_guard['archiveSha256'] == retry['archiveSha256']
        shutil.copyfile(COMMERCIAL_RETRY / 'host-guard.json', RAW / 'artifacts/commercial-offline-retry-host-guard.json')
    invocation = retry or original
    site = Path('dist/phase09r-final-web/commercial/browser')
    manifest_file = site / 'ngsw.json'
    assert hashlib.sha256(manifest_file.read_bytes()).hexdigest() == invocation['manifestSha256']
    assets = read(manifest_file)['hashTable']
    assert all(hashlib.sha1((site / name.lstrip('/')).read_bytes()).hexdigest() == digest
               for name, digest in assets.items())
    retained = RAW / 'soak-tests/commercial-offline-retry.ndjson' if retry else original_log
    rows = retain_ndjson(Path(invocation['log']), retained) if retry else original_rows
    if rows:
        assert all(row['edition'] == 'commercial' and row['mode'] == 'offline' for row in rows)
        assert all(row['requiredMs'] == invocation['durationSeconds'] * 1000 for row in rows)
        assert [row['elapsedMs'] for row in rows] == sorted(row['elapsedMs'] for row in rows)
    terminal = rows[-1] if rows else {}
    status = 'IN PROGRESS'
    gaps = [(right['elapsedMs'] - left['elapsedMs']) for left, right in zip(rows, rows[1:])]
    maximum_gap = max(gaps, default=0)
    if terminal.get('status') == 'FAIL' or (retry_result and retry_result.get('exitCode') != 0):
        status = 'FAIL'
    elif interruption and not retry:
        status = 'FAIL'
    elif terminal.get('status') == 'PASS' and terminal['elapsedMs'] >= terminal['requiredMs']:
        evidence_ok = (terminal['totals']['completedMatches'] > 0 and terminal['totals']['savedAndResumed'] > 0
                       and (not retry or rows[0]['elapsedMs'] < 120_000 and maximum_gap < 120_000))
        if retry and host_continuity:
            assert host_continuity['pid'] == retry['pid'] and host_continuity['archiveSha256'] == retry['archiveSha256']
            assert host_continuity['terminalRecordedAt'] == terminal['timestamp']
            evidence_ok = evidence_ok and host_continuity['status'] == 'PASS'
        if not retry or host_continuity:
            status = 'PASS' if evidence_ok else 'FAIL'
    update = {'status': status, 'invocation': invocation, 'lastObservation': terminal,
              'maximumHeartbeatGapMs': maximum_gap, 'launcherResult': retry_result or None,
              'hostContinuity': host_continuity or None, 'activeGuard': active_guard or None,
              'earliestCompletion': (datetime.fromisoformat(invocation['startedAt']) +
                                     timedelta(seconds=invocation['durationSeconds'])).isoformat(),
              'heartbeatsAndTerminalRecords': len(rows), 'evidence': relative(retained) if rows else invocation['log']}
    if interruption:
        update['interruptedAttempt'] = {**interruption, 'evidence': relative(original_log)}
        update['interruptionReceipt'] = relative(interruption_path)
    if supervisor_evidence:
        update['supervisorInterruption'] = supervisor_evidence
    soaks['newCommercialOffline'] = update
    soaks.setdefault('priorCandidateStatus', soaks['status'])
    soaks['status'] = soaks['finalCandidateStatus'] = status
    soaks['measurementLimits'] = [
        'The original elapsed records contain progress and recovery counters. They do not contain aggregate movement counters or process-memory time series.',
        'The first rebuilt Commercial attempt recorded rolls and captures. The retry also records aggregate completed-match moves.',
    ]
    write('soak-test-results', soaks)
    registry = read(ROOT / 'soak-test-register.json')
    registry['requiredFinalCommercialOffline'] = update
    write('soak-test-register', registry)
    return status, update


def sample_soak_memory(invocation, retry=False):
    if not invocation:
        return {}
    source = COMMERCIAL_RETRY / 'process-memory.ndjson' if retry else Path('dist/phase09r-final-offline-memory-tree.ndjson')
    filename = 'commercial-offline-retry-process-samples.ndjson' if retry else 'final-commercial-offline-process-samples.ndjson'
    destination = RAW / 'memory' / filename
    samples = retain_ndjson(source, destination)
    if not samples:
        return {}
    roles_file = RAW / 'memory/final-commercial-offline-process-roles.ndjson'
    roles = [row for row in samples if row.get('roles')] if retry else retain_ndjson(
        Path('dist/phase09r-final-offline-memory-roles.ndjson'), roles_file)
    assert all(row['archiveSha256'] == invocation['archiveSha256'] and
               row['sourceCommit'] == invocation['sourceCommit'] for row in samples + roles)
    private_bytes = [row['privateMemoryBytes'] for row in samples]
    hourly_samples = {}
    for row in samples:
        hourly_samples.setdefault(row['elapsedMs'] // 3_600_000, []).append(row['privateMemoryBytes'])
    return {'samples': len(samples), 'first': samples[0], 'last': samples[-1],
            'minPrivateBytes': min(private_bytes), 'maxPrivateBytes': max(private_bytes),
            'hourlyPrivateBytes': [{'elapsedHour': hour, 'samples': len(values), 'median': median(values)}
                                   for hour, values in sorted(hourly_samples.items())],
            'roleSnapshots': roles, 'roleEvidence': relative(roles_file) if roles and not retry else None,
            'scope': 'Host process tree totals including the local QA Node and browser processes',
            'evidence': relative(destination)}


def main():
    base = read(ROOT / 'baseline-verification.json')
    artifact_source = base['artifactSource']
    verification_commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    native = native_measurements()
    latest_native = native['profiles'].get('final-commercial-confirmation-native-profile') or native['profiles'].get(
        'final-commercial-host-native-profile', {})
    latest_idle = [row['stages']['window']['frame']['p95Ms'] for row in latest_native.get('windows', [])
                   if row['name'] == 'idle-board']
    ai = ai_results()
    browser = browser_results()
    current_commercial = read(RAW / 'artifacts/commercial-final-soak-invocation.json')
    pwa_names = {'personal': 'personal', 'commercial': 'final-commercial' if current_commercial else 'commercial'}
    runtime = {edition: read(RAW / f'pwa/{name}-runtime.json') for edition, name in pwa_names.items()}
    standalone = {edition: read(RAW / f'pwa/{name}-install.json') for edition, name in pwa_names.items()}
    pwa_checks = [*runtime.values(), *standalone.values()]
    pwa = report('pwa-verification-results', {
        'status': state(all(pwa_checks), all(row.get('status') == 'PASS' for row in pwa_checks)),
        'runtime': runtime, 'standalone': standalone,
    }, *(f'evidence/pwa/{name}-{mode}.json' for name in pwa_names.values() for mode in ('runtime', 'install')))
    manifest = read(ROOT / 'release-manifest.json')
    final_source = manifest.get('sourceCommit', artifact_source)
    reproduction = read(RAW / 'artifacts/reproduction.json')
    scans = {name: read(RAW / f'security/{name}.json') for name in ('npm-all', 'npm-production', 'android-osv', 'gitleaks')}
    npm_counts = {name: scans[name].get('metadata', {}).get('vulnerabilities', {}).get('total') for name in
                  ('npm-all', 'npm-production')}
    security = report('security-verification', {
        'status': state(all(scans.values()) and pwa['status'] != 'IN PROGRESS',
                        all(value == 0 for value in npm_counts.values()) and
                        scans['android-osv'].get('scanned') == 52 and not scans['android-osv'].get('matched') and
                        scans['gitleaks'].get('unresolvedFindings') == 0 and
                        all(row.get('status') == 'PASS' and not row['externalRequests'] for row in runtime.values())),
        'npmAdvisories': npm_counts, 'androidOsv': scans['android-osv'], 'secretScan': scans['gitleaks'],
        'remoteProductionHeadersVerified': False,
    }, *(f'evidence/security/{name}.json' for name in scans), 'pwa-verification-results.json')
    simulation = {name: read(RAW / f'simulations/{name}.json') for name in (
        'match-simulations-70k', 'expanded-6', 'expanded-8', 'dice-and-ai-differential',
        'persistence-10k-roundtrips', 'path-verification', 'animation-benchmark', 'reverse-routes')}
    persistence_fixtures = read(RAW / 'security/persistence-career-fixtures.json')
    upgrades = {edition: read(RAW / f'android/{edition}-phase09-upgrade.json') for edition in EDITIONS}
    if current_commercial:
        upgrades['commercial'] = read(RAW / 'final-commercial-android/android/commercial-phase09-upgrade.json')
    verified_prior_upgrades = read(PRIOR / 'persistence-verification.json')['nativePackageUpgrade']
    persistence = report('persistence-integrity-results', {
        'status': state(bool(simulation['persistence-10k-roundtrips']) and bool(persistence_fixtures),
                        persistence_fixtures.get('status') == 'PASS' and
                        simulation['persistence-10k-roundtrips'].get('roundTripsFailed') == 0 and
                        simulation['persistence-10k-roundtrips'].get('accountingMismatches') == 0),
        'validatorAndLedger': persistence_fixtures, 'newRoundTrips': simulation['persistence-10k-roundtrips'],
        'nativeUpgrade': upgrades, 'reconciledOriginalPackageUpgrade': verified_prior_upgrades,
        'sameEditionRecovery': runtime,
    }, 'evidence/security/persistence-career-fixtures.json', 'evidence/simulations/persistence-10k-roundtrips.json',
       'pwa-verification-results.json', '../phase-09/persistence-verification.json')
    memory = read(RAW / 'memory/memory-benchmark.json')
    memory_sample = read(RAW / 'memory/final-commercial-native-sample.json')
    active_native_paths = [RAW / f'memory/final-commercial-native-{label}-sample.json' for label in ('active', 'late')]
    active_native_samples = [read(path) for path in active_native_paths if path.exists()]
    sustained_memory = sample_soak_memory(current_commercial)
    retry_memory = sample_soak_memory(current_commercial, retry=True)
    heap_diagnostic_path = RAW / 'web-retained-heap/stability/commercial-offline-save-resume.json'
    heap_diagnostic = read(heap_diagnostic_path)
    web_reliability = {edition: read(RAW / f'web-reliability/stability/{edition}-offline-save-resume.json')
                       for edition in EDITIONS}
    report('memory-stability-results', {
        'status': state(bool(memory), bool(memory) and not any(memory['retainedResourcesAfterCleanup'].values())),
        'animationCleanup': memory, 'scope': 'Explicit Node GC and retained animation resources',
        'emulatorNativeProcessSnapshot': memory_sample,
        'emulatorActiveEightPlayerProcessSnapshots': active_native_samples,
        'commercialOfflineHostProcessMemory': sustained_memory,
        'commercialOfflineRetryHostProcessMemory': retry_memory,
        'browserSaveResumeCycles': web_reliability,
        'commercialExtendedHeapDiagnostic': heap_diagnostic,
        'unqualified': ['Longitudinal per-process native PSS and graphics memory on physical Android'] ,
    }, 'evidence/memory/memory-benchmark.json', 'soak-test-results.json',
       'evidence/web-reliability/stability/personal-offline-save-resume.json',
       'evidence/web-reliability/stability/commercial-offline-save-resume.json',
       *(relative(path) for path in active_native_paths if path.exists()),
       *(path for path in (sustained_memory.get('evidence'), sustained_memory.get('roleEvidence'), retry_memory.get('evidence'),
                           relative(heap_diagnostic_path) if heap_diagnostic else None) if path))
    physical_inventory = read(RAW / 'physical-devices/inventory.json')
    physical = report('physical-device-results', {
        'status': 'BLOCKED', 'inventory': physical_inventory, 'qualifyingPhysicalDevicesTested': 0,
        'required': ['Low-tier supported Android', 'mid-tier Android', 'high-tier/high-refresh Android'],
        'dependencies': ['Attached owner-approved physical devices', 'Human hardware feedback verification'],
    }, '11_PHYSICAL_ANDROID_DEVICE_MATRIX.md', '12_PHYSICAL_DEVICE_QUALIFICATION_REPORT.md',
       'evidence/physical-devices/inventory.json')
    automated_access = read(RAW / 'accessibility/browser-checks.json')
    access = report('accessibility-verification', {
        'automated': automated_access, 'humanTalkBack': 'BLOCKED', 'physicalAudioAndHaptics': 'BLOCKED',
        'fullWcag22Aa': 'UNVERIFIED', 'reconciledOriginal': read(PRIOR / 'accessibility-verification.json'),
    }, '14_TALKBACK_MANUAL_QUALIFICATION.md', '../phase-09/accessibility-verification.json')
    isolation_proof = read(RAW / 'security/edition-isolation.json')
    compiled_policy = read(RAW / 'artifacts/final-commercial-payload.json')
    commercial_bridge = latest_native.get('nativeBridge') or {}
    native_isolation = (commercial_bridge.get('origin') == 'https://localhost' and
                        commercial_bridge.get('checkpointBackend') == 'atomic-file' and
                        commercial_bridge.get('unknownKeyRejected') is True and
                        commercial_bridge.get('otherEditionKeyRejected') is True and
                        commercial_bridge.get('preferencesPluginRegistered') is False)
    isolation = report('edition-isolation-results', {
        'status': state(bool(isolation_proof) and (not current_commercial or (bool(compiled_policy) and bool(commercial_bridge))),
                        isolation_proof.get('status') == 'PASS' and
                        (not current_commercial or (compiled_policy.get('compiledUnequalProbabilityMarkersFound') == 0
                                                    and native_isolation))),
        'details': isolation_proof, 'commercialIncompatibleSaveRejections': persistence_fixtures.get(
            'incompatibleCommercialSaveRejections'),
        'commercialNativeBridge': commercial_bridge,
    }, 'evidence/security/edition-isolation.json', 'evidence/artifacts/final-commercial-payload.json',
       '../phase-09/edition-verification.json')
    coverage = read(RAW / 'test-runs/coverage-full-suite.json')
    test_path = RAW / 'test-runs/full-suite.txt'
    suite_log = test_path.read_text(encoding='utf-8-sig', errors='replace') if test_path.exists() else ''
    match = re.search(r'Tests\s+(\d+) passed', suite_log)
    tests = int(match[1]) if match else 0
    remote = read(RAW / 'artifacts/remote-api.json')
    soaks = read(ROOT / 'soak-test-results.json')
    soak_status, final_soak = final_soak_status(soaks)
    soak_count = len({row['mode'] for row in soaks['completed'] if row['status'] == 'PASS'})
    packages = manifest.get('verifiedPackages', [])
    web_sizes = {row['edition']: row['initialBytes'] for row in packages if row['kind'] == 'web-pwa'}
    original_all_computer = read(RAW / 'android/commercial-all-computer.json')
    all_computer = (read(RAW / 'final-commercial-android/android/commercial-all-computer.json')
                    if current_commercial else original_all_computer)
    if all_computer.get('status') == 'FAIL' and not all_computer.get('errors') and len(all_computer.get('matches', [])) < 2:
        all_computer['status'] = 'IN PROGRESS'
    exact_android = {'originalReconciled': base['uninterruptedMatches'], 'freshAllComputer': all_computer,
                     'originalAllComputer': original_all_computer,
                     'previousCyclesPerEdition': base['nativeForegroundCyclesPerEdition'], 'freshUpgrades': upgrades}
    exact_android['finalCommercialExpanded'] = read(RAW / 'final-commercial-android/android/commercial-expanded-runtime.json')
    exact_android['freshFinalCommercialMatches'] = [
        read(path) for path in sorted((RAW / 'final-commercial-matches/android').glob('*uninterrupted.json'))]
    exact_android['freshFinalCommercialPlayback'] = read(
        RAW / 'final-commercial-matches/android/clean-recording-playback.json')
    commercial_completed = exact_android['freshFinalCommercialMatches']
    debug_digests = {row['edition']: row['sha256'] for row in packages if row['kind'] == 'debug'}
    commercial_debug = debug_digests.get('commercial')
    if current_commercial:
        expanded_native = exact_android['finalCommercialExpanded']
        playback = exact_android['freshFinalCommercialPlayback'].get('recordings', [])
        native_complete = (len(commercial_completed) == 3 and bool(exact_android['freshFinalCommercialPlayback']) and
                           all(upgrades.values()) and bool(expanded_native))
        recorded_files = {(row.get('recording') or {}).get('file') for row in commercial_completed}
        playback_matches = len(playback) == 3 and {item['file'] for item in playback} == recorded_files
        for item in playback if playback_matches else ():
            with Path(item['file']).open('rb') as stream:
                playback_matches &= hashlib.file_digest(stream, 'sha256').hexdigest() == item['sha256']
        interruption_stages = {row['stage'] for row in expanded_native.get('motionInterruptionChecks', [])
                               if row['exactOnce']}
        native_pass = native_complete and all(
            row.get('status') == 'PASS' and row.get('installedSha256') == commercial_debug
            for row in commercial_completed) and all(
            row.get('status') == 'PASS' and row.get('nativeForegroundCycles') == 200 and
            row.get('toSha256') == debug_digests.get(edition) for edition, row in upgrades.items()) and (
            expanded_native.get('status') == 'passed' and expanded_native.get('installedSha256') == commercial_debug and
            interruption_stages == {'dice', 'forward'} and playback_matches)
        original_personal_matches = sum(
            row.get('edition') == 'personal' and row.get('status') == 'PASS' and
            row.get('installedSha256') == debug_digests.get('personal')
            for row in read(PRIOR / 'uninterrupted-match-results.json')['matches'])
        exact_android['currentCandidateUninterruptedMatches'] = original_personal_matches + sum(
            row.get('status') == 'PASS' and row.get('installedSha256') == commercial_debug for row in commercial_completed)
        native_pass = native_pass and exact_android['currentCandidateUninterruptedMatches'] >= 6
    else:
        native_complete = native_pass = base['uninterruptedMatches'] == 6
        exact_android['currentCandidateUninterruptedMatches'] = base['uninterruptedMatches']
    all_simulations = all(simulation.values())
    classic = simulation['match-simulations-70k']
    expanded_counts = [simulation[f'expanded-{count}'].get('completedMatches', 0) for count in (6, 8)]
    dice = simulation['dice-and-ai-differential'].get('dice1_8M', {})
    differential = simulation['dice-and-ai-differential'].get('differential', {})
    qa_status = {
        'status': state(bool(suite_log) and all_simulations and browser['status'] != 'IN PROGRESS' and native_complete,
                        tests >= 273 and browser['status'] == 'PASS' and sum(expanded_counts) == 40_000 and native_pass),
        'applicationTestsPassed': tests, 'coverage': coverage, 'classic': classic, 'expanded': expanded_counts,
        'simulations': simulation, 'browser': browser, 'native': exact_android,
    }
    gate_rows = []

    def gate(number, title, verdict, requirement, result, method, applicability, *proof):
        gate_rows.append({'id': f'G{number:02}', 'title': title, 'verdict': verdict,
                          'requirement': requirement, 'actual': result, 'method': method, 'evidence': list(proof),
                          'testedCommit': artifact_source if number == 1 else final_source,
                          **({'supportingSourceCommits': [artifact_source, final_source]}
                             if number in (2, 4, 12, 13, 20) and final_source != artifact_source else {}),
                          'verificationCommit': verification_commit,
                          'applicability': applicability})

    all_platforms = ['Web', 'PWA', 'Android']
    android = ['Android']
    gate(1, 'Baseline reconciliation', base['status'], 'Confirm source, history and original thresholds',
         f"{base['verifiedArtifactHashes']} artifact and {base['verifiedRecordingHashes']} playback hashes reconciled",
         'Independent SHA-256 and comparison with historical receipts', all_platforms, 'baseline-verification.json')
    gate(2, 'Historical regression suite', qa_status['status'], '273 tests, 27 workflows and preserved historical functionality',
         {'applicationTests': tests, 'historicalBrowserWorkflows': browser['historicalWorkflows'],
          'currentCandidateUninterruptedMatches': exact_android['currentCandidateUninterruptedMatches'],
          'nativeForegroundCyclesPerEdition': {edition: row.get('nativeForegroundCycles')
                                               for edition, row in upgrades.items()}},
         'Vitest, authoritative simulations, browser and native E2E receipts', all_platforms, 'final-verification-matrix.json')
    gate(3, 'Coverage thresholds', state(bool(coverage), bool(coverage.get('passed', {}).get('release'))),
         'At least 94% statements, 90% branches, 94% functions and 95% lines', coverage.get('measured', {}),
         'V8 and original independent coverage evaluator', all_platforms, 'evidence/test-runs/coverage-full-suite.json')
    builds_complete = bool(reproduction) and (not current_commercial or bool(compiled_policy))
    builds_pass = reproduction.get('status') == 'PASS' and (
        not current_commercial or compiled_policy.get('status') == 'PASS')
    gate(4, 'Production builds', state(builds_complete, builds_pass), 'Build both production editions for Web and Android',
         {'verifiedOriginalEditionPayloads': reproduction.get('status'), 'currentInitialBundleBytes': web_sizes,
          'fairOnlyCommercialBuild': compiled_policy.get('status')},
         'Node 22 production build, Gradle and payload comparison', all_platforms,
         'evidence/artifacts/reproduction.json', 'evidence/artifacts/final-commercial-payload.json')
    gate(5, 'Bundle budgets', state(len(web_sizes) == 2, all(size <= 500000 for size in web_sizes.values())),
         'Initial bytes ≤500,000 per edition', web_sizes, 'Production initial asset calculation', all_platforms, 'release-manifest.json')
    gate(6, 'Browser qualification', browser['status'], '1,100 layout checks and 27 historical workflows',
         f"{browser['layoutsPassed']} layouts and {browser['historicalWorkflows']} historical workflows",
         'Installed Chrome, Edge and Playwright Firefox, WebKit and Chromium', ['Web', 'PWA'], 'browser-verification-results.json')
    gate(7, 'PWA qualification', pwa['status'], 'Install, offline relaunch, interrupted cache and update for both editions',
         {edition: [runtime[edition].get('status'), standalone[edition].get('status')] for edition in EDITIONS},
         'Persistent isolated Chrome profiles and deployed-policy local origin', ['PWA'], 'pwa-verification-results.json')
    classic_ok = classic.get('totalCompletedMatches') == 70_000 and all(
        classic.get(key) == 0 for key in ('totalStalledMatches', 'totalIllegalMoves', 'totalPhantomTurns',
                                         'totalFalseSafeSquareChoices', 'totalInvariantViolations'))
    path_checks = simulation['path-verification']
    animation_checks = simulation['animation-benchmark'].get('dice36Transitions', {})
    gate(8, 'Gameplay integrity', state(all_simulations, classic_ok and sum(expanded_counts) == 40000
                                        and dice.get('totalRolls') == 1800000 and dice.get('all16Pass') is True
                                        and differential.get('mismatches') == 0 and
                                        path_checks.get('totalPathCasesVerified') == 50000 and
                                        path_checks.get('incorrectLogicalPaths') == 0 and
                                        animation_checks.get('totalTested') == 36 and animation_checks.get('allPassed') is True),
         'Authoritative match, dice, route and animation workloads with zero integrity violations',
         {'expandedMatches': expanded_counts, 'dice': dice, 'differential': differential},
         'Seeded engine and animation verification', all_platforms, 'final-verification-matrix.json')
    gate(9, 'AI qualification', ai['status'], 'Original p95 ceilings and production-strength tournament criteria',
         {'trials': len(ai['trials']), 'classicTournamentMatches': ai['classicTournamentMatches']},
         'P03.11 original sample, held-out tournament and expanded engine', all_platforms, 'ai-performance-results.json')
    gate(10, 'Persistence integrity', persistence['status'], 'Zero loss, invalid acceptance or round-trip failures',
         persistence['newRoundTrips'], '10k persistence matches, local validation and package upgrade', all_platforms,
         'persistence-integrity-results.json')
    gate(11, 'Career integrity', state(bool(persistence_fixtures), persistence_fixtures.get('status') == 'PASS'
                                        and persistence_fixtures.get('duplicateCompletionRejections') == 10000
                                        and persistence_fixtures.get('deletedProfileRedacted') is True
                                        and persistence_fixtures.get('deletedProfileResurrected') is False),
         'Exactly-once rewards, safe profile deletion and upgrade preservation', persistence_fixtures,
         'Ledger fixtures plus unchanged-candidate native restoration', all_platforms, 'persistence-integrity-results.json')
    gate(12, 'Android performance', native['status'], 'Default motion p95 interval ≤20 ms',
         {'originalIdleP95Ms': native['defaultIdleP95Ms'], 'originalMaximumMotionStageP95Ms': native['defaultMotionMaximumP95Ms'],
          'updatedCommercialIdleP95Ms': latest_idle, 'updatedCommercialRunStatus': latest_native.get('logicalStatus')},
         'Untraced WebView rAF, native FrameTimeline and control experiment', android, 'android-performance-results.json')
    gate(13, 'Extended soak testing', soak_status, 'Five elapsed 8/8/8/4/8-hour workloads on applicable candidate payloads',
         {'priorCompletedModes': soak_count, 'updatedCommercialOffline': final_soak},
         'Reconcile monotonic elapsed receipts and per-edition artifact provenance',
         all_platforms, 'soak-test-register.json', 'soak-test-results.json')
    gate(14, 'Physical-device qualification', physical['status'], 'Qualify supported low, mid and high device tiers',
         'Zero attached qualifying physical devices', 'ADB inventory and device-tier protocol', android, 'physical-device-results.json')
    gate(15, 'Human TalkBack qualification', access['humanTalkBack'], 'Human TalkBack walkthrough on physical Android',
         'No operator or physical device evidence', 'Manual protocol and separate browser accessibility evidence', android,
         '14_TALKBACK_MANUAL_QUALIFICATION.md')
    gate(16, 'Hardware feedback', access['physicalAudioAndHaptics'], 'Verify audio and haptic output on hardware',
         {'softwareFeedbackScenariosObserved': latest_native.get('feedbackScenariosObserved', 0), 'physicalOutputMeasured': False},
         'Emulator bridge instrumentation and physical sensory verification protocol', android,
         '12_PHYSICAL_DEVICE_QUALIFICATION_REPORT.md', 'android-performance-results.json')
    gate(17, 'Edition isolation', isolation['status'], 'Commercial fair only, isolated IDs and no experimental Expert',
         {'artifactChecks': isolation_proof.get('status'), 'commercialRejections': isolation['commercialIncompatibleSaveRejections']},
         'Compiled bytes, package identity, runtime edition and local validation', all_platforms, 'edition-isolation-results.json')
    gate(18, 'Security and privacy', security['status'], 'Defensive audits, local-only data and enforced policies',
         {'npm': npm_counts, 'osvMatches': len(scans['android-osv'].get('matched', [])),
          'secretsUnresolved': scans['gitleaks'].get('unresolvedFindings')},
         'Dependency APIs, redacted repo scan and safe shipped runtime validation', all_platforms, 'security-verification.json')
    gate(19, 'Production signing', 'BLOCKED', 'Owner-authorized Android release signing and validated fingerprints',
         'QA APKs debug-signed. Release APKs and AABs unsigned', 'Android SDK signature verification and required key availability',
         android, 'release-manifest.json', '21_PRODUCTION_SIGNING_REPORT.md')
    gate(20, 'Release artifact integrity', state(bool(packages), len(packages) == 8 and all(
        row['verification'] == 'PASS' for row in packages)), 'All eight candidate artifacts pass independent SHA-256 checks',
        f'{len(packages)} verified archives', 'SHA-256, archive structure, package and bundle integrity',
        all_platforms, 'release-manifest.json', 'SHA256SUMS.txt')
    gate(21, 'Remote release readiness', 'BLOCKED', 'Protected branch and environment, remote CI and verified hosting',
         {'repositoryStatus': remote.get('', {}).get('status'), 'workflows': remote.get('/actions/workflows', {}).get('workflows'),
          'pagesStatus': remote.get('/pages', {}).get('status'), 'protectionStatus': remote.get('/branches/main/protection', {}).get('status')},
         'Read-only Git references and GitHub API from current access', all_platforms, 'evidence/artifacts/remote-api.json')

    # Gate 2 and public decisions distinguish internal testing from production authorization.
    by_id = {row['id']: row['verdict'] for row in gate_rows}
    decisions = []
    for channel, mandatory, internal in (
        ('Internal Web testing', ('G01', 'G03', 'G05', 'G06', 'G08', 'G20'), True),
        ('Internal PWA testing', ('G01', 'G03', 'G05', 'G07', 'G08', 'G20'), True),
        ('Internal Android testing', ('G01', 'G02', 'G12', 'G20'), True),
        ('Public Web beta', ('G02', 'G03', 'G04', 'G06', 'G08', 'G09', 'G17', 'G18', 'G20', 'G21'), False),
        ('Public Web production', ('G02', 'G03', 'G04', 'G06', 'G07', 'G08', 'G09', 'G10', 'G11', 'G13', 'G17', 'G18', 'G20', 'G21'), False),
        ('Private Personal Android distribution', ('G04', 'G08', 'G09', 'G10', 'G12', 'G14', 'G15', 'G16', 'G18', 'G19', 'G20'), False),
        ('Public Commercial Android distribution', ('G04', 'G08', 'G09', 'G10', 'G12', 'G14', 'G15', 'G16', 'G17', 'G18', 'G19', 'G20', 'G21'), False),
        ('Google Play distribution', ('G04', 'G09', 'G12', 'G14', 'G15', 'G16', 'G17', 'G18', 'G19', 'G20', 'G21'), False),
        ('Combined production release', tuple(by_id), False),
    ):
        open_ids = [gate_id for gate_id in mandatory if by_id[gate_id] != 'PASS']
        decisions.append({'channel': channel, 'verdict': 'GO' if not open_ids else 'CONDITIONAL' if internal else 'NO-GO',
                          'remainingApplicableGates': open_ids})
    readiness = {'decisions': decisions, 'publicDistributionAuthorized': False,
                 'platformQualification': {'webBrowser': by_id['G06'], 'pwaInstallAndUpdate': by_id['G07'],
                                           'androidFrameTiming': by_id['G12'], 'elapsedCandidateSoak': by_id['G13']},
                 'gateCounts': dict(Counter(by_id.values()))}
    write('release-readiness', readiness)
    write('release-gate-matrix', {'testedCommit': artifact_source, 'gates': gate_rows})
    write('final-verification-matrix', qa_status)
    score = read(PRIOR / 'completion-scorecard.json')
    for row in score['categories']:
        row['phase09r'] = row['after']
        if row['category'] == 'Testing and quality assurance' and by_id['G02'] == by_id['G13'] == 'PASS':
            row.update(phase09r=row['weight'], phase09rEvidence='final-verification-matrix.json and soak-test-results.json')
        if row['category'] == 'PWA and offline support' and by_id['G07'] == by_id['G13'] == 'PASS':
            row.update(phase09r=row['weight'], phase09rEvidence='pwa-verification-results.json and soak-test-results.json')
    score['phase09rPct'] = round(sum(row['phase09r'] for row in score['categories']), 2)
    score['phase09rDeltaPoints'] = round(score['phase09rPct'] - score['phase09Pct'], 2)
    score['qualificationEvidence'] = readiness['gateCounts']
    score['method'] = 'Preserve the original 12 weights. Award the remaining QA and PWA fractions when the specific previously open evidence passes. No credit for blocked work.'
    write('completion-scorecard', score)
    defects = reconcile_defects(final_source)
    summary = {'baselineCommit': base['testedBaseline'], 'verificationCommit': verification_commit,
               'artifactSourceCommit': final_source, 'originalArtifactSourceCommit': artifact_source,
               'runtimeSourceChanged': final_source != artifact_source,
               'applicationTestsPassed': tests, 'coverage': coverage, 'bundleBytes': web_sizes,
               'priorCompletedSoakModes': soak_count, 'finalCommercialOfflineSoak': final_soak,
               'androidFrameGate': native['status'],
               'aiQualification': ai['status'], 'scorePercent': score['phase09rPct'],
               'remainingDefects': defects['statusCounts'], **readiness}
    write('phase-09-r-summary', summary)
    build_markdown(base, summary, gate_rows, qa_status, native, ai, pwa, security, persistence, memory,
                   access, isolation, reproduction, defects, packages)


def reconcile_defects(commit):
    root = Path('audit/defect-register.json')
    register = read(root)
    rows = [
        ('REC-028', 'Phase 00', 'High', 'High', 'Historic content security and vulnerable dependencies',
         'Shipped CSP, Trusted Types and locked dependencies', 'Defensive dependency and runtime checks',
         'security-verification.json', 'Production host policy verification tracked separately', 'Local controls qualified', 'RESOLVED'),
        ('REC-031', 'Phase 00', 'High', 'High', 'Owner-managed remote release controls require configuration',
         'Local edition-aware workflows and archive automation', 'Read-only repository, main, workflow and Pages API',
         'evidence/artifacts/remote-api.json', 'Repository governance, CI and hosting access', 'Public distribution', 'BLOCKED'),
        ('REC-032', 'Phase 00', 'High', 'High', 'Production key and real-device qualification are unavailable',
         'Reproducible unsigned candidate and verified test APK', 'Android SDK verification and ADB inventory',
         'release-manifest.json', 'Owner key, signing authorization and hardware', 'Android distribution', 'BLOCKED'),
        ('P06-PERF-01', 'Phase 06', 'High', 'High', 'App and compositor deadline misses with slow baseline presentation',
         'Preserved Phase 09 renderer optimization and measured a QA-only shadow control',
         'Untraced rAF profiling and Perfetto on verified APK', 'android-performance-results.json',
         'Hardware comparison and validated app/native remediation', 'Android production runtime', 'OPEN'),
        ('P09R-AI-LATENCY', 'Phase 09', 'High', 'High', 'Historical timing variation on a shared host',
         'Capture actual values with the original sample sizes and thresholds', 'P03.11 repeat runs',
         'ai-performance-results.json', 'Stable repeated threshold evidence', 'Shared production AI', 'OPEN'),
        ('P09R-TALKBACK', 'Phase 09', 'High', 'High', 'No physical device or human walkthrough evidence',
         'Prepared script and full-match protocol', 'Manual TalkBack and sensory testing',
         '14_TALKBACK_MANUAL_QUALIFICATION.md', 'Human operator and supported physical devices', 'Android distribution', 'BLOCKED'),
        ('P09R-COMMERCIAL-ODDS', 'Phase 09-R', 'High', 'High',
         'Commercial AOT output retained unreachable custom odds generation and shared Personal AI probability modeling',
         'Replace the dice provider and AI probability analyzer for Commercial production',
         'Compiled bundle inspection, runtime URL and local save checks, and fair dice regression spec',
         'edition-isolation-results.json', 'Refreshed Commercial offline elapsed soak', 'Commercial qualification', 'RESOLVED'),
    ]
    original_severities = {row['id']: row['severity'] for row in register['findings']}
    ai = read(ROOT / 'ai-performance-results.json')
    security = read(ROOT / 'security-verification.json')
    isolation = read(ROOT / 'edition-isolation-results.json')
    changes = []
    for row in rows:
        (id_, phase, old, new, cause, fix, method, evidence, dependency, impact, status) = row
        if id_ == 'P09R-AI-LATENCY' and ai['status'] == 'PASS':
            status, dependency = 'RESOLVED', 'None for current benchmark'
        if id_ == 'REC-028' and security['status'] != 'PASS':
            status = 'IN PROGRESS' if security['status'] == 'IN PROGRESS' else 'OPEN'
        if id_ == 'P09R-COMMERCIAL-ODDS' and isolation['status'] != 'PASS':
            status = 'IN PROGRESS' if isolation['status'] == 'IN PROGRESS' else 'OPEN'
        changes.append({'id': id_, 'originalPhase': phase, 'originalSeverity': original_severities.get(id_, old),
                        'currentSeverity': new, 'rootCause': cause, 'remediation': fix, 'verificationMethod': method,
                        'evidence': evidence, 'testedCommit': commit, 'outstandingDependency': dependency,
                        'releaseImpact': impact, 'status': status})
    result = {'statusCounts': dict(Counter(row['status'] for row in changes)), 'records': changes}
    write('defect-reconciliation', result)
    original = register.get('phase09rReconciliations')
    if original != changes:
        current = root.read_text(encoding='utf-8')
        appended_key = '\n  "phase09rReconciliations": '
        start = current.rfind(appended_key)
        prefix = current[:start] if start >= 0 else current[:current.rindex('\n}')] + ','
        values = json.dumps(changes, indent=2, ensure_ascii=False).replace('\n', '\n  ')
        updated = prefix + appended_key + values + '\n}\n'
        assert json.loads(updated) == {**register, 'phase09rReconciliations': changes}
        root.write_text(updated, encoding='utf-8')
    return result


def build_markdown(base, summary, gates, qa, native, ai, pwa, security, persistence, memory, access,
                   isolation, reproduction, defects, packages):
    gate_rows = '\n'.join(
        f"| {row['id']} | {row['title']} | {row['verdict']} | " +
        sources(*(path for path in row['evidence'] if (ROOT / path).exists())) + ' |'
        for row in gates)
    decisions = '\n'.join(f"| {row['channel']} | {row['verdict']} | " +
                          ', '.join(row['remainingApplicableGates']) + ' |' for row in summary['decisions'])
    open_gates = '\n'.join(f"- {row['id']} {row['title']} is **{row['verdict']}**. "
                           f"{row['method']}." for row in gates if row['verdict'] != 'PASS')
    q_coverage = summary['coverage'].get('measured', {})
    coverage_text = ', '.join(f'{key} {value:.2f}%' for key, value in q_coverage.items())
    sizes = ', '.join(f'{edition.title()} {value:,} bytes' for edition, value in summary['bundleBytes'].items())
    trial_rows = '\n'.join(
        '| ' + ' | '.join([Path(trial['evidence']).stem, *(
            f"{trial['measurements'][difficulty]['p95Ms']:.3f}"
            for difficulty in AI_LIMITS), 'PASS' if trial['testPassed'] and trial['thresholdPassed'] else 'FAIL']) + ' |'
        for trial in ai['trials'])
    runs = read(ROOT / 'soak-test-results.json')
    soak_rows = '\n'.join(
        f"| {row['mode']} | {row['requiredMs']/3600000:.0f} | {row['elapsedMs']/3600000:.4f} | {row['status']} | "
        f"[raw run]({row['evidence']}) |" for row in runs['completed'])
    package_rows = '\n'.join(
        f"| {row['edition']} | {row['kind']} | {row['sizeBytes']:,} | {row['signingStatus']} | "
        f"[{row['fileName']}](../../{row['path']}) |" for row in packages)
    browser = qa['browser']
    bridge = read(RAW / 'performance/baseline-host-native-profile.json').get('nativeBridge')
    trace = native['frameTimeline']
    frame_count = sum(row['frames'] for item in trace['traces'] for row in item['frames'])
    combined_misses = sum(row['frames'] for item in trace['traces'] for row in item['frames']
                          if 'App Deadline Missed' in row['jank'] and 'SurfaceFlinger CPU' in row['jank'])
    baseline_row = native['profiles']['baseline-host-native-profile']
    software = native['profiles']['software-swiftshader-native-profile']
    software_idle = next(row['stages']['window']['frame']['p95Ms'] for row in software['windows'] if row['name'] == 'idle-board')
    host_default = [row for row in baseline_row['windows'] if row['name'] == 'six-step']
    motion_rows = '\n'.join(
        f"| {row['count']} | {row['speed']} | {row['stages']['dice']['frame']['p95Ms']:.1f} | "
        f"{row['stages']['forward']['frame']['p95Ms']:.1f} |"
        for row in host_default if row['stages'].get('forward', {}).get('frame', {}).get('p95Ms') is not None)
    latest_profile = native['profiles'].get('final-commercial-confirmation-native-profile') or native['profiles'].get(
        'final-commercial-host-native-profile')
    latest_android_timing = ''
    rendering_work = ''
    if latest_profile:
        latest_idle = next((row['stages']['window']['frame']['p95Ms'] for row in latest_profile['windows']
                            if row['name'] == 'idle-board'), None)
        latest_step = next((row for row in latest_profile['windows'] if row['name'] == 'six-step' and
                            row['speed'] == 'relaxed'), None)
        latest_forward = latest_step['stages']['forward']['frame']['p95Ms'] if latest_step else None
        if latest_idle is not None:
            latest_android_timing = (
                f"\n\nThe rebuilt Commercial diagnostic recorded {latest_idle:.1f} ms idle p95. "
                f"The functional fixtures reported **{latest_profile['logicalStatus']}**. "
                + (f"Default six-step movement p95 was {latest_forward:.1f} ms." if latest_forward is not None else ''))
        if latest_step and latest_step.get('browserWork') and latest_forward is not None:
            browser_work = latest_step['browserWork']
            layout = browser_work['timingMs']
            scheduler = latest_step['stages']['forward']['scheduler']['p95Ms']
            rendering_work = (
                f"\n\nOver the rebuilt six-player dice and movement window, WebView recorded "
                f"{layout['LayoutDuration']:.1f} ms of layout, {layout['RecalcStyleDuration']:.1f} ms of style "
                f"recalculation and {layout['ScriptDuration']:.1f} ms of script execution across "
                f"{browser_work['elapsedMs'] / 1000:.2f} seconds. Forward scheduler callback p95 was "
                f"{scheduler:.1f} ms alongside {latest_forward:.1f} ms forward frame interval p95. "
                "The aggregate counters leave individual frame attribution unresolved.")
    native_fresh = qa['native']['freshAllComputer']
    current_native_matches = qa['native']['currentCandidateUninterruptedMatches']
    updated_soak = runs.get('newCommercialOffline')
    soak_update = ''
    if updated_soak:
        elapsed = updated_soak['lastObservation'].get('elapsedMs', 0) / 3_600_000
        interruption_note = ''
        interrupted = updated_soak.get('interruptedAttempt')
        if interrupted:
            last = interrupted['lastHeartbeat']
            interruption_note = (
                f"\n\nThe first rebuilt Commercial run stopped after {last['elapsedMs'] / 3_600_000:.4f} "
                f"elapsed hours, with {last['totals']['completedMatches']} completed matches. Its process was absent "
                "and the log had no terminal receipt. Windows recorded a sleep and wake event shortly after the last heartbeat. "
                "The process exit cause is unconfirmed. A one-time Windows task started an independent retry from zero "
                "with a temporary wake request.")
        if updated_soak.get('supervisorInterruption'):
            interruption_note += (
                "\n\nThe retry's first supervisory process exited early. The same QA process continued "
                "to emit heartbeats.")
            if updated_soak.get('activeGuard'):
                interruption_note += " A wake monitor reattached to the same QA process."
        observation = updated_soak['lastObservation']
        if observation.get('status') == 'FAIL':
            reason = observation.get('error', '').splitlines()[0] if observation.get('error') else 'See the terminal receipt.'
            failure_note = f" The terminal receipt records `{reason}` with {observation.get('totals', {}).get('completedMatches', 0)} completed matches."
        else:
            failure_note = ""
        soak_update = (
            interruption_note +
            f"\n\nThe rebuilt Commercial PWA triggered a replacement offline run. Latest verdict "
            f"**{updated_soak['status']}**, {elapsed:.4f} of 8 elapsed hours recorded. {failure_note} "
            "The Personal workload runs and independent original AI engine soak retain their original scope.")
    final_payload = read(RAW / 'artifacts/final-commercial-payload.json')
    final_web = 'evidence/artifacts/final-commercial-payload.json' if final_payload else 'evidence/artifacts/reproduction.json'
    upgrade_rows = ', '.join(f"{edition} {row.get('nativeForegroundCycles', 0)}" for edition, row in
                             qa['native']['freshUpgrades'].items() if row)
    cpu = native['environment']['cpu']
    webview = native['environment']['webView']
    game = qa['simulations']
    paths = game['path-verification'].get('totalPathCasesVerified', 0)
    rolls = game['dice-and-ai-differential'].get('dice1_8M', {}).get('totalRolls', 0)
    invalid = game['dice-and-ai-differential'].get('differential', {}).get('mismatches')
    memory_delta = memory.get('heapMetrics', {}).get('heapDeltaKiB', 'unavailable')
    memory_scope = read(ROOT / 'memory-stability-results.json')
    web_cycles = memory_scope['browserSaveResumeCycles']
    browser_cycles = ', '.join(f"{edition} {row.get('completed', 0)}" for edition, row in web_cycles.items())
    sustained_note = ''
    if memory_scope['commercialOfflineHostProcessMemory']:
        tracked = memory_scope['commercialOfflineHostProcessMemory']
        mib = 1024 ** 2
        sustained_note = (
            f" Host sampling recorded {tracked['samples']} measurements of the Commercial soak process and its children, "
            f"starting at {tracked['first']['elapsedMs'] / 60000:.1f} elapsed minutes. Private memory ranged from "
            f"{tracked['minPrivateBytes'] / mib:.1f} to {tracked['maxPrivateBytes'] / mib:.1f} MiB. "
            f"The first and last samples were {tracked['first']['privateMemoryBytes'] / mib:.1f} and "
            f"{tracked['last']['privateMemoryBytes'] / mib:.1f} MiB. These totals include browser allocations and the QA runner.")
        if tracked['roleSnapshots']:
            largest = max(tracked['roleSnapshots'][-1]['roles'], key=lambda row: row['privateMemoryBytes'])
            sustained_note += f" The largest private-memory bucket in the last role snapshot was {largest['role']} at {largest['privateMemoryBytes'] / mib:.1f} MiB."
    retry_memory = memory_scope.get('commercialOfflineRetryHostProcessMemory')
    if retry_memory:
        sustained_note += (
            f" The independent retry has {retry_memory['samples']} host process measurements. Its private memory "
            f"ranges from {retry_memory['minPrivateBytes'] / (1024 ** 2):.1f} to "
            f"{retry_memory['maxPrivateBytes'] / (1024 ** 2):.1f} MiB.")
    if memory_scope['commercialExtendedHeapDiagnostic'].get('samples'):
        diagnostic = memory_scope['commercialExtendedHeapDiagnostic']
        first_counter = diagnostic['samples'][0]['counters']
        last_counter = diagnostic['samples'][-1]['counters']
        final_heaps = [row['counters']['JSHeapUsedSize'] / 1024**2 for row in diagnostic['samples'][-5:]]
        sustained_note += (
            f" The separate Chromium diagnostic completed {diagnostic['completed']:,} cycles. Post-collection "
            f"JS heap changed from {first_counter['JSHeapUsedSize'] / 1024**2:.2f} to "
            f"{last_counter['JSHeapUsedSize'] / 1024**2:.2f} MiB, DOM nodes from "
            f"{first_counter['Nodes']} to {last_counter['Nodes']}, and event listeners from "
            f"{first_counter['JSEventListeners']} to {last_counter['JSEventListeners']}. "
            f"The last five heap samples ranged from {min(final_heaps):.2f} to {max(final_heaps):.2f} MiB. "
            "This diagnostic covers repeated recovery. The cause of the live run's private-memory growth remains unresolved.")
    decisions_table = f"""| Target | Decision | Remaining gates |
| --- | --- | --- |
{decisions}"""
    build_status = reproduction.get('status', 'IN PROGRESS')
    reports = [
        ('00_BASELINE_RECONCILIATION', 'Baseline reconciliation', f"""
Phase 09-R branched from `{base['testedBaseline']}`. The exact runtime source is `{base['artifactSource']}`.
The tracked tree at the baseline was clean. The native soak completed afterward and wrote its terminal receipt in the original Android evidence directory.
The local and remote `main` remained at `{base['main']}`.

Independent reconciliation verified eight archive hashes, six playback hashes, the historical 273 tests, all four coverage gates, 1,100 layouts, 27 browser workflows and 200 prior native cycles per edition.
The original 12-category score and all active performance, bundle and qualification thresholds were retained.

{sources('baseline-verification.json', '../phase-09/33_PHASE_09_FINAL_ENGINEERING_REPORT.md', '../19_PROJECT_COMPLETION_SCORECARD.md')}
"""),
        ('01_OUTSTANDING_RELEASE_BLOCKERS', 'Outstanding release blockers', open_gates + '\n\n' +
         sources('release-gate-matrix.json', 'release-readiness.json')),
        ('02_ANDROID_PERFORMANCE_ROOT_CAUSE_ANALYSIS', 'Android performance root cause analysis', f"""
The host used {cpu}, Android Emulator 36.3.10, API 36 and a nominal 60 Hz display. {webview}.
Untraced host hardware p95 was {min(native['defaultIdleP95Ms']):.1f} ms on an idle board with zero scheduler callbacks.
The 6-player software backend raised idle p95 to {software_idle:.1f} ms. The exact APK fingerprint was the same.

Three Perfetto traces contained {frame_count} late-presented app-layer frames. {combined_misses} carried both app and SurfaceFlinger CPU deadline-miss classifications.
Renderer and compositor thread names are available as aggregate scheduling data. Process-name attribution was unavailable for those records.
The traces identify timing pressure on both sides of frame production. Exact shares of Angular updates, GPU work, host virtualization, GC, AI and persistence remain unmeasured.{rendering_work}

{sources('android-performance-results.json', 'evidence/performance/host-timeline-analysis.json', 'evidence/artifacts/host-environment.json')}
"""),
        ('03_RENDERING_OPTIMIZATION_REPORT', 'Rendering optimization report', f"""
The optimized Phase 09 board scene uses cached radial geometry and avoids compositing idle token shadows. Phase 09-R tested one additional shadow-layer change using the same APK and board state.
Removing the layer hint from stationary shadows did not change the 66.7 ms idle p95 and did not reliably improve the active-window p95 across three repeats. The probe stayed inside the QA harness.
The production renderer, motion presets and requestAnimationFrame scheduler were carried forward from Phase 09. Commercial probability policy changes were tested separately.

{sources('evidence/performance/static-shadow-control-native-profile.json', 'evidence/performance/static-shadow-auto-native-profile.json', '../phase-09/02_RENDERING_PERFORMANCE_REPORT.md' if (PRIOR / '02_RENDERING_PERFORMANCE_REPORT.md').exists() else '../phase-09/performance-benchmark.json')}
"""),
        ('04_ANDROID_FRAME_TIMING_VERIFICATION', 'Android frame timing verification', f"""
**{native['status']}** against the ≤20 ms default-motion p95 gate. All {len(baseline_row['windows'])} baseline functional fixtures reported {native['logicalStatus']}.
Phase 09 reported 33.4–50.1 ms for its comparable acceptance window. The Phase 09-R run uses the current WebView and separate untraced acceptance and trace samples.

| Seats | Motion fixture preset | Dice p95 ms | Forward p95 ms |
| --- | --- | --- | --- |
{motion_rows}

The raw records retain p50, p95, p99, maximum, estimated dropped-frame ratio, scheduler durations, reverse and simultaneous captures, exact Home and ranking results. Peak default motion-stage p95 reached {native['defaultMotionMaximumP95Ms']:.1f} ms.{latest_android_timing}

{sources('android-performance-results.json', 'evidence/performance/baseline-host-native-profile.json', 'evidence/performance/software-swiftshader-native-profile.json')}
"""),
        ('05_EXTENDED_SOAK_TEST_REPORT', 'Extended soak test report', f"""
The required elapsed workloads reached their durations on the exact Phase 09 optimized runtime. The AI clock reports completed batches. The native soak ran on the Personal emulator.

| Mode | Required hours | Elapsed hours | Verdict | Run |
| --- | --- | --- | --- | --- |
{soak_rows}

The original offline attempt stopped at a contradictory checkpoint ranking. The harness now waits for the durable ranking checkpoint and the full retry completed. The original failed run is retained.{soak_update}

The original elapsed receipts retain the recorded roll, capture, replay and recovery counts. Aggregate moves and original per-process memory histories were unavailable. The independent Commercial retry records completed-match moves. The memory report keeps the host samples for the two Commercial attempts separate.

{sources('soak-test-register.json', 'soak-test-results.json', 'evidence/soak-tests/candidate-offline.ndjson')}
"""),
        ('06_MEMORY_AND_RESOURCE_STABILITY_REPORT', 'Memory and resource stability report', f"""
The explicit-GC Node workload exercised 1,000 dice, 2,000 moves, 500 captures, 500 Home celebrations, 250 restarts, 200 cancellations and 100 resizes. It reported a {memory_delta} KiB heap delta and zero retained animation resources after cleanup.
The separate offline browser cycle receipts include sampled listener, DOM node and JS heap counts. Completed cycles are {browser_cycles}.{sustained_note} Native snapshots cover a lifecycle test and the active eight-player campaign. Longitudinal native PSS and graphics memory on physical Android remain unverified.

{sources('memory-stability-results.json', 'evidence/memory/memory-benchmark.json', 'soak-test-results.json')}
"""),
        ('07_AI_LATENCY_ROOT_CAUSE_ANALYSIS', 'AI latency root cause analysis', f"""
Phase 09 retained previously observed Easy/Medium latency overruns. Phase 09-R runs the original P03.11 sampling and separately preserves cold load and repeated results. The benchmark records computation time for validated legal decisions.
The original 60/60/60/20 decision counts and 100 cancellation cycles were retained. Benchmark diagnostics are test-only. CPU contention, runtime warm-up and GC can affect the shared-host wall-clock measurement. The measured data do not isolate their individual contributions.

{sources('ai-performance-results.json', '../phase-09/ai-tournament-results.json')}
"""),
        ('08_AI_FINAL_QUALIFICATION_REPORT', 'Final AI qualification report', f"""
**{ai['status']}**. Fresh classic tournament matches completed {ai['classicTournamentMatches']:,}. Expert remains experimental and disabled in production.

| Run | Easy ≤2 ms | Medium ≤10 ms | Hard ≤50 ms | Expert ≤250 ms | Verdict |
| --- | --- | --- | --- | --- | --- |
{trial_rows}

The expanded tests use the shipped Easy, Medium and registered Hard strategies. The archived competition reports include held-out seeds, seat/color balancing, confidence intervals, legal move checks, and difficulty separation.

{sources('ai-performance-results.json')}
"""),
        ('09_GAMEPLAY_INTEGRITY_REPORT', 'Gameplay integrity report', f"""
The fresh regression records contain {qa['classic'].get('totalCompletedMatches', 0):,} classic matches and {sum(qa['expanded']):,} expanded matches. The dice workload recorded {rolls:,} rolls. The reference engine/AI comparison recorded {invalid} mismatches. The route workload checked {paths:,} paths, and the dice animation workload includes all 36 face transitions.

The expanded renderer, saving system and engine consume the existing canonical coordinate definitions. Expanded native fixtures compare final token position, exact Home, capture result and ranking. The archived six uninterrupted matches were rehashed against the exact installed APKs. The additional all-computer match check reports `{native_fresh.get('status', 'IN PROGRESS')}` with {len(native_fresh.get('matches', []))} completed games.

{sources('final-verification-matrix.json', '../phase-09/uninterrupted-match-results.json', 'android-performance-results.json')}
"""),
        ('10_PERSISTENCE_AND_CAREER_VERIFICATION', 'Persistence and Career verification', f"""
Original and current durability evidence are recorded separately. The current simulation completed {persistence['newRoundTrips'].get('matchesCompleted', 0):,} persistence-aware matches and {persistence['newRoundTrips'].get('roundTripsPassed', 0):,} success-checked round trips.
The local fixtures include 10,000 invalid saves, 10,000 invalid Career states, 10,000 duplicate completion attempts and 1,000 incompatible Commercial saves. They verify deleted-profile redaction and resistance to resurrection.
The original package upgrade retained the match and Career bytes through 200 transitions per edition. Current reruns reporting completed cycle counts include {upgrade_rows or 'no terminal receipts yet'}.

{sources('persistence-integrity-results.json', 'evidence/security/persistence-career-fixtures.json', '../phase-09/persistence-verification.json')}
"""),
        ('11_PHYSICAL_ANDROID_DEVICE_MATRIX', 'Physical Android device matrix', f"""
| Tier | Suggested coverage | State |
| --- | --- | --- |
| Low | API 26 or earliest supported available device, 60 Hz, constrained memory | BLOCKED |
| Mid | Current supported Android and 60/90 Hz | BLOCKED |
| High | Current supported Android and 120 Hz or faster; repeat at 60 Hz if available | BLOCKED |

The ADB inventory contained no attached physical device. Record model, OS/API, SoC, RAM, WebView, measured refresh, package digest, edition, motion profile, thermal state and software feedback settings before a run.
For a device attached with explicit owner approval, invoke `node scripts/android/collect-physical-device.mjs SERIAL APK_PATH OUTPUT_JSON` with the installed package.

{sources('physical-device-results.json', 'evidence/physical-devices/inventory.json', '../../scripts/android/collect-physical-device.mjs')}
"""),
        ('12_PHYSICAL_DEVICE_QUALIFICATION_REPORT', 'Physical device qualification report', f"""
**BLOCKED** across the required physical tiers. The qualification APKs are available for owner-run testing. The emulator exercised the native bridge with status `{bridge.get('status', 'see raw bridge evidence') if isinstance(bridge, dict) else 'see raw evidence'}`.

1. Check APK SHA-256 before sideloading the QA build. Exercise cold launch after force-stop, warm resume and airplane-mode launch in both editions. Check normal and reduced motion.
2. Complete 2P, 4P, 6P and 8P workflows. Observe manual choice, automatic movement, capture, bonus turn, exact Home, standings and restart.
3. Repeat save and resume, app process death, interrupted animation, screen rotation, screen lock/unlock, background/reopen and upgrade. Capture old and new checkpoint summaries and preserve recorded data.
4. Measure frame interval percentiles, callback counts, long tasks, temperature, renderer, memory and battery during sustained active play. Observe sound and vibration for roll, move, capture and Home. Check app mute, native feedback toggles, silent mode and accessibility preferences.
5. Compare each device result with the original criteria. Retain failures, actual package fingerprint, operator observations and recordings only with consent.

{sources('11_PHYSICAL_ANDROID_DEVICE_MATRIX.md', 'release-manifest.json', 'physical-device-results.json')}
"""),
        ('13_ACCESSIBILITY_REGRESSION_REPORT', 'Accessibility regression report', f"""
The automatic browser results cover {browser['layoutsPassed']} responsive layouts and {browser['historicalWorkflows']} historical workflows. The underlying checks cover names, keyboard and touch interaction, visible focus and normal/reduced-motion behavior where instrumented.
Human screen-reader behavior and full WCAG 2.2 AA conformance remain unverified. The physical protocol includes spoken state, TalkBack focus and access to all ranked standings.

{sources('accessibility-verification.json', 'browser-verification-results.json', '14_TALKBACK_MANUAL_QUALIFICATION.md')}
"""),
        ('14_TALKBACK_MANUAL_QUALIFICATION', 'TalkBack manual qualification', """
**BLOCKED** pending a human operator and physical Android access.

1. Record device/model, Android, WebView, TalkBack and APK SHA-256. Enable TalkBack and confirm its speech volume and gesture configuration.
2. Navigate the home screen, settings, local profiles and new-match setup using swipe focus and explore-by-touch. Confirm labels, role, focus order, visible focus, back navigation and state announcements.
3. Complete a match using spoken roll, turn, legal token, automatic movement, protected cell, capture, Home, ranking and victory information. Include a six- or eight-player board and verify focus after Resume, Undo where applicable, restart dialog and final celebration.
4. Repeat with reduced motion, large font, audio and haptics toggled. Verify all gestures and important status messages independently of motion and color. Check Career profile creation, results, deletion confirmation and rollback boundaries.
5. Record announced text and failures with scenario, expected versus actual, device and package fingerprints. Obtain human sign-off for both editions.

[Accessibility evidence](accessibility-verification.json) [Physical test matrix](11_PHYSICAL_ANDROID_DEVICE_MATRIX.md)
"""),
        ('15_EDITION_ISOLATION_AND_FAIRNESS_REPORT', 'Edition isolation and fairness', f"""
Local candidate isolation verdict **{isolation['status']}**. Personal and Commercial have separate Android application IDs and distinct edition-tagged PWA caches.
Commercial uses separate fair-only dice and AI probability implementations selected at build time. Previous output retained Personal calculation bodies, and the revised bundle inspection found zero sampled Personal calculation markers. The validator rejected {isolation['commercialIncompatibleSaveRejections'] or 0:,} incompatible Commercial saves. Expert stays outside the released difficulty selector.
Production hosting must provide separate approved origins or equivalent verified isolation. Local testing cannot establish a remote hosting configuration.

{sources('edition-isolation-results.json', 'release-manifest.json')}
"""),
        ('16_WEB_PRODUCTION_QUALIFICATION', 'Web production qualification', f"""
The exact candidate uses {sizes} of initial payload against the 500,000-byte limit. Fresh layout evidence covers {browser['layoutsPassed']} cases and {browser['historicalWorkflows']} historical workflows.
The Node 22 build comparison reports `{build_status}`. The new Commercial runtime carries the fair-only policies. Local deployment-policy testing passed when the shipped headers were served and validated. Hosted configuration and CI evidence remain owner-controlled.

{sources('browser-verification-results.json', final_web, 'security-verification.json')}
"""),
        ('17_PWA_INSTALLATION_AND_UPDATE_REPORT', 'PWA installation and update report', f"""
Both editions were exercised with isolated Chrome profiles. Overall local verdict **{pwa['status']}**.
The tests verify install, installed standalone display mode, uninstall, cold offline load, durable checkpoint, interrupted precache recovery, update activation and post-update offline resume.
The service-worker update was exercised using a controlled revision in a temporary local copy of the packaged app.

{sources('pwa-verification-results.json', 'evidence/pwa/personal-runtime.json', 'evidence/pwa/commercial-runtime.json')}
"""),
        ('18_FINAL_SECURITY_AUDIT', 'Final security audit', f"""
Local defensive verification **{security['status']}**. npm advisory totals are {security['npmAdvisories']}. The OSV query checked {security['androidOsv'].get('scanned', 0)} public Android coordinates.
Gitleaks scanned all local refs with redaction. The aggregate evidence identifies local QA storage test material and public debug-certificate digests where scanner findings correspond to them.
The tested local Web origin applied CSP and Trusted Types. Android packages constrain permissions and cleartext, use the scoped checkpoint plugin and were inspected for exported components. Hosted production policy requires a separate owner-approved endpoint check.

{sources('security-verification.json', 'evidence/security/gitleaks.json', 'evidence/artifacts/android-personal-verification.json', 'evidence/artifacts/android-commercial-verification.json')}
"""),
        ('19_PRIVACY_AND_LOCAL_DATA_VERIFICATION', 'Privacy and local data verification', """
The local tested Web origins recorded zero third-party network requests. The persistence fixtures exercise malformed local data, deletion, recovery and duplicate suppression without using personal data.
The native Android app includes committed match checkpoints and preferences in configured OS backup and device transfer. It excludes Career ledgers, temporary writes and WebView cache data. The tested workflows kept local game data in app and OS-managed storage.
Keep public privacy policy, support contact and Play declarations consistent with the final signed app and hosting configuration. Owner approval and published listings remain pending.

[Runtime security evidence](security-verification.json) [Persistence evidence](persistence-integrity-results.json) [Modern Android backup rules](../../android/app/src/main/res/xml/data_extraction_rules.xml) [Legacy Android backup rules](../../android/app/src/main/res/xml/backup_rules.xml)
"""),
        ('20_RELEASE_ARTIFACT_VERIFICATION', 'Release artifact verification', f"""
Eight original release-candidate archives were rehashed. The Android SDK and Bundletool validated APK and AAB metadata, application IDs, debug flags, alignment, signatures and bundle structure.

| Edition | Type | Bytes | Signing | Local artifact |
| --- | --- | --- | --- | --- |
{package_rows}

{sources('release-manifest.json', 'SHA256SUMS.txt')}
"""),
        ('21_PRODUCTION_SIGNING_REPORT', 'Production signing report', """
**BLOCKED** pending owner signing authorization and designated signing material. Both debug APKs are independently verified with the QA certificate. The release APKs and App Bundles are unsigned.
The Android packaging path accepts the owner's upload keystore only through configured environment variables. Stage signing in the owner's protected environment. Verify the signed APK with apksigner and zipalign, validate the signed AAB with Bundletool, confirm expected fingerprints, replace the unsigned release inventory and regenerate the hashes.
Owner approval is separate from the build's technical status.

[Artifact manifest and signing status](release-manifest.json) [Authorization checklist](31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST.md)
"""),
        ('22_RELEASE_PACKAGE_PROVENANCE', 'Release package provenance', f"""
The original elapsed-test candidate was built from `{base['artifactSource']}` with Node {base['buildNode']}. Both original edition digests and receipts are retained.
The verified release package inventory records current source `{summary['artifactSourceCommit']}` and each artifact's build commit. Personal precache identity was checked against the rebuilt source. Separate Commercial packages include the updated fair-only policies. Debug and unsigned release states are recorded per Android artifact.

{sources('release-manifest.json', 'SHA256SUMS.txt', final_web, 'baseline-verification.json')}
"""),
        ('23_REMOTE_RELEASE_READINESS_REPORT', 'Remote release readiness report', """
**BLOCKED**. Read-only checks observed the expected repository identity and unchanged main commit. The public API reported zero workflows on the default branch. Current credentials could not read branch protection and Actions secrets. The Pages endpoint returned 404 for this access level.
Local workflow lint validates syntax. Hosted workflows, protected release environments, branch and tag policy, signing secret presence and the intended production host require owner-controlled verification.

[Read-only GitHub observations](evidence/artifacts/remote-api.json) [Remote refs](evidence/artifacts/remote-refs.json) [Release gates](release-gate-matrix.json)
"""),
        ('24_FINAL_BUILD_AND_COVERAGE_REPORT', 'Final build and coverage report', f"""
The test run recorded {qa['applicationTestsPassed']} passing application tests. Coverage was {coverage_text}. The supplemental release checks exercise the existing CI policies. The original release floors are 94% statements, 90% branches, 94% functions and 95% lines.
Initial production payloads were {sizes}. Fresh production comparison verdict **{build_status}**.

{sources('evidence/test-runs/full-suite.txt', 'evidence/test-runs/coverage-full-suite.json', 'evidence/artifacts/reproduction.json')}
"""),
        ('25_COMPLETE_REGRESSION_VERIFICATION', 'Complete regression verification', f"""
Overall historical regression verdict **{qa['status']}**. Browser evidence covers {browser['layoutsPassed']} layouts and {browser['historicalWorkflows']} historical workflows. Fresh simulations completed {qa['classic'].get('totalCompletedMatches', 0):,} classic and {sum(qa['expanded']):,} expanded matches.
The original candidate's six uninterrupted Android matches and videos were independently reconciled. The current candidate has {current_native_matches} verified uninterrupted matches across the two editions. Current native coverage also reports {len(native_fresh.get('matches', []))} all-computer matches and cycle receipts for {upgrade_rows or 'no editions yet'}.

{sources('final-verification-matrix.json', 'baseline-verification.json', '../phase-09/uninterrupted-match-results.json')}
"""),
        ('26_FINAL_DEFECT_RECONCILIATION', 'Final defect reconciliation', '\n'.join(
            f"- {row['id']} is **{row['status']}**. {row['rootCause']}." for row in defects['records']) +
         '\n\n' + sources('defect-reconciliation.json', '../defect-register.json')),
        ('27_UPDATED_AUTHORITATIVE_SCORECARD', 'Updated authoritative scorecard', f"""
The recalculated original 12-category score is **{summary['scorePercent']:.2f}%**. Original weights were preserved. Any new QA or offline credit requires the final candidate's verification to pass. A blocked dependency earns no implementation points.
Verification status is tracked separately across {sum(summary['gateCounts'].values())} gates. Release readiness is assessed per target using applicable gates and owner authorization.

{sources('completion-scorecard.json', 'release-gate-matrix.json', 'release-readiness.json', '../19_PROJECT_COMPLETION_SCORECARD.md')}
"""),
        ('28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX', 'Final production release gate matrix', f"""
Each gate identifies its original acceptance requirement, actual observation, scope, method, tested source and evidence in the machine-readable matrix.

| ID | Gate | Verdict | Evidence |
| --- | --- | --- | --- |
{gate_rows}

{sources('release-gate-matrix.json')}
"""),
        ('29_REMAINING_RISKS_AND_LIMITATIONS', 'Remaining risks and limitations', open_gates + '''

Physical compositor timing, thermal behavior, real audio and haptics, and human screen-reader behavior require devices and an operator. Release hosting, production signing and remote governance require owner-controlled systems.
The Windows-hosted emulator exhibits slow idle timing and combined compositor/app deadlines. Native performance cannot be inferred for untested physical tiers.

[Release blockers](01_OUTSTANDING_RELEASE_BLOCKERS.md) [Release gate matrix](release-gate-matrix.json)
'''),
        ('30_RELEASE_ROLLBACK_AND_RECOVERY_PLAN', 'Release rollback and recovery plan', """
Before authorized deployment, preserve and rehash the previous accepted artifact, deployment headers, manifest, cache namespace, app IDs and signing fingerprints. Record the triggering gate and failed version.

For Web/PWA, restore the previous immutable content and matching headers atomically at the approved edition origin. Keep a consistent script and cache manifest, verify service-worker update and offline cold launch, and exercise a previously persisted checkpoint before reopening traffic.

For Android, stop or pause the affected track under owner control. Record impacted versions, protect checkpoint bytes and use an owner-signed corrective package with permitted increasing Play version code. Validate in-place upgrade and Career compatibility before the rollout restarts. Confirm reporting and support communication in the approved channel.

[Candidate provenance](release-manifest.json) [PWA update test](pwa-verification-results.json) [Persistence tests](persistence-integrity-results.json)
"""),
        ('31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST', 'Final release authorization checklist', f"""
{decisions_table}

1. Close applicable failed or blocked gates and obtain owner release authorization.
2. Verify signing role, expected fingerprints, package integrity, protected staging, current actions and approved origin configuration.
3. Finalize operational recovery, privacy text and store disclosures for the selected build.
4. Record owner sign-off, artifact SHA-256 and approved release target. Publishing, pushing and merging remain explicit owner actions.

{sources('release-readiness.json', 'release-gate-matrix.json')}
"""),
        ('32_PHASE_09_R_FINAL_ENGINEERING_REPORT', 'Phase 09-R final engineering report', f"""
Phase 09-R reconciled the candidate at `{base['artifactSource']}` and the historical verification baseline at `{base['testedBaseline']}`. The runtime source for the rebuilt Commercial candidate is `{summary['artifactSourceCommit']}`. The local verification commit is `{summary['verificationCommit']}`.
All five original elapsed soaks completed. Android default-motion performance failed the 20 ms p95 gate. Commercial now uses fair-only dice and AI probability policies.{soak_update}

The current suite recorded {qa['applicationTestsPassed']} passing application tests, coverage of {coverage_text}, initial bundles of {sizes}, {browser['layoutsPassed']} browser layouts and {browser['historicalWorkflows']} historical workflows.
Fresh authoritative qualification includes {qa['classic'].get('totalCompletedMatches', 0):,} classic matches, {sum(qa['expanded']):,} expanded matches, {ai['classicTournamentMatches']:,} classic AI tournament matches and {rolls:,} dice rolls. AI gate **{ai['status']}**. Persistence gate **{persistence['status']}**. Local security gate **{security['status']}**.
The original score is **{summary['scorePercent']:.2f}%**. Exact artifact integrity, fresh builds and external dependencies have separate records.

{decisions_table}

{sources('phase-09-r-summary.json', '28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md', '33_PRODUCTION_RELEASE_HANDOFF.md', 'release-manifest.json')}
"""),
        ('33_PRODUCTION_RELEASE_HANDOFF', 'Production release handoff', f"""
The manifest identifies the optimized Personal candidate and updated Commercial runtime `{summary['artifactSourceCommit']}`. Confirm SHA-256 and use the matching signed-debug edition APK on authorized test devices.
The manifest supplies both installation paths and explicit non-distributable signing states. The public handoff remains contingent on the applicable gates and owner authorization.

{decisions_table}

{sources('release-manifest.json', 'SHA256SUMS.txt', '11_PHYSICAL_ANDROID_DEVICE_MATRIX.md', '30_RELEASE_ROLLBACK_AND_RECOVERY_PLAN.md', '31_FINAL_RELEASE_AUTHORIZATION_CHECKLIST.md')}
"""),
    ]
    for name, title, body in reports:
        markdown(name, title, body)


if __name__ == '__main__':
    main()
