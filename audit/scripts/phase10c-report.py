"""Build the Phase 10C handoff from retained qualification and measured receipts."""
from collections import Counter
import json
from math import ceil
import os
import platform
from pathlib import Path
import subprocess
from statistics import mean


ROOT = Path('audit/phase-10C-ui-qualification')
EVIDENCE = ROOT / 'evidence'
DIST = Path('dist/phase-10C')
PRIOR = Path('audit/phase-10B-ui-remediation')
BASELINE = 'b15c7b547a49d8c9b6870643f38b1343ab53aa97'
GROUPS = {'desktop': 'Desktop Web', 'mobile': 'Mobile Web', 'pwa': 'PWA', 'android': 'Android'}


def read(path, default=None):
    return json.loads(path.read_text(encoding='utf-8-sig')) if path.is_file() else default


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')


def doc(name, title, body):
    (ROOT / (name + '.md')).write_text(f'# {title}\n\n{body.strip()}\n', encoding='utf-8')


def table(columns, rows):
    return '\n'.join('| ' + ' | '.join(map(str, row)) + ' |' for row in [columns, ['---'] * len(columns), *rows])


def percentiles(samples):
    values = sorted(samples)
    return {key: round(values[ceil(p * len(values)) - 1], 2) for key, p in
            [('p50', .5), ('p90', .9), ('p95', .95), ('p99', .99), ('max', 1)]} if values else {}


def distribution(metrics):
    return ' / '.join(f'{metrics[key]:.1f}' for key in ('p50', 'p90', 'p95', 'p99', 'max')) if metrics else 'Unverified'


manifest = read(EVIDENCE / 'candidate/build-manifest.json', {})
candidate = manifest.get('sourceCommit') or os.environ.get('LUDO_PHASE10C_SOURCE_COMMIT')
layout_rows = []
for edition in ('personal', 'commercial'):
    receipt = f'evidence/candidate/browser-layout/{edition}/matrix.json'
    rows = read(ROOT / receipt, [])
    if rows:
        layout_rows.append([edition, len(rows), sum(row['overflow'] > 0 for row in rows),
                            sum(bool(row['clippedDefaultNames']) for row in rows), sum(bool(row['errors']) for row in rows),
                            f'[Matrix]({receipt})'])
layout_table = table(['Edition', 'Viewports × seat counts', 'Overflow cases', 'Clipped-name cases', 'Runtime error cases', 'Receipt'], layout_rows)
engine_matches = sum(row['games'] for row in read(EVIDENCE / 'candidate/engine-matches.json', []))
baseline = read(PRIOR / 'evidence/scorecard.json')
retained_manifest = read(PRIOR / '17_BUILD_MANIFEST.json')
bundles = {record['edition']: record for record in manifest.get('artifacts', [])}
retained = {record['edition']: record for record in retained_manifest['artifacts']}
by_platform = {platform_name: {} for platform_name in GROUPS.values() if platform_name != 'Android'}
by_platform.update({'Android Personal': {}, 'Android Commercial': {}})

test_rows = []
for cohort, commit in [('baseline', BASELINE), ('candidate', candidate)]:
    report_path = EVIDENCE / cohort / 'application-vitest.json'
    raw = read(report_path)
    if raw:
        tests = raw.get('testResults', [])
        skipped = raw['numTotalTests'] - raw['numPassedTests'] - raw['numFailedTests']
        elapsed = max(test['endTime'] for test in tests) - raw['startTime']
        receipt = dict(sourceCommit=commit, status='PASS' if raw['success'] else 'FAIL',
                       total=raw['numTotalTests'], passed=raw['numPassedTests'], failed=raw['numFailedTests'],
                       skipped=skipped, durationMs=round(elapsed), environment={ 'os': platform.platform(),
                           'node': subprocess.check_output(['node', '--version'], text=True).strip() },
                       failureLogs=[test['message'] for test in tests if test.get('message')],
                       rawReport='application-vitest.json')
        write(EVIDENCE / cohort / 'application-receipt.json', receipt)
        test_rows.append([cohort, receipt['status'], receipt['total'], receipt['passed'], receipt['failed'],
                          skipped, f'{elapsed / 1000:.1f}', f'[Receipt](evidence/{cohort}/application-receipt.json)'])

metrics = []
for cohort, commit, expected in [('baseline', BASELINE, retained), ('candidate', candidate, bundles)]:
    for file in sorted([*(EVIDENCE / cohort).glob('*.json'), *(EVIDENCE / 'window-verified' / cohort).glob('*.json')]):
        if not any(file.name == f'{key}-{edition}.json' for key in GROUPS for edition in ('personal', 'commercial')):
            continue
        raw = read(file)
        samples = raw['samples']
        kind, edition = raw['platform'], raw['edition']
        platform_name = GROUPS[kind] + (f' {edition.title()}' if kind == 'android' else '')
        checks = raw.get('windowChecks', [])
        clear_window = len(checks) >= 12 and all(check['clear'] for check in checks)
        artifacts_match = (edition in expected and raw['sourceCommit'] == commit and
                           raw.get('artifactSha256') == expected[edition]['sha256' if kind == 'android' else 'precacheSha256'])
        label = f'{cohort} (window qualification)' if 'window-verified' in file.parts else cohort
        row = dict(cohort=label, platform=platform_name, edition=edition, proof=file.relative_to(ROOT).as_posix(),
                   status=raw['status'], complete=raw['status'] == 'PASS' and len(samples) == 100 and artifacts_match and
                          (kind != 'android' or clear_window), windowChecks=checks,
                   samples=len(samples), expected=raw['expectedInteractions'], artifactVerified=artifacts_match,
                   input=percentiles([s['feedback'] - s['start'] for s in samples if 'feedback' in s]),
                   eventToFeedback=percentiles([s['feedback'] - s['eventTime'] for s in samples if 'feedback' in s]),
                   spin=percentiles([s['spin'] - s['start'] for s in samples if 'spin' in s]),
                   eventToSpin=percentiles([s['spin'] - s['eventTime'] for s in samples if 'spin' in s]),
                   frame=percentiles([f for s in samples for f in s['frames']]),
                   checkpoint=percentiles([w['finished'] - w['start'] for s in samples for w in s['checkpoints'] if 'finished' in w]),
                   spinBeforeCheckpoint=sum(bool(s['checkpoints'] and 'spin' in s and
                       any(s['spin'] < w.get('finished', -1) for w in s['checkpoints'])) for s in samples))
        metrics.append(row)
        if kind != 'android' or checks:
            by_platform[platform_name].setdefault(cohort, []).append(row)

ledger = []
transitions = Counter()
for old in baseline['ledger']:
    platform_name = old['platform']
    was = old['transition'].split(' -> ')[-1]
    current, receipt, category = was, None, 'Retained Phase 10B evidence'
    if old['criterion'] == 'input':
        tests = by_platform[platform_name]
        before, after = tests.get('baseline', []), tests.get('candidate', [])
        required = 1 if platform_name.startswith('Android ') else 2
        if len(after) == required and all(row['complete'] for row in after):
            current = 'P' if all(row['input']['p95'] <= 50 for row in after) else 'F'
            receipt = [row['proof'] for row in after]
            category = 'Current trusted inputs'
            if was == 'F' and current == 'P':
                category = ('Reproduced defect resolved' if len(before) == required and all(row['complete'] for row in before)
                            and any(row['input']['p95'] > 50 for row in before) else 'Failed criterion requalified')
            if was == 'P' and current == 'F':
                category = ('Matched product regression' if len(before) == required and all(row['complete'] for row in before)
                            and all(row['input']['p95'] <= 50 for row in before) else 'Historical pass not reproduced')
    weight = old['weight'] / len(by_platform)
    transitions[was + ' -> ' + current] += weight
    if (was, current) in [('F', 'P'), ('P', 'F')]:
        transitions[category] += weight
    ledger.append(dict(platform=platform_name, criterion=old['criterion'], weight=old['weight'], baseline=was,
                       result=current, evidence=receipt, category=category))

platform_rows = []
for platform_name in by_platform:
    checks = [row for row in ledger if row['platform'] == platform_name]
    passing = sum(row['weight'] for row in checks if row['result'] == 'P')
    failed = sum(row['weight'] for row in checks if row['result'] == 'F')
    prior = sum(row['weight'] for row in checks if row['baseline'] == 'P')
    platform_rows.append([platform_name, prior, passing, passing - prior, passing + failed, failed, 100 - passing - failed])
overall = [round(mean(row[i] for row in platform_rows), 2) for i in range(1, 7)]
score_table = table(['Platform', '10B', '10C', 'Change pp', 'Coverage', 'Failed', 'Unverified'],
                    platform_rows + [['Overall', *[f'{number:.2f}' for number in overall]]])
scorecard = dict(sourceCommit=candidate, status='PUBLIC_NO_GO', score=overall[1], baseline=overall[0], coverage=overall[3],
                 failed=overall[4], unverified=overall[5], target=98, gapToTarget=round(98-overall[1], 2),
                 equipmentCeiling=96, platforms=platform_rows, transitions=dict(transitions), ledger=ledger)
write(EVIDENCE / 'scorecard.json', scorecard)
write(DIST / 'audit/final-ui-scorecard.json', scorecard)
write(EVIDENCE / 'latency-summary.json', metrics)

test_table = table(['Run', 'Verdict', 'Total', 'Passed', 'Failed', 'Skipped', 'Seconds', 'Receipt'], test_rows)
performance_table = table(['Run', 'Platform', 'Edition', 'Samples', 'Feedback ms', 'Spin ms', 'Event to feedback p95 ms',
                           'Event to spin p95 ms', 'Dice frame ms', 'Write ms', 'Pre-commit spins', 'Receipt'],
    [[r['cohort'], r['platform'], r['edition'], r['samples'], distribution(r['input']), distribution(r['spin']),
      r['eventToFeedback'].get('p95', 'Unverified'), r['eventToSpin'].get('p95', 'Unverified'),
      distribution(r['frame']), distribution(r['checkpoint']), r['spinBeforeCheckpoint'], f"[{r['status']}]({r['proof']})"] for r in metrics])
native_input = table(['Edition', 'Run', 'Handler to feedback p95 ms', 'Handler to spin p95 ms',
                      'Input event to spin p95 ms', 'Spins before write acknowledgment'],
    [[row['edition'], row['cohort'].split()[0], row['input']['p95'], row['spin']['p95'],
      row['eventToSpin']['p95'], f"{row['spinBeforeCheckpoint']}/{row['samples']}"]
     for row in metrics if row['platform'].startswith('Android ') and row['complete']])
artifact_table = table(['Edition', 'Application ID', 'Bytes', 'SHA-256', 'APK'],
                      [[r['edition'], r['applicationId'], r['bytes'], r['sha256'], r['path']] for r in bundles.values()])


def candidate_receipts(pattern):
    rows = []
    for file in sorted((EVIDENCE / 'candidate').glob(pattern)):
        record = read(file, {})
        if isinstance(record, dict):
            rows.append([file.stem, record.get('status', 'Recorded'), f'[Receipt]({file.relative_to(ROOT).as_posix()})'])
    return table(['Run', 'Verdict', 'Evidence'], rows)


soak_rows = []
for file in sorted((EVIDENCE / 'candidate').glob('*-soak.ndjson')):
    lines = file.read_text(encoding='utf-8-sig').splitlines()
    if lines:
        record = json.loads(lines[-1]); totals = record['totals']
        soak_rows.append([record['edition'], record['status'], f"{record['elapsedMs'] / 1000:.1f}",
                          totals['completedMatches'], totals['savedAndResumed'], f'[Receipt]({file.relative_to(ROOT).as_posix()})'])
soaks = table(['Edition', 'Verdict', 'Elapsed seconds', 'Completed matches', 'Save / resume', 'Receipt'], soak_rows)
action_rows = []
for edition, artifact in bundles.items():
    file = EVIDENCE / f'candidate/offline-actions-{edition}.json'
    report = read(file, {})
    if not report:
        continue
    cases = {case['name']: case for case in report['actions']}
    result = dict(sourceCommit=candidate, artifactSha256=report['manifestSha256'], cases=len(cases), checks={})
    checks = result['checks']
    checks['exactArtifact'] = result['artifactSha256'] == artifact['precacheSha256']
    checks['singleRollAndPips'] = len(cases) == 13 and all(case['stats']['totalRolls'] == 1 and
        case['pips'] == list(range(1, 7)) and dict(case['displayByPlayer']).get(1) == case['dice'] for case in cases.values())
    if len(cases) == 13:
        checks['forward'] = all(cases[f'face{i}']['tokens'][0][0] == 3+i for i in range(1, 7))
        checks['reverse'] = all(cases[name]['stats']['totalCaptures'] == captures and 'reverse' in cases[name]['q']['stages']
                               for name, captures in [('single', 1), ('multiple', 2)])
        checks['homeAndRank'] = cases['home']['tokens'][0][0] == 56 and cases['home']['q']['home'] == 1 and cases['winner']['rank'] == [1]
        checks['invalidAndStack'] = cases['invalid']['stats']['totalMoves'] == 0 and cases['stack']['tokens'][0] == [3, 3, 6, 3]
    result['status'] = 'PASS' if report['status'] == 'PASS' and all(checks.values()) else 'FAIL'
    proof = EVIDENCE / f'candidate/offline-actions-{edition}-receipt.json'
    write(proof, result)
    action_rows.append([edition, len(cases), result['status'], f'[Receipt]({proof.relative_to(ROOT).as_posix()})'])
action_table = table(['Edition', 'Controlled offline cases', 'Verdict', 'Receipt'], action_rows)
contrast_rows = []
for cohort in ('baseline', 'candidate'):
    for file in sorted((EVIDENCE / cohort).glob('pwa-*.json')):
        receipt = read(file, {})
        if not isinstance(receipt, dict):
            continue
        for audit in receipt.get('settingsAudit', []):
            ratios = [sample['ratio'] for sample in audit['colors'] if sample['label'] and sample['ratio'] is not None]
            focus = sum(sample['insideDialog'] and sample['visible'] and sample['outline'] != 'none' for sample in audit['focus'])
            screenshot = file.relative_to(ROOT).as_posix().replace('.json', f"-settings-focus-{audit['theme']}.png")
            contrast_rows.append([cohort, file.stem, audit['theme'], len(ratios), min(ratios, default='Unverified'),
                                  focus, f"[Screenshot]({screenshot})" if (ROOT / screenshot).is_file() else 'Unavailable'])
contrast = table(['Run', 'Build', 'Theme', 'Solid text samples', 'Minimum ratio', 'Visible focus out of four', 'Evidence'], contrast_rows)
gain = read(EVIDENCE / 'candidate/pwa-gain-analysis.json', [])
gain_table = table(['Digital recording', 'Gain %', 'Peak', 'Full-scale samples'],
                   [[r['file'], r['gain'], r.get('peak', 'No audio packets'), r.get('fullScaleSamples', 'Unverified')] for r in gain])
trace = read(EVIDENCE / 'perfetto/analysis.json', {})
trace_rows = []
for trial in trace.get('traces', []):
    late = [row for row in trial['frames'] if row['presentation'] == 'Late Present']
    trace_rows.append([Path(trial['file']).name, sum(row['frames'] for row in late),
                       sum(row['frames'] for row in late if 'App Deadline Missed' in (row['jank'] or '')),
                       len(trial['traceLoss'])])
trace_table = table(['Capture', 'Late records', 'App deadline missed records', 'Loss markers'], trace_rows)
forward_rows = []
for file in sorted((EVIDENCE / 'perfetto/performance').glob('*-native-profile.json')):
    report = read(file)
    stages = [trial['stages']['forward'] for trial in report['results'] if trial['name'] == 'six-step']
    frames = [value for stage in stages for value in stage.get('frameIntervalsMs', [])]
    work = [value for stage in stages for value in stage.get('schedulerWorkMs', [])]
    forward_rows.append([report['edition'], 'Candidate' if 'candidate' in file.name else 'Baseline', len(frames),
                         distribution(percentiles(frames)), percentiles(work).get('p95', 'Unverified'),
                         f'[Receipt]({file.relative_to(ROOT).as_posix()})'])
forward_table = table(['Edition', 'Run', 'Forward frames', 'Frame distribution ms', 'Scheduler work p95 ms', 'Evidence'], forward_rows)
native_recovery = []
verified_upgrades = []
for edition, artifact in bundles.items():
    upgrade = read(EVIDENCE / f'candidate/android/{edition}-phase09-upgrade.json', {})
    proof_name = f'evidence/candidate/recovery-recheck/android/{edition}-phase09-upgrade.json'
    recovered = read(ROOT / proof_name, {})
    recovery = recovered.get('pendingRollForceStop', {})
    saved = upgrade.get('checkpointPreserved') and upgrade.get('careerPreserved')
    digest = upgrade.get('toSha256')
    passed = (saved and upgrade.get('nativeForegroundCycles') == 200 and digest == artifact['sha256'] and
              recovered.get('status') == 'PASS' and recovered.get('toSha256') == digest and
              all(recovery.get(key) == 1 for key in ('committedRolls', 'committedMoves')))
    if passed:
        verified_upgrades.append(edition)
    if upgrade:
        native_recovery.append([edition, 'PASS' if passed else recovered.get('status', 'Pending recheck'), bool(saved),
                                upgrade.get('nativeForegroundCycles', 0), recovery.get('committedRolls', 'Unverified'),
                                recovery.get('committedMoves', 'Unverified'),
                                f'[Recheck]({proof_name})' if recovered else 'Pending'])
recovery_table = table(['Edition', 'Verdict', 'Saved match and Career', 'Foreground cycles', 'Recovered rolls', 'Recovered moves', 'Receipt'], native_recovery)

doc('01_PHASE_10C_BASELINE_AUDIT', 'Phase 10C baseline audit', f'''
Phase 10C starts from runtime `{BASELINE}` and qualification `bd939ee` on its own local feature branch. Phase 10B recorded 77.60% passing weight and 84.00% coverage. The earlier APKs, manifests and raw receipts were retained. The Phase 10B application log records 307 passing tests. Its UTF-16 encoding caused two generated reports to miss the count. Both reports now link directly to that unchanged log.

{test_table}

[Retained build manifest](../phase-10B-ui-remediation/17_BUILD_MANIFEST.json) / [Retained scorecard](../phase-10B-ui-remediation/15_WEIGHTED_SCORECARD.md)
''')
doc('02_REPRODUCED_DEFECT_REGISTER', 'Reproduced defects', '''
| Defect | Evidence and disposition |
| --- | --- |
| Missing historical receipt in report | UTF-16 log decoded with a UTF-8 codec. Corrected the parser and report text. |
| Application suite timeout | The candidate splits the 21 setup configurations into three mode-scoped tests. Every engine and DOM assertion runs. |
| Native spin starts after durable write | The opening rotation uses the previous face and continues into the confirmed animation. |
| Failed native write could reach settlement | The app returns to roll-ready with the same pending draw held. A volatile resume keeps it hidden. |
| Temporary tumble values changed the accessible name | The die retains the settled accessible value until the next authoritative face settles. |
| Installed response and Android frame delivery | Use matched receipts for measured results and retain the existing thresholds. |

[Application receipts](09_FULL_APPLICATION_TEST_RESULTS.md) / [Benchmarks](11_BEFORE_AFTER_BENCHMARKS.md)
''')
doc('03_DICE_LATENCY_ROOT_CAUSE', 'Dice latency root cause', '''
Phase 10B published a depressed die before the native write and invoked the actual rotation after it. Phase 10C starts a short result-independent twist and keeps the previous face in the presentation state. The guarded timeline inherits the latest transform. On write failure the uncommitted result stays hidden, and another attempt reuses the stored pending draw. The playback tests hold the write explicitly to test that boundary independent of host timers.

The probes record trusted event timestamps, handler entry, disabled state, sampled rotations, bridge writes, settlement and whether move controls or automatic movement are available at settlement. RequestAnimationFrame samples show DOM and frame cadence. Physical display and compositor timing require separate evidence.

Six-seat Personal screenshots captured while JavaScript waited for the write acknowledgment show the previous face upright on the retained build and rotated on the candidate. Both images preserve the previous face and withhold the committed six. [Retained screenshot](evidence/window-verified/screenshots/baseline/android/personal-pending-roll-preview.png) / [Candidate screenshot](evidence/window-verified/screenshots/candidate/android/personal-pending-roll-preview.png)

[Benchmarks and raw samples](11_BEFORE_AFTER_BENCHMARKS.md)
''')
doc('04_ANDROID_RENDERING_OPTIMIZATION', 'Android rendering and frame delivery', '''
The die uses transforms for the result-independent preview. Temporary face labels no longer update as the cube spins. The brightness filter applies to individual faces on hover-capable input. Initial Web bundles defer the 3D die renderer with the game view after the shell's pip lookup moved into the shared model. The Personal preflight was 500.54 kB before deferral and 495.49 kB after deferral. The final builds measured 495.82 kB Personal and 494.07 kB Commercial. The original 500 kB budget remains in effect.

The input and frame evidence use distinct metrics. WebView frame samples do not establish presented-frame timing on a handset. FrameTimeline counts include separate app and compositor records from the device capture.

Every capture contains late presentation and app deadline misses. RenderThread has the largest traced CPU total in all 12 captures. The six-step JavaScript scheduler measures 2.5–4.0 ms at p95 while the WebView cadence measures about 50 ms. The 20 ms frame goal remains open. These captures offer no individual cost breakdown for SVG, Angular, garbage collection or audio decode. [Raw trace analysis](evidence/perfetto/analysis.json)

''' + forward_table + '\n\n' + trace_table + '''

[Phase 10B app and compositor captures](../phase-10B-ui-remediation/14_BEFORE_AFTER_BENCHMARKS.md) / [Current benchmarks](11_BEFORE_AFTER_BENCHMARKS.md)
''')
doc('05_ANIMATION_QUALITY_REPORT', 'Animation and canonical movement', '''
The opening preview uses the same previous face its entire lifetime. The established five-stage dice timeline continues from its current rotation and compressive scale. Token correctness remains tied to game-engine waypoints, with the existing pace, reverse paths, Home effects and ranking medals exercised by the retained regression suite and exact-build fixtures.

''' + candidate_receipts('*paths*.json') + '\n\n' + action_table + '\n\n[Application results](09_FULL_APPLICATION_TEST_RESULTS.md)')
doc('06_CROSS_PLATFORM_VISUAL_AUDIT', 'Cross-platform visual audit', '''
The seven-seat mobile capture shows the central die inside the Home hub, numbered tokens inside the yards and a usable roster toggle below the board. The installed PWA settings captures show the blue light-theme and gold dark-theme keyboard indicators. Device cutouts and additional handset configurations require physical testing.

''' + layout_table + '\n\n' + candidate_receipts('browser-workflows/*workflow*.json') + '''

[Seven-seat mobile board](evidence/candidate/browser-workflows/screenshots/board-7p-mobile-390x844.png) / [Light theme focus](evidence/candidate/pwa-gain-personal-settings-focus-light.png) / [Dark theme focus](evidence/candidate/pwa-gain-personal-settings-focus-dark.png) / [Retained Android and Web viewport matrices](../phase-10B-ui-remediation/10_ANDROID_LAYOUT_QUALIFICATION.md)
''')
doc('07_AUDIO_HAPTIC_QUALIFICATION', 'Audio and haptic qualification', '''
Preview rotation starts silently while the native save is outstanding. Activation, sweep and impact belong to the guarded roll timeline. Unit tests assert one of each across three frame cadences and no activation during preview. Physical speaker synchronization and measured vibration remain unverified.

''' + gain_table + '''

[Application results](09_FULL_APPLICATION_TEST_RESULTS.md) / [Retained software timing and digital level measurements](../phase-10B-ui-remediation/09_AUDIO_VISUAL_SYNC_EVIDENCE.md)
''')
doc('08_ACCESSIBILITY_QUALIFICATION', 'Accessibility qualification', '''
The die announces its settled value. Intermediate cosmetic rotations keep that accessible value stable. Keyboard actions still use the same button and legal-move controls. WCAG 2.2 AA is the reference for minimum text contrast, non-text contrast, keyboard access and visible focus. The settings samples use solid backgrounds and real Tab navigation in the standalone PWA. Gradient regions, the wider screen inventory and human TalkBack require separate checks. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

''' + contrast)
doc('09_FULL_APPLICATION_TEST_RESULTS', 'Full application test results', test_table + f'''

The final Vitest run covers application, integration and deterministic regression tests across 83 files. Coverage is 94.64% statements, 90.17% branches, 95.07% functions and 96.13% lines. The app and spec TypeScript checks passed. The release script suite passed all three tests. [Application coverage log](evidence/candidate/application-vitest.log) / [TypeScript receipt](evidence/candidate/typecheck.log) / [Release script receipt](evidence/candidate/release-tests.log)

The separate engine simulation finished {engine_matches} matches across two through eight seats. [Engine simulation receipt](evidence/candidate/engine-matches.json)

''' + candidate_receipts('*runtime*.json'))
doc('10_STRESS_AND_RECOVERY_RESULTS', 'Stress and recovery', '''
The durability test holds the pending write, checks that the visible face remains private, and restores the exact committed face after recreating the app. A separate test fails the native write and attempts the same roll twice. The longer historical eight-hour gate remains open.

The first emulator recovery assertion expected a roll to increment the counter at token selection. The engine increments that counter when the turn resolves. The recheck verifies the exact selected face with the counter still at zero, then commits one move and verifies one accounted roll. The earlier receipts preserve the upgrade and foreground observations.

''' + soaks + '\n\n' + recovery_table + '\n\n' + candidate_receipts('android/*upgrade*.json'))
doc('11_BEFORE_AFTER_BENCHMARKS', 'Before and after benchmarks', '''
Each distribution lists p50, p90, p95, p99 and maximum in milliseconds. The frozen scorecard uses the same event-handler-to-frame measurement as Phase 10B. Event timestamp columns also include the browser queue before the handler. Every observed sample remains in the raw cohort. Only complete 100-interaction cohorts with validated artifact hashes enter the input grade. Each pair uses the same six-seat fixture, input types and default presentation profile. The emulator, browser workload and compiler activity can compete for host resources. Use the per-roll ordering as evidence of the removed visual dependency. Hardware scanout remains unverified.

The first Android force-stop screenshots showed an Android System UI error over the board. Activity Manager supplied no onset timestamp. A cold restart also produced Launcher and System UI dialogs. The earlier WebView samples record transform and bridge order. After the dialogs were dismissed, four matched cohorts each passed 12 unobstructed-window checks and supplied 100 measurements. These runs determine the Android input grades. [Initial diagnostics](evidence/qa-emulator-anr-log.txt) / [Recovery log](evidence/window-verified/emulator-recovery.log) / [Initial obscured image](evidence/candidate/recovery-recheck/android/personal-pending-roll-preview.png)

''' + performance_table + '''

The Android runner takes a platform, edition, APK, receipt path, source commit and interaction count. Run the candidate Personal benchmark on the isolated API 36 AVD.

```powershell
node audit/scripts/phase10c-dice-benchmark.mjs android personal dist/phase-10C/android/Ludo-Arena-Personal-Refined.apk dist/phase-10C/audit/android-personal-recheck.json 8dfe70307d2ca5a34fa8658caf26c950535a73e9 100 --verify-window
```

The retained inputs and exact source hashes are in the build manifests. The browser runner takes a Web or PWA browser build directory in place of an APK, and `desktop`, `mobile` or `pwa` in place of `android`. The repeat command writes a separate receipt.

[Latency summary](evidence/latency-summary.json) / [Artifacts](13_ARTIFACT_MANIFEST.md) / [Retained builds](../phase-10B-ui-remediation/17_BUILD_MANIFEST.json)
''')
doc('12_WEIGHTED_SCORECARD', 'Weighted scorecard', score_table + f'''

Reproduced weighted defects fixed **{transitions['Reproduced defect resolved']:.2f} pp**. Historical failures requalified **{transitions['Failed criterion requalified']:.2f} pp**. Newly verified passing weight **{transitions['U -> P']:.2f} pp**. Matched product regressions **{transitions['Matched product regression']:.2f} pp**. Historical passes not reproduced **{transitions['Historical pass not reproduced']:.2f} pp**. Gap to 98% **{scorecard['gapToTarget']:.2f} pp**. The equipment-constrained ceiling is **96.00%**. Every retained assessment identifies its provenance in the ledger.

Both retained and candidate PWA builds met the input threshold in the new runs. Both retained and candidate Android Personal builds missed their input threshold in the clean-window comparison. Those findings account for the opposing score changes.

[Machine-readable scorecard](evidence/scorecard.json) / [Original rubric](../phase-10-ui-refinement/assessment-rules.md)
''')
doc('13_ARTIFACT_MANIFEST', 'Artifact manifest', f'''
Runtime source `{candidate or 'Pending verified build'}`.

{artifact_table}

The build verifier checks the exact Web, PWA and packaged native bytes, branded Android resources, APK signatures and alignment, and Commercial fair-only isolation.

[Build verification manifest](evidence/candidate/build-manifest.json) / [Personal build log](evidence/candidate/build-personal.log) / [Commercial build log](evidence/candidate/build-commercial.log)
''')
def receipt_status(*receipts):
    states = [read(EVIDENCE / 'candidate' / name, {}).get('status') for name in receipts]
    return 'FAIL' if 'FAIL' in states else 'PASS' if states and all(state == 'PASS' for state in states) else 'UNVERIFIED'


unit_result = next((row[1] for row in test_rows if row[0] == 'candidate'), 'UNVERIFIED')
gate_scope = {
    'G01': ('PASS', 'Retained source and qualification baseline'),
    'G02': (unit_result, 'Application suite with isolated setup modes'),
    'G03': (unit_result, 'Application suite with coverage enabled'),
    'G04': (manifest.get('status', 'UNVERIFIED'), 'Web, PWA and debug APK production assets'),
    'G05': (manifest.get('status', 'UNVERIFIED'), 'Frozen 500 kB build budget'),
    'G06': (receipt_status('browser-workflows/browser-workflow-report.json'), 'Historical workflows on both current Web builds'),
    'G07': (receipt_status('runtime-personal.json', 'runtime-commercial.json'), 'Service worker update and offline recovery'),
    'G08': (receipt_status('pwa-paths-personal.json', 'pwa-paths-commercial.json'), 'Installed path fixtures and application regressions'),
    'G09': ('PARTIAL', f'Current application regressions and {engine_matches} simulated matches. Full AI stress uses retained evidence'),
    'G10': ('PASS' if len(verified_upgrades) == 2 else 'UNVERIFIED', 'Native upgrade, foreground and forced-stop recovery'),
    'G11': ('PASS' if len(verified_upgrades) == 2 else 'UNVERIFIED', 'Career data preserved during the native upgrade'),
    'G12': ('FAIL', 'Retained Android frame-time failure and current frame measurements'),
    'G13': ('FAIL retained', 'The longer historical production soak still requires qualification'),
    'G14': ('BLOCKED', 'Physical handset qualification'),
    'G15': ('BLOCKED', 'Human TalkBack qualification'),
    'G16': ('BLOCKED', 'Physical audio and vibration measurement'),
    'G17': (manifest.get('status', 'UNVERIFIED'), 'Package IDs and Commercial fair-only script audit'),
    'G18': ('PARTIAL', 'Current local runtime checks and retained broader security qualification'),
    'G19': ('BLOCKED', 'Production signing'),
    'G20': (manifest.get('status', 'UNVERIFIED'), 'Exact payloads, signatures and hashes'),
    'G21': ('BLOCKED', 'Remote production release readiness')
}
release = read(Path('audit/phase-09-r/release-gate-matrix.json'))['gates']
gate_table = table(['Gate', 'Phase 10C', 'Scope'],
                   [[f"{gate['id']} {gate['title']}", *gate_scope[gate['id']]] for gate in release])
doc('14_FINAL_RELEASE_GATE_MATRIX', 'Final release gate matrix', '''
**Public production NO-GO.** The table records current candidate checks alongside retained release constraints.

''' + gate_table + '''

[Historical complete release gate matrix](../phase-10B-ui-remediation/18_FINAL_RELEASE_GATE_MATRIX.md) / [Current application results](09_FULL_APPLICATION_TEST_RESULTS.md) / [Current benchmark receipts](11_BEFORE_AFTER_BENCHMARKS.md)
''')
doc('15_PHASE_10C_FINAL_ENGINEERING_REPORT', 'Phase 10C final engineering report', f'''
**Public production NO-GO.** Phase 10C records **{overall[1]:.2f}%** passing weight and **{overall[3]:.2f}%** verification coverage. The score changed by **{overall[2]:+.2f} percentage points**. Failed weight is **{overall[4]:.2f}%**, and unverified weight is **{overall[5]:.2f}%**. The gap to the 98% target is **{scorecard['gapToTarget']:.2f} percentage points**. The equipment-constrained ceiling is 96.00%.

{score_table}

The native die now moves before the checkpoint is confirmed. Result presentation and legal moves remain guarded by the durable write. The accessible die label retains the settled face during rotation. The setup regression sweep runs all 21 configurations in separate mode-scoped tests.

{test_table}

{native_input}

The Android frame-time and longer soak gates remain open. Physical handset, speaker synchronization, vibration and TalkBack qualification still need independent evidence. The available release artifacts are local testing builds.

[Benchmarks](11_BEFORE_AFTER_BENCHMARKS.md) / [Stress and recovery](10_STRESS_AND_RECOVERY_RESULTS.md) / [Weighted scorecard](12_WEIGHTED_SCORECARD.md) / [Artifacts](13_ARTIFACT_MANIFEST.md) / [Release gates](14_FINAL_RELEASE_GATE_MATRIX.md)
''')
print(f'{overall[1]:.2f}% score, {overall[3]:.2f}% coverage, {len(metrics)} benchmark cohorts')
