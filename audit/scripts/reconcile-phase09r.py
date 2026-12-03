"""Reconcile Phase 09 claims with test records and the local files they describe."""

from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import subprocess


def read(file):
    return json.loads(Path(file).read_text(encoding='utf-8-sig'))


def sha256(file):
    with Path(file).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def write(file, payload):
    Path(file).write_text(json.dumps(payload, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


prior = Path('audit/phase-09')
audit = Path('audit/phase-09-r')
evidence = audit / 'evidence'
baseline = '57ce6f9db0a9221bc1320d4799d36853f6882f71'
old = read(prior / 'phase-09-summary.json')
artifacts = read(prior / 'artifact-checksums.json')['files']
artifact_manifest = read(prior / 'evidence/artifacts/release-manifest.json')
browser = read(prior / 'browser-verification.json')
matches = read(prior / 'uninterrupted-match-results.json')
coverage = read(prior / 'coverage-results.json')
assert git('rev-parse', 'main') == 'efbc038009f891fa463a60f184ae7afaa676abb5'
git('merge-base', '--is-ancestor', baseline, 'HEAD')
git('diff', '--exit-code', old['artifactCheckoutCommit'], baseline, '--',
    'src/app', 'public', 'android/app', 'angular.json', 'package-lock.json', 'ngsw-config.json', 'ngsw-config.commercial.json')
assert sha256('package-lock.json') == artifact_manifest['lockfileSha256']
assert len(artifacts) == 8 and all(sha256(file) == digest for file, digest in artifacts.items())
assert {row['sha256'] for row in artifact_manifest['archives']} == set(artifacts.values())
assert browser['qualifiedLayouts'] == 1100 and browser['historicalWorkflows'] == 27
assert browser['historicalWorkflowsPassed']
assert old['passingApplicationTests'] == coverage['actualTestsPassed'] == 273
assert coverage['passed']['historical'] and coverage['passed']['release']
assert matches['complete'] == 6
clips = {clip['file']: clip['sha256'] for clip in matches['playback']['recordings']}
assert len(clips) == 6 and all(sha256(file) == digest for file, digest in clips.items())
for edition in ('personal', 'commercial'):
    apk = next(row for row in artifact_manifest['archives']
               if row['edition'] == edition and row['kind'] == 'debug')
    upgrade = read(prior / f'evidence/android/{edition}-phase09-upgrade.json')
    assert upgrade['toSha256'] == apk['sha256'] and upgrade['nativeForegroundCycles'] == 200
    assert upgrade['status'] == 'PASS' and upgrade['checkpointPreserved'] and upgrade['careerPreserved']
    for row in matches['matches']:
        if row['edition'] == edition:
            assert row['installedSha256'] == apk['sha256'] and row['status'] == 'PASS'
            assert row['recording']['sha256'] == clips[row['recording']['file']]

durations = {'ai': 8, 'android': 8, 'lifecycle': 4, 'offline': 8, 'online': 8}
soaks = []
soak_folder = evidence / 'soak-tests'
original_runs = [*sorted(soak_folder.glob('candidate-*.ndjson')), soak_folder / 'native-personal.ndjson']
for file in original_runs:
    records = [json.loads(line) for line in file.read_text(encoding='utf-8').splitlines() if line]
    first, last = records[0], records[-1]
    seconds = [row['elapsedMs'] for row in records]
    assert seconds == sorted(seconds)
    assert last['requiredMs'] == durations[last['mode']] * 3_600_000
    start = datetime.fromisoformat(first['timestamp'].replace('Z', '+00:00')) - timedelta(milliseconds=first['elapsedMs'])
    soaks.append({**last, 'estimatedStartUtc': start.isoformat(),
                  'firstHeartbeatElapsedMs': first['elapsedMs'], 'heartbeats': len(records) - 1,
                  'sourceCommit': old['artifactCheckoutCommit'], 'version': artifact_manifest['version'],
                  'evidence': file.relative_to(audit).as_posix(), 'sha256': sha256(file)})
complete = [row for row in soaks if row['status'] == 'PASS' and row['elapsedMs'] >= row['requiredMs']]
assert {row['mode'] for row in complete} == durations.keys()
native = read(evidence / 'android/phase09-personal-soak.json')
assert native['status'] == 'PASS' and native['soakElapsedMs'] == next(
    row['elapsedMs'] for row in complete if row['mode'] == 'android')

write(audit / 'baseline-verification.json', {
    'status': 'PASS', 'testedBaseline': baseline, 'artifactSource': old['artifactCheckoutCommit'],
    'branch': git('branch', '--show-current'), 'main': git('rev-parse', 'main'),
    'trackedBaselineWasClean': True,
    'lateBaselineOutput': 'audit/phase-09/evidence/android/personal-phase09-soak.json',
    'buildNode': artifact_manifest['webNode'],
    'node22WebReproduction': read(prior / 'evidence/artifacts/web-node22-reproduction.json'),
    'lockfileSha256': artifact_manifest['lockfileSha256'], 'verifiedArtifactHashes': len(artifacts),
    'verifiedRecordingHashes': len(clips), 'previousScore': old['scorePct'],
    'tests': old['passingApplicationTests'], 'layouts': browser['qualifiedLayouts'],
    'historicalBrowserWorkflows': browser['historicalWorkflows'], 'coverage': coverage,
    'uninterruptedMatches': matches['complete'], 'nativeForegroundCyclesPerEdition': 200,
    'sourceReferences': [
        '../19_PROJECT_COMPLETION_SCORECARD.md', '../phase-06/27_PHASE_06_FINAL_REPORT.md',
        '../gameplay-refinement', '../phase-07/qualification/01_ORIGINAL_ACCEPTANCE_MATRIX.md',
        '../phase-07/25_PHASE_07_FINAL_REPORT.md', '../phase-08/30_PHASE_08_FINAL_REPORT.md',
        '../phase-09/32_PRODUCTION_RELEASE_GATE_MATRIX.md', '../phase-09/33_PHASE_09_FINAL_ENGINEERING_REPORT.md',
        '../defect-register.json'
    ],
    'historicalSimulationSamples': read(prior / 'evidence/simulations/phase06-simulations-summary.json')
})
write(audit / 'soak-test-register.json', {'status': 'PASS', 'requiredHours': durations, 'runs': soaks})
write(audit / 'soak-test-results.json', {
    'status': 'PASS', 'qualifiedSource': old['artifactCheckoutCommit'], 'version': artifact_manifest['version'],
    'completed': complete,
    'limitations': ['Start markers are reconstructed from elapsed time and timestamp where separately available.',
                    'Existing soak receipts have no continuous memory sampling or complete move counters.',
                    'The native soak covered the Personal build on an emulator. Device qualification is separate.']
})
