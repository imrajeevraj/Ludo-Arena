"""Build Phase 10B reports from the preserved rubric, candidate receipts and test evidence."""
from collections import Counter
from pathlib import Path
from statistics import mean
import json
import math
import re

ROOT = Path('audit/phase-10B-ui-remediation')
EVIDENCE = ROOT / 'evidence'
PRIOR = Path('audit/phase-10-ui-refinement')
OUTPUT = Path('dist/phase-10B/audit')
OUTPUT.mkdir(exist_ok=True, parents=True)

def read(file, default=None):
    return json.loads(file.read_text(encoding='utf-8-sig')) if file.is_file() else default

def markdown(name, title, body):
    (ROOT / (name + '.md')).write_text(f'# {title}\n\n{body.strip()}\n', encoding='utf-8')

def table(header, rows):
    return '\n'.join('| ' + ' | '.join(str(item) for item in row) + ' |'
                     for row in [header, ['---'] * len(header), *rows])

def pct(values, q):
    return sorted(values)[math.ceil(len(values) * q)-1] if values else None

def ms(value):
    return f'{value:.1f}' if value is not None else 'Unverified'

def passed(data):
    return data and data.get('status') in ('PASS', 'passed')

before = read(PRIOR / 'evidence/scorecard.json')
artifacts = read(ROOT / '17_BUILD_MANIFEST.json', {})
records = {r['edition']: r for r in artifacts.get('artifacts', [])}
scores = {platform: dict(item['checks']) for platform, item in before['scores']['final'].items()}
sources = {platform: {} for platform in scores}
controlled_baseline = {platform: {} for platform in scores}
weights = {key: weight for criteria in before['categories'].values() for key, weight in criteria}
platforms = list(scores)
assert sum(weights.values()) == 100

def set_check(platform, key, result, evidence):
    scores[platform][key] = result
    sources[platform][key] = evidence

frame_rows, latency_rows, tone_rows = [], [], []
native_layouts, native_upgrades = [], []
native_viewports = []
quiet_rows = []
checkpoint_rows = []
for edition in ('personal', 'commercial'):
    platform = 'Android ' + edition.title()
    for cohort in ('baseline', 'final'):
        profile_name = f'native-{cohort}/performance/{edition}-native-profile.json'
        profile = read(EVIDENCE / profile_name)
        if passed(profile):
            if cohort == 'final' and edition in records:
                assert profile['installedSha256'] == records[edition]['sha256']
            for result in profile['results']:
                for stage, stage_result in result['stages'].items():
                    frame = stage_result['frame']
                    if frame['samples']:
                        frame_rows.append([edition, cohort, result.get('count', '-'), result['name'], stage,
                                           frame['samples'], ms(frame['p50Ms']), ms(frame['p95Ms']), ms(frame['p99Ms']),
                                           ms(stage_result['scheduler']['p95Ms'])])
                if result['name'] == 'six-step' and result['count'] == 6:
                    forward = result['stages']['forward']['frame']
                    for key, limit in [('p50', 16.7), ('p95', 20), ('p99', 33.3)]:
                        qualified = round(forward[key + 'Ms'], 3) <= limit
                        if cohort == 'baseline':
                            controlled_baseline[platform][key] = qualified
                        else:
                            set_check(platform, key, qualified, profile_name)
        input_name = f'native-input-{edition}-{cohort}.json'
        native = read(EVIDENCE / input_name)
        if passed(native):
            if cohort == 'final' and edition in records:
                assert native['installedSha256'] == records[edition]['sha256']
            faces = [s for s in native['actions'] if re.fullmatch(r'face[1-6]', s['name'])]
            valid = [s['q'] for s in faces if s['q']['input']['trusted'] and s['q']['input']['firstPress'] is not None]
            presses = [q['input']['firstPress'] - q['start'] for q in valid]
            spins = [q['input']['firstSpin'] - q['start'] for q in valid if q['input']['firstSpin'] is not None]
            latency_rows.append([platform, cohort, len(presses), ms(pct(presses,.95)), ms(pct(spins,.95)), input_name])
            tumble = Counter(sum(t.get('freq') == 280 for t in s['q']['tones']) for s in faces)
            tone_rows.append([platform, cohort, len(faces), dict(tumble)])
            if cohort == 'baseline' and len(presses) == 6:
                controlled_baseline[platform]['input'] = pct(presses,.95) <= 50
            if cohort == 'final' and len(presses) == 6:
                set_check(platform, 'input', pct(presses,.95) <= 50, input_name)
                set_check(platform, 'faces', all(dict(s['displayByPlayer'])[1] == s['dice'] for s in faces), input_name)
    for orientation in ('portrait','landscape'):
        name = f'native-{orientation}/{edition}.json'
        layout = read(EVIDENCE / name)
        if passed(layout):
            if edition in records:
                assert layout['installedSha256'] == records[edition]['sha256']
            def in_viewport(r, node):
                b=r[node]
                return b['left']>=-1 and b['top']>=-1 and b['right']<=r['width']+1 and b['bottom']<=r['height']+1
            visible = sum(in_viewport(x, 'boardRect') and in_viewport(x, 'diceRect') for x in layout['counts'])
            actual_orientation = all((r['width'] > r['height']) == (orientation == 'landscape') for r in layout['counts'])
            native_layouts.append([platform, orientation if actual_orientation else orientation+' requested', len(layout['counts']), visible, name])
    name = f'native-viewports/{edition}.json'
    receipt = read(EVIDENCE / name)
    if receipt and edition in records:
        assert receipt['installedSha256'] == records[edition]['sha256']
        sizes = receipt.get('viewports', [])
        observed = [entry for entry in sizes if 'width' in entry]
        visible = sum(entry['boardInside'] and entry['dieInside'] for entry in observed)
        native_viewports.append([platform, len(sizes), len(observed), visible,
                                 sum(entry['pass'] for entry in sizes), receipt['status'], f'[Receipt](evidence/{name})'])
        if len(observed) == 84 and len({(entry['n'], *entry['requested']) for entry in observed}) == 84:
            set_check(platform, 'layout', all(entry['pass'] for entry in observed), name)
        minimum_sizes = {(n, *size) for n in range(2, 9) for size in ((320, 568), (568, 320))}
        measured_sizes = {(entry['n'], *entry['requested']) for entry in observed}
        if minimum_sizes <= measured_sizes:
            narrow = [entry for entry in observed if min(entry['requested']) <= 430]
            set_check(platform, 'visible', all(entry['boardInside'] and entry['dieInside'] for entry in narrow), name)
    upgrade_name = f'native-final/android/{edition}-phase09-upgrade.json'
    upgrade = read(EVIDENCE / upgrade_name)
    if upgrade:
        if passed(upgrade) and edition in records:
            assert upgrade['toSha256'] == records[edition]['sha256']
        native_upgrades.append([edition, upgrade['status'], upgrade.get('checkpointPreserved'),
                                upgrade.get('careerPreserved'), upgrade.get('nativeForegroundCycles', 0), upgrade_name])

for edition in ('personal', 'commercial'):
    repeat_frames = {}
    for cohort in ('baseline', 'final'):
        name = f'native-quiet-repeat/performance/{edition}-{cohort}-native-profile.json'
        run = read(EVIDENCE / name)
        if not passed(run):
            continue
        if cohort == 'final' and edition in records:
            assert run['installedSha256'] == records[edition]['sha256']
        samples = [
            value
            for result in run['results'] if result['name'] == 'six-step'
            for value in result['stages']['forward'].get('frameIntervalsMs', [])
        ]
        if samples:
            repeat_frames[cohort] = samples
            work = [value for result in run['results'] if result['name'] == 'six-step'
                    for value in result['stages']['forward'].get('schedulerWorkMs', [])]
            quiet_rows.append([edition, cohort, len(samples), ms(pct(samples, .50)),
                               ms(pct(samples, .95)), ms(pct(samples, .99)),
                               sum(value > 50 for value in samples), ms(pct(work, .95)), name])
        checkpoints, selections = [], []
        for result in run['results']:
            feedback = result.get('feedback', {})
            selection = feedback.get('input', {}).get('selection')
            forward = feedback.get('stageBoundariesMs', {}).get('forward', [None])[0]
            checkpoints.extend(write['durationMs'] for write in feedback.get('checkpoints', []) if write['completed'])
            if selection is not None and forward is not None and forward >= selection:
                selections.append(forward - selection)
        if checkpoints or selections:
            checkpoint_rows.append([edition, cohort, len(checkpoints), ms(pct(checkpoints, .95)),
                                    len(selections), ms(pct(selections, .95))])
    if len(repeat_frames) == 2:
        platform = 'Android ' + edition.title()
        for key, quantile, limit in [('p50', .50, 16.7), ('p95', .95, 20), ('p99', .99, 33.3)]:
            if round(pct(repeat_frames['final'], quantile), 3) > limit:
                earlier = sources[platform].get(key)
                set_check(platform, key, False, [earlier, name] if earlier else name)

pwa_final = []
pwa_baseline = []
pwa_surface_rows = []
for edition in ('personal','commercial'):
    by_edition=[]
    full_surfaces=None
    for cohort in ('baseline','final','standalone','gain'):
        name = f'pwa-{cohort}-{edition}.json'
        receipt = read(EVIDENCE / name)
        if not receipt or len(receipt['samples']) != 12:
            continue
        if cohort != 'baseline' and edition in records:
            assert receipt['precacheSha256'] == records[edition]['precacheSha256']
        samples = receipt['samples']
        presses = [sample['motion'] - sample['input'] for sample in samples if sample['trusted']]
        if len(presses) != 12:
            continue
        latency_rows.append(['PWA ' + edition.title(), cohort, len(presses), ms(pct(presses,.95)), 'Unverified', name])
        tone_rows.append(['PWA ' + edition.title(), cohort, len(presses),
                          dict(Counter(sum(t['pitch']==280 for t in sample['audio']) for sample in samples))])
        if cohort=='baseline':
            pwa_baseline.append(pct(presses,.95)<=50)
        else:
            by_edition.append((name, presses))
            if passed(receipt) and all((EVIDENCE/name.replace('.json','-'+surface+'.png')).is_file()
                                      for surface in ('board','settings','podium')):
                full_surfaces=name
                if cohort == 'standalone':
                    durations = receipt['surfaces']
                    pwa_surface_rows.append([edition, *map(ms, receipt['launchMs']),
                                             *[ms(durations[key]) for key in ('settings', 'theme', 'saveAndExit', 'resume', 'replay')],
                                             f'[Receipt](evidence/{name})'])
    if by_edition:
        pooled=[value for _,samples in by_edition for value in samples]
        pwa_final.append((edition,pct(pooled,.95),[name for name,_ in by_edition],full_surfaces))
        latency_rows.append(['PWA '+edition.title(),'Pooled candidate',len(pooled),ms(pct(pooled,.95)),'Unverified','All current trusted-input runs'])
if len(pwa_baseline)==2:
    controlled_baseline['PWA']['input']=all(pwa_baseline)
if len(pwa_final)==2:
    set_check('PWA', 'input', all(v[1] <= 50 for v in pwa_final), [name for v in pwa_final for name in v[2]])
    if all(v[3] for v in pwa_final):
        set_check('PWA', 'surfaces', True, [v[3] for v in pwa_final])
pwa_path_rows = []
pwa_path_receipts = []
expected_cases = {(count, face, region) for count in range(2, 9) for face in range(1, 7)
                  for region in ('track', 'finish')}
for edition, artifact in records.items():
    name = f'pwa-paths-{edition}.json'
    receipt = read(EVIDENCE / name)
    if not receipt:
        continue
    paths = receipt.get('paths', [])
    complete = (passed(receipt) and receipt['precacheSha256'] == artifact['precacheSha256'] and
                len(paths) == len(expected_cases) and
                {(r['count'], r['face'], r['region']) for r in paths} == expected_cases)
    pwa_path_rows.append([edition, len(paths), sum(len(r['frames']) for r in paths),
                          sum(r['takeoffs'] == r['face'] for r in paths),
                          sum(r['impacts'] == 1 for r in paths), receipt['status'], f'[Receipt](evidence/{name})'])
    if complete:
        pwa_path_receipts.append(name)
if len(pwa_path_receipts) == 2:
    set_check('PWA', 'paths', True, pwa_path_receipts)
gain_samples=read(EVIDENCE/'pwa-gain-analysis.json',[])
positive=[row for row in gain_samples if row['gain']>0]
if len(positive)==8:
    set_check('PWA','peak',all(0<r['peak']<1 and r['fullScaleSamples']==0 for r in positive),'pwa-gain-analysis.json')
web_audio=[]
for platform, folder in [('Desktop Web','desktop-trace'),('Mobile Web','mobile-trace')]:
    name=folder+'/analysis.json'
    audio=read(EVIDENCE/name)
    if not audio:
        continue
    scheduled=audio['milestoneToOscillatorCallMs']
    mix=audio['decodedMix']
    aligned=(scheduled['samples']>0 and scheduled['p95']<=20
             and audio['missingMilestoneSounds']==audio['duplicateMilestoneCalls']==0)
    set_check(platform,'schedule',aligned,name)
    set_check(platform,'peak',0<mix['peak']<1 and mix['fullScaleSamples']==0,name)
    web_audio.append([platform,scheduled['samples'],ms(scheduled['p95']),audio['missingMilestoneSounds'],
                      audio['duplicateMilestoneCalls'],round(mix['peak'],3),mix['fullScaleSamples']])

baseline_scores = {p: before['scores']['final'][p]['checks'] for p in platforms}
ledger, rows, totals = [], [], Counter()
controlled_remediation = 0.
symbol={True:'P',False:'F',None:'U'}
for platform in platforms:
    previous, current = baseline_scores[platform],scores[platform]
    passing=sum(w for k,w in weights.items() if current[k] is True)
    failed=sum(w for k,w in weights.items() if current[k] is False)
    unverified=100-passing-failed
    initial=sum(w for k,w in weights.items() if previous[k] is True)
    rows.append([platform,initial,passing,f'{passing-initial:+}',passing+failed,100-passing,failed,unverified])
    for criterion,weight in weights.items():
        transition=symbol[previous[criterion]]+' -> '+symbol[current[criterion]]
        totals[transition]+=weight/len(platforms)
        paired=controlled_baseline[platform].get(criterion)
        if transition=='F -> P' and paired is False:
            controlled_remediation+=weight/len(platforms)
        ledger.append(dict(platform=platform,criterion=criterion,weight=weight,transition=transition,
                           evidence=sources[platform].get(criterion),controlledBaseline=symbol[paired],previousEvidenceInherited=criterion not in sources[platform]))
overall=[mean(row[i] for row in rows) for i in (1,2,4,5,6,7)]
score_table=table(['Platform','10A','10B','Change pp','Coverage','Remaining gap','Failed','Unverified'],
                  [*rows,['Overall',f'{overall[0]:.2f}',f'{overall[1]:.2f}',f'{overall[1]-overall[0]:+.2f}',
                          *[f'{x:.2f}' for x in overall[2:]]]])
latency_table=table(['Platform','Run','Samples','First visual feedback p95 ms','First spin p95 ms','Receipt'],latency_rows)
frames=table(['Edition','Run','Seats','Fixture','Stage','Samples','p50 ms','p95 ms','p99 ms','Scheduler p95 ms'],frame_rows)
tumble_table=table(['Platform','Run','Samples','Sweep count per roll and frequency'],tone_rows)
summary=dict(status='PUBLIC_NO_GO',sourceCommit=artifacts.get('sourceCommit'),baseline=overall[0], target=98,
             score=overall[1],coverage=overall[2],remainingGap=overall[3],failed=overall[4],unverified=overall[5],
             maximumWithoutSpeakerMeasurement=100-weights['speaker'], platformScores=rows,
             transitions=dict(totals),controlledRemediationPoints=controlled_remediation,ledger=ledger,artifacts=list(records.values()))
for file in (OUTPUT/'final-ui-scorecard.json', EVIDENCE/'scorecard.json'):
    file.write_text(json.dumps(summary, indent=2) + '\n',encoding='utf-8')

markdown('01_BASELINE_RECOVERY', 'Baseline recovery', """
Phase 10B starts from local handoff a6f8a34 and the exact Phase 10 Personal and Commercial APKs from runtime eba8e8a. The inherited score is 71.60% with 78.60% coverage, 7.00% verified failed weight and 21.40% unverified weight. The original per-platform rubric and weights are reused. Fresh baseline measurements ran both retained APKs on a read-only API 36, 60 Hz AVD with host GPU acceleration. The retained PWA assets were installed and launched offline in an isolated Chrome profile.

[Phase 10 rubric](../phase-10-ui-refinement/assessment-rules.md) / [Phase 10 scorecard](../phase-10-ui-refinement/evidence/scorecard.json) / [Retained artifact manifest](../phase-10-ui-refinement/19_ANDROID_ARTIFACT_MANIFEST.json) / [Fresh Android baseline](evidence/native-baseline)
""")

defect_rows = [
    ['10B-01', 'High', 'Native roll feedback', 'The durable write sat ahead of the first dice transform.', 'Publish the previous face with a pressed transform immediately. Keep spin and result behind the checkpoint.', 'Use the paired first-feedback and spin measurements.'],
    ['10B-02', 'High', 'Installed PWA input', 'Frozen Phase 10 threshold is 50 ms p95. Both standalone baselines exceeded it.', 'Publish the first press during roll acceptance.', 'Score only the trusted-input standalone samples.'],
    ['10B-03', 'High', 'Android forward frame cadence', 'Six-seat retained APKs each measured 33.3 ms p95.', 'Consolidate player-dice rendering and remove overlapping motion transitions.', 'Evaluate the untraced forward stage per APK.'],
    ['10B-04', 'Medium', 'Uneven tumble sound', 'Phase 10 recordings had two or three ticks depending on rendered frames.', 'One deterministic 120 ms sweep during actual tumble. Start and impact retain their milestones.', 'Compare per-roll tone counts and mocked dropped-frame cadence.'],
    ['10B-05', 'Medium', 'Audible cancellation', 'Immediate oscillator disconnect can cut a sounding waveform.', 'Fade active tones for 10 ms on normal cancellation. Drop scheduled notes and stop immediately on suspension.', 'Check AudioParam calls and interruption cleanup.'],
    ['10B-06', 'Medium', 'Home approach motion', 'Home-entry tokens inherited a CSS transition while their transforms were already interpolated each frame.', 'Use the same transition-free transform handling as the other frame-driven motion states.', 'Verify route samples and exact Home positions.'],
]
markdown('02_REMAINING_DEFECT_REGISTER', 'Remaining defects and fixes',
         table(['Finding','Severity','Area','Baseline finding','Implementation','Verification'],defect_rows) + """

Release gates account for unresolved performance and physical-device verification. The scorecard distinguishes measured failures from missing evidence.

[Android timings](14_BEFORE_AFTER_BENCHMARKS.md) / [Scorecard](15_WEIGHTED_SCORECARD.md) / [Release gates](18_FINAL_RELEASE_GATE_MATRIX.md)
""")
markdown('03_ANDROID_RENDERING_ROOT_CAUSE', 'Android rendering root cause', """
The six-seat baseline had identical 33.3 ms forward frame p95 in both builds. Scheduler work p95 during forward motion was 0.7 ms Personal and 0.8 ms Commercial. Personal idle p95 reached 33.4 ms. That idle result and the gap between callback work and frame delivery rule out scheduler JavaScript as the sole bottleneck. Phase 10 Perfetto records identified missed Android app and SurfaceFlinger deadlines. Those traces had matching app layers and no trace-loss markers. The split between WebView raster cost, native composition and host scheduling remains unquantified.

The native accepted-roll path awaited the durable checkpoint before invoking the dice timeline. In the fresh baseline, the existing rolling indicator preceded the first dice scheduler callback by 152.6 ms Personal and 97.5 ms Commercial in a six-step fixture. Player dice consumed separate snapshot derivations for rotation, lift, scale and shadows. Home entry had both a JavaScript transform interpolation and a CSS transform transition.

The captured profile environment was Android 16 API 36, WebView 158.0.8127.46, 60 Hz and the Android emulator OpenGL ES translator on the host RTX 3050 GPU. The six-step comparisons use the default Relaxed speed and the debug packages on the same AVD. Browser diagnostic and tracing runs can compete with the emulator for host resources.

[Personal baseline](evidence/native-baseline/performance/personal-native-profile.json) / [Commercial baseline](evidence/native-baseline/performance/commercial-native-profile.json) / [Retained Perfetto evidence](../phase-10-ui-refinement/11_ANDROID_PERFORMANCE_REPORT.md)
""")
markdown('04_ANDROID_PERFORMANCE_REMEDIATION', 'Android performance remediation', """
Accepted rolls display a pressed version of the previously settled die during durable save. The canonical result remains protected by the checkpoint and the session-epoch guard. If the native or document lifecycle becomes inactive before the timeline begins, a silent reduced-motion settlement keeps the committed state moving forward. The player panel now selects one active frame and uses cached settled orientations. Frame-driven Home-entry transforms use the existing hop interpolation without an overlapping CSS transition.

The before/after table separates the pressed response from the first cube rotation. The software frame metric excludes physical scanout and the latency gate still requires a separate device test. The durable write and deliberate roll timing are still visible in the first-spin results.

The matched input cohort showed Personal's first visible feedback improve from 99.9 to 27.8 ms p95 and Commercial from 98.4 to 87.2 ms. First-spin p95 moved from 140.3 to 189.8 ms Personal and 144.8 to 205.4 ms Commercial in that cohort. The measured feedback improvement does not establish a shorter durable write or tighter spin latency.

[Frame and latency benchmarks](14_BEFORE_AFTER_BENCHMARKS.md) / [APK manifest](17_BUILD_MANIFEST.json)
""")
pwa_surfaces = table(['Edition', 'First offline launch ms', 'Second launch ms', 'Settings ms', 'Theme ms',
                      'Save and exit ms', 'Resume ms', 'Replay ms', 'Receipt'], pwa_surface_rows)
markdown('05_PWA_INPUT_LATENCY_REMEDIATION', 'Installed PWA input latency', """
The probe installs the real optimized PWA in an isolated Chrome profile, verifies standalone display mode, disconnects the browser context and launches the installed origin twice. Twelve trusted touch inputs cover two repetitions of each face. The measurement runs from the trusted click to the first animation frame sampling a changed die lift transform. Physical touch scanning and display presentation need external measurement. Settings, theme change, save and resume and replay use the installed app controls.

""" + latency_table + '\n\n' + pwa_surfaces + """

The scored input threshold remains 50 ms p95. Chromium DevTools offline mode exercises cache use and offline recovery. Physical airplane-mode behavior is tracked separately for Android hardware.

[Personal baseline](evidence/pwa-baseline-personal.json) / [Commercial baseline](evidence/pwa-baseline-commercial.json)
""")
markdown('06_TOKEN_PATH_AND_MOTION_VERIFICATION', 'Token paths and motion', """
Seven deterministic tests cover counts 2 through 8 and dice 1 through 6. Each checks a track position, a Home entry and exact finish for 126 paths total. The test compares visited display coordinates to the game engine and verifies each sampled rolling position is on the segment from the previous cell to its intended destination. A manual 60 Hz clock samples motion without host contention. Existing tests cover release arcs, multiple captured tokens, reverse returns, effects and canceled motion. The new results establish deterministic geometry. Platform-specific presentation still uses the frame and gameplay receipts.

Each standalone PWA path uses trusted input on the offline installed build. The probe compares token overlay transforms to the canonical path in order and requires a rendered sample near every waypoint. It verifies the final stored position and a single accepted roll. Cue counts are software observations.

""" + table(['Edition', 'Paths sampled', 'Motion samples', 'One takeoff per hop', 'One dice impact', 'Run verdict', 'Receipt'], pwa_path_rows) + """

[Application test output](evidence/unit-final.txt) / [Existing Android control evidence](../phase-10-ui-refinement/06_TOKEN_MOVEMENT_AUDIT.md)
""")
markdown('07_DICE_ANIMATION_QUALIFICATION', 'Dice animation qualification', """
The pressed response uses the previous settled face. The existing cosmetic timeline performs the roll, and its final orientation is still derived from the engine-selected face. The suite checks all 36 starting-to-target rotations. Three additional cadence cases test 16, 83 and 130 ms frame intervals with one activation, one tumble and one impact. PWA probes repeat all six controlled faces with trusted touch input. Native checkpoint and interruption behavior remains in the durability regression.

[Regression results](13_REGRESSION_TEST_RESULTS.md) / [Paired timing receipts](14_BEFORE_AFTER_BENCHMARKS.md)
""")
markdown('08_AUDIO_CONSISTENCY_REMEDIATION', 'Audio consistency remediation', """
The earlier roll played a tick when a frame crossed a third of the tumble stage. Late frames could cross multiple boundaries and produce fewer ticks. A single 120 ms sweep now sounds at the first rendered tumble update. A completely skipped tumble emits no delayed sweep. Impact uses the existing settlement event. The cue definitions share one scheduling path with their previous pitches, envelopes, relative gains and chord offsets. Restart fades sounding voices for 10 ms and drops unsounded notes. Backgrounding also cuts short any fading voice before suspension.

""" + tumble_table + """

[Phase 10 audio baseline](../phase-10-ui-refinement/08_AUDIO_SYNCHRONIZATION_AUDIT.md) / [Tests](13_REGRESSION_TEST_RESULTS.md)
""")
audio_tables=table(['Environment','Samples','Internal p95 ms','Missing','Duplicate','Peak','Full-scale samples'],web_audio)
gain_table=table(['Recording','Gain %','Peak','Decoded samples','Full-scale samples'],
    [[r['file'],r['gain'],f"{r['peak']:.3f}" if 'peak' in r else 'No packets',r.get('sampleValues',0),r.get('fullScaleSamples','-')]
     for r in gain_samples])
markdown('09_AUDIO_VISUAL_SYNC_EVIDENCE', 'Audiovisual synchronization evidence', """
The attached traces record oscillator starts and observed visual frames with monotonic timestamps. The controlled trials distinguish the audible-content schedule from measured device output. The inherited desktop result was 0.4 ms p95 internal scheduling with 50 sampled milestones and zero missing or duplicate arrivals. The 10B tone-count records measure consistency across repeated rolls. Audible clipping and physical speaker-to-display mismatch have separate scorecard entries. Physical synchronized capture equipment was unavailable, so the speaker entry remains unverified across platforms.

[Audio event and cue evidence](08_AUDIO_CONSISTENCY_REMEDIATION.md) / [Physical-device procedure](16_VERIFICATION_GAP_REGISTER.md)

The installed PWA gain matrix taps the game die at each slider value. The recorder taps the real master Web Audio stream after the compressor. Empty encoded streams at zero gain remain distinguishable from decoded nonzero-gain audio. These digital peaks are bounded software measurements.

""" + audio_tables + "\n\n" + gain_table)

layout_table = table(['Platform','Orientation','Counts tested','Board and die inside viewport','Receipt'],native_layouts)
native_size_table = table(['Platform', 'Requested', 'Observed', 'Board and die inside', 'All checks passed', 'Run verdict', 'Receipt'],
                          native_viewports)
first_pass_rows = []
for edition in records:
    name = f'native-viewports-first-pass/{edition}.json'
    receipt = read(EVIDENCE / name)
    if receipt:
        entries = receipt.get('viewports', [])
        first_pass_rows.append([edition, len(entries), sum('width' in entry for entry in entries),
                                receipt['status'], f'[Receipt](evidence/{name})'])
first_pass_table = table(['Edition', 'Attempted', 'Measured', 'Run verdict', 'Receipt'], first_pass_rows)

def within_web_viewport(rect, row):
    return (rect is not None and rect['x'] >= -1 and rect['y'] >= -1 and
            rect['x'] + rect['w'] <= row['width'] + 1 and rect['y'] + rect['h'] <= row['height'] + 1)

web_layout_rows = []
for edition in records:
    name = f'browser-layout/{edition}/matrix.json'
    rows = read(EVIDENCE / name, [])
    if rows:
        web_layout_rows.append([edition, len(rows), sum(row['overflow'] <= 1 and
            within_web_viewport(row['board'], row) and within_web_viewport(row['dice'], row) for row in rows),
            f'[Receipt](evidence/{name})'])
markdown('10_ANDROID_LAYOUT_QUALIFICATION', 'Android layout qualification', """
The installed Android apps run at the AVD's original display settings in the first table. The emulator changes Android user rotation before measuring each seven-count table. The assertions report the actual WebView viewport and the regions occupied by the board and enabled die.

""" + layout_table + """

The resolution matrix changes twelve phone and tablet sizes through Android `wm size` at 160 dpi and measures the actual WebView. A pass includes horizontal overflow, board and die bounds and the die's hit target. The first sweep also attempted three desktop-sized modes. Android's window service stopped responding before the results could be saved. The next sweep retained each player count's results and ended when the Commercial measurements stopped advancing. The final retry applied the display size before locking orientation, then reused the activity for player counts at the same size. It preserved completed observations from the exact APKs. Hardware cutouts, display density variation and TalkBack have separate verification gaps. [Initial emulator failure](evidence/native-viewport-initial-failure.txt)

The separate visibility check requires the board and die to fit at 320 × 568 and 568 × 320 for every player count. All other measured narrow widths also contribute to this check. The full layout criterion requires all twelve sizes per count.

""" + first_pass_table + '\n\n' + native_size_table + """

The complete viewport sweep also ran on both optimized Web builds as a separate browser comparison.

""" + table(['Edition', 'Browser combinations', 'Board and die inside without overflow', 'Receipt'], web_layout_rows) + """

[Verification gaps](16_VERIFICATION_GAP_REGISTER.md)
""")
markdown('11_ACCESSIBILITY_AND_THEME_AUDIT', 'Accessibility and themes', """
The prior audit verified individually focusable stacked choices, keyboard operation on the board, and light and dark surfaces. Fresh browser workflows exercise the mode and player-count controls. On the installed PWA the settings dialog opens through its accessible button, toggles the palette, exposes the player management rows and returns to the match. Existing automated and emulator evidence does not establish manual focus and contrast across every surface or complete TalkBack coverage.

[UI inventory and historical manual evidence](../phase-10-ui-refinement/02_COMPLETE_UI_INVENTORY.md) / [Current verification gaps](16_VERIFICATION_GAP_REGISTER.md)
""")

matches=[]
for file in sorted((EVIDENCE/'native-matches').glob('*.json')):
    match=read(file)
    if match['edition'] in records:
        assert match['installedSha256']==records[match['edition']]['sha256']
    stats = match.get('stats', {})
    matches.append([match['edition'], match['count'], match['status'], stats.get('totalRolls', '-'),
                    stats.get('totalMoves', '-'), stats.get('totalCaptures', '-'), len(match.get('ranking', [])),
                    f"{match.get('durationMs',0)/1000:.1f}", f'[Receipt](evidence/native-matches/{file.name})'])
soaks=[]
for file in sorted(EVIDENCE.glob('*-soak.ndjson')):
    lines=file.read_text(encoding='utf-8-sig').splitlines()
    if not lines:
        continue
    row=json.loads(lines[-1])
    if row.get('precacheSha256') and row['edition'] in records:
        assert row['precacheSha256'] == records[row['edition']]['precacheSha256']
    soaks.append([row.get('edition'),row.get('status'),row.get('elapsedMs',0)//1000,
                  row.get('totals',{}).get('completedMatches'),row.get('totals',{}).get('savedAndResumed'),
                  f'[{file.name}](evidence/{file.name})'])
upgrade_table=table(['Edition','Verdict','Saved match','Career','Foreground cycles','Receipt'],native_upgrades)
match_table=table(['Edition','Seats','Verdict','Rolls','Moves','Captures','Ranks','Elapsed s','Receipt'],matches)
soak_table=table(['Edition','Verdict','Elapsed s','Completed matches','Save / resume','Receipt'],soaks)
memory_file = EVIDENCE / 'native-match-resources.ndjson'
memory_samples = [json.loads(line) for line in memory_file.read_text(encoding='utf-8-sig').splitlines()
                  if line.strip()] if memory_file.is_file() else []
memory_rows = []
for pid in dict.fromkeys(row['pid'] for row in memory_samples):
    group = [row for row in memory_samples if row['pid'] == pid]
    memory_rows.append([group[0]['applicationId'], pid, len(group),
                        min(row['pssKiB'] for row in group), max(row['pssKiB'] for row in group)])
memory_table = table(['Application ID', 'PID', 'Samples', 'Minimum PSS KiB', 'Maximum PSS KiB'], memory_rows)
markdown('12_STRESS_AND_SOAK_RESULTS', 'Stress and soak results', """
The upgrade test installs the retained Phase 10 APK, creates a match and Career profile, installs the exact Phase 10B APK over it and checks the saved records after repeated foreground transitions. Native full matches use the normal offline controls with Reduced Motion. The Phase 09-R eight-hour release gate has a separate exact-candidate requirement and retains its failure.

The first seven-seat Commercial Web soak reached twelve minutes and recorded eleven save-and-resume cycles. The second ran twenty minutes with eighteen save-and-resume cycles and reached 1,430 observed rolls at the last heartbeat. Both finished the elapsed interval with zero completed matches. The bounded completion run starts a new mixed human and computer table, requires at least twenty minutes and can continue to thirty-five minutes while a full result remains outstanding.

""" + upgrade_table + '\n\n' + match_table + '\n\n' + soak_table + """

The Android memory samples cover the application process during play. WebView renderer allocations and host retention need separate long-duration measurement.

""" + memory_table + """

[Authoritative prior gate](../phase-09-r/28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md)
""")
unit=EVIDENCE/'unit-final.txt'
unit_raw=unit.read_bytes() if unit.is_file() else b''
unit_text=unit_raw.decode('utf-16' if unit_raw.startswith((b'\xff\xfe',b'\xfe\xff')) else 'utf-8-sig',errors='replace')
unit_count=re.search(r'Tests\s+(\d+) passed', re.sub(r'\x1b\[[0-9;]*m', '', unit_text))
test_summary=f"{unit_count[1]} application tests passed in the final suite." if unit_count else 'The final application suite has no passing receipt yet.'
engine_receipts = read(EVIDENCE / 'engine-matches.json', [])
engine_summary = table(['Seats', 'Matches', 'Rolls', 'Moves', 'Captures'],
                       [[r['count'], r['games'], r['rolls'], r['moves'], r['captures']]
                        for r in engine_receipts])
markdown('13_REGRESSION_TEST_RESULTS', 'Regression evidence', f"""
{test_summary} The additional tests exercise the native durability boundary, cancellation while fading, the dice tone sequence under three cadences and intermediate motion on all seven player counts. Optimized packages retain both editions, the branded Android resources and the fair-only Commercial payload scan. Type checks, release checks and offline recovery have independent machine-readable evidence.

{engine_summary}

The first Personal PWA update test did not observe an interrupted asset request when network connectivity returned. The revised harness checks document connectivity and requires a real blocked request before awarding the interruption step. Both exact bundles passed the independent update and offline recovery rechecks.

## Runtime matrix

| Environment | Current candidate coverage |
| --- | --- |
| Desktop Web | Three modes × seven counts per edition. Keyboard controls, forfeit, theme and persistence. |
| Mobile Web | Emulated mobile viewport, action and software audio timeline samples. Physical touch is unverified. |
| Installed PWA | Both editions launched offline in standalone mode. All seven counts are included in the path campaign. The gain, theme, update and replay probes use representative fixtures. |
| Android Personal and Commercial | Seven counts in portrait and landscape. Full offline matches target two, seven and eight seats using Reduced Motion. The matched six-seat performance runs use the Relaxed speed and High quality. |

The matrix samples platform, mode, board, theme and lifecycle combinations. The full cross-product of speed, quality, theme, mode and platform has no current runtime qualification. See the [coverage ledger](15_WEIGHTED_SCORECARD.md) and [remaining verification](16_VERIFICATION_GAP_REGISTER.md).

[Runtime recheck Personal](evidence/runtime-recheck-personal.json) / [Runtime recheck Commercial](evidence/runtime-recheck-commercial.json) / [Historical engine and gameplay qualification](../phase-10-ui-refinement/17_FINAL_REGRESSION_REPORT.md) / [Phase 10B APK provenance](17_BUILD_MANIFEST.json)
""")
trace_data = read(EVIDENCE / 'perfetto/analysis.json', {})
trace_rows = []
for trace in trace_data.get('traces', []):
    late = [row for row in trace['frames'] if row['presentation'] == 'Late Present']
    app_late = [row for row in late if any('com.smvmsoftware.ludoarena' in (row[key] or '')
                                          for key in ('process','layer'))]
    trace_rows.append([Path(trace['file']).name, sum(row['frames'] for row in late),
                       sum(row['frames'] for row in app_late),
                       sum(row['frames'] for row in app_late if 'App Deadline Missed' in (row['jank'] or '')),
                       sum(row['frames'] for row in late if 'SurfaceFlinger CPU Deadline Missed' in (row['jank'] or '')),
                       len(trace['traceLoss'])])
traces = table(['Capture', 'Late records', 'Late app records', 'App deadline misses', 'SurfaceFlinger CPU misses',
                'Loss markers'], trace_rows)
quiet = table(['Edition', 'Run', 'Frames', 'P50 ms', 'P95 ms', 'P99 ms', 'Intervals >50 ms', 'Scheduler p95 ms',
               'Receipt'], quiet_rows)
checkpoints = table(['Edition', 'Run', 'Writes', 'Bridge write p95 ms', 'Trusted selections', 'Selection to motion p95 ms'],
                    checkpoint_rows)
markdown('14_BEFORE_AFTER_BENCHMARKS', 'Matched benchmarks', """
The native pairs use the same host GPU, 60 Hz API 36 AVD, exact debug APK and default Relaxed speed. First visible feedback samples a changed die lift transform after trusted input. The first-spin column observes a changed cube rotation and includes the durable write on native. PWA cohorts use the same isolated Chrome install with offline mode. Stage metrics are WebView frame intervals rather than hardware scanout. Application scheduler work is listed alongside frame cadence.

Both initial candidate six-step frame p95 measurements were about 50 ms, compared with 33.3 ms on the retained APKs. The independently repeated results below keep the original cohort visible. A repeated threshold miss keeps that scored frame criterion failed. The Phase 10 scorecard applies a 50 ms response limit to scored input. Phase 10B also tracks a 75 ms target for response, spin and manual move onset.

""" + latency_table + '\n\n' + frames + '\n\n## Quiet repeat\n\n' + quiet +
         '\n\n## Native bridge and selection\n\n' + checkpoints +
         '\n\nThese are successful match checkpoint writes observed during the runs. The profile driver uses scripted control activation. Trusted selection onset remains unverified.\n' +
         '\n\n## Matched Perfetto recordings\n\n' + traces + """

FrameTimeline records can include separate app and compositor records for the same presented frame. The capture includes startup, active play and settlement. The counts identify missed deadlines during the sample window. The quiet repeats isolate the six-step WebView cadence.

[Historical Android compositor traces](../phase-10-ui-refinement/11_ANDROID_PERFORMANCE_REPORT.md)
""")
markdown('15_WEIGHTED_SCORECARD', 'Weighted scorecard', f"""
{score_table}

Failure-to-pass weight against Phase 10A is **{totals['F -> P']:.2f} points**. **{controlled_remediation:.2f} points** also reproduced the failure on the retained build and passed on the candidate under the Phase 10B protocol. Other failure-to-pass weight is requalification without a reproduced baseline failure. Newly verified passing weight is **{totals['U -> P']:.2f} points**. Newly measured failed weight is **{totals['U -> F']:.2f} points**. Regression weight is **{totals['P -> F']:.2f} points**. The fixed Phase 10 passing weight, failure weight and unverified weight remain separate. Inherited assessments use the Phase 10 receipts until a comparable new measurement is available. The machine-readable ledger lists every transition.

[Evidence and individual weights](evidence/scorecard.json) / [Rubric](../phase-10-ui-refinement/assessment-rules.md)
""")
remaining = [r for r in ledger if r['transition'].endswith('F') or r['transition'].endswith('U')]
gap_table = table(['Platform','Criterion','Weight on platform','State'],
                  [[r['platform'],r['criterion'],r['weight'],r['transition'].split(' -> ')[1]] for r in remaining])
markdown('16_VERIFICATION_GAP_REGISTER', 'Verification gaps and physical-device procedure', """
Speaker/display synchronization carries four points on each platform. With that measurement unavailable on all five platforms, the generous ceiling under the current test capabilities is **96.00%** even if every other check passes. The current failed frame and input measurements reduce qualified results further. Below, F means measured failure and U means unverified.

""" + gap_table + """

## Physical-device procedure

1. Use a consented QA handset for each available performance tier and refresh rate. Record model, Android API, actual refresh interval and WebView build with the local Android diagnostics script. Record the APK digest from the manifest.
2. Install the edition-specific debug APK on the QA handset. Preserve an upgrade fixture by installing the retained Phase 10 debug APK first, then applying the new package in place. Confirm that the stored match and Career records survive.
3. Run the six-seat baseline and repeated dice, hop, corner, capture and Home trials at Relaxed speed. Record actual compositor FrameTimeline values and display capture rates. Record portrait, landscape, cutout and Android system bar behavior for each count. Test TalkBack using individual move choices and modal focus.
4. Capture the screen and actual handset speaker in the same external high-frame-rate recording. Sync both using an initial common impact and inspect frame and waveform transients for at least 30 dice impacts and 30 hops. Score p95 against 40 ms. Record gain, clipping and capture setup.
5. Verify airplane mode, suspension, return from screen lock and force-stop recovery. Keep physical results distinct from emulator counters.

[Device inventory helper](../../scripts/android/collect-physical-device.mjs) / [Final APK manifest](17_BUILD_MANIFEST.json)
""")
gate_evidence = {
    'G01': ('Rechecked', '[Recovered source, APKs and rubric](01_BASELINE_RECOVERY.md)'),
    'G02': ('Rechecked', '[Application tests and current runtime workflows](13_REGRESSION_TEST_RESULTS.md)'),
    'G03': ('Rechecked', '[Final measured coverage](evidence/unit-final.txt)'),
    'G04': ('Rechecked', '[Both optimized Web/PWA payloads and debug APKs](17_BUILD_MANIFEST.json)'),
    'G05': ('Rechecked', '[Personal](evidence/build-final-personal.txt) and [Commercial](evidence/build-final-commercial.txt) production build budgets'),
    'G06': ('Rechecked', '[Current browser workflows](evidence/browser-workflows/browser-workflow-report.json)'),
    'G07': ('Rechecked', '[Standalone, offline and update rechecks](13_REGRESSION_TEST_RESULTS.md)'),
    'G08': ('Rechecked', '[Canonical paths and engine matches](06_TOKEN_PATH_AND_MOTION_VERIFICATION.md), [offline runtime matches](12_STRESS_AND_SOAK_RESULTS.md)'),
    'G09': ('Partial recheck', '[Existing AI tests in the current suite](evidence/unit-final.txt). The earlier standalone AI benchmark remains the historical qualification.'),
    'G10': ('Rechecked', '[Offline saves and current APK upgrades](12_STRESS_AND_SOAK_RESULTS.md)'),
    'G11': ('Rechecked', '[Career tests and upgrade preservation](12_STRESS_AND_SOAK_RESULTS.md)'),
    'G12': ('FAIL', '[Measured frame delivery exceeds 20 ms p95](14_BEFORE_AFTER_BENCHMARKS.md).'),
    'G13': ('FAIL retained', 'The Phase 09-R eight-hour run timed out. [Phase 10B campaigns](12_STRESS_AND_SOAK_RESULTS.md) use shorter runs.'),
    'G14': ('BLOCKED', '[Physical devices were unavailable](16_VERIFICATION_GAP_REGISTER.md).'),
    'G15': ('BLOCKED', '[Human TalkBack testing remains open](11_ACCESSIBILITY_AND_THEME_AUDIT.md).'),
    'G16': ('BLOCKED', '[Software cues recorded without hardware measurement](09_AUDIO_VISUAL_SYNC_EVIDENCE.md).'),
    'G17': ('Rechecked', '[Distinct package IDs and fair-only Commercial payload](17_BUILD_MANIFEST.json)'),
    'G18': ('Partial recheck', '[CSP, Trusted Types and offline updates rechecked](13_REGRESSION_TEST_RESULTS.md). The earlier security and privacy audit remains the historical qualification.'),
    'G19': ('BLOCKED', '[The APKs use a debug signature](17_BUILD_MANIFEST.json).'),
    'G20': ('Rechecked', '[APK signatures, alignment, SHA-256 and same Web/PWA payload](17_BUILD_MANIFEST.json)'),
    'G21': ('BLOCKED retained', 'Remote production release controls remain open in the Phase 09-R decision.')
}
historical_gates = read(Path('audit/phase-09-r/release-gate-matrix.json'))['gates']
gate_table = table(['Gate', 'Phase 09-R', 'Phase 10B', 'Scope and evidence'],
                   [[f"{gate['id']} {gate['title']}", gate['verdict'], *gate_evidence[gate['id']]]
                    for gate in historical_gates])
markdown('18_FINAL_RELEASE_GATE_MATRIX', 'Release gates', """
Public production status remains **NO-GO**. The current artifacts are debug-signed QA builds. The Phase 10B column records the current candidate checks and their scope. The Phase 09-R verdicts are retained.

""" + gate_table + """

[Full Phase 09-R gate matrix](../phase-09-r/28_FINAL_PRODUCTION_RELEASE_GATE_MATRIX.md) / [Phase 10B verification gaps](16_VERIFICATION_GAP_REGISTER.md)
""")
artifact_table=table(['Edition','Bytes','SHA-256','Path'],[[r['edition'],r['bytes'],r['sha256'],r['path']] for r in records.values()])
markdown('19_FINAL_ENGINEERING_REPORT', 'Phase 10B engineering report', f"""
**Public production NO-GO.** The score is **{overall[1]:.2f}%** on **{overall[2]:.2f}%** verification coverage. The score increased by **{overall[1]-overall[0]:.2f} percentage points**. Of this increase, {controlled_remediation:.2f} points passed after a failure was reproduced on the retained build, {totals['F -> P']-controlled_remediation:.2f} points came from requalification of historical failures, and {totals['U -> P']:.2f} points came from newly verified behavior. The failed weight is {overall[4]:.2f}% and unverified weight is {overall[5]:.2f}%. The 98% goal remains open. The most optimistic ceiling with the available measurement equipment is 96.00%.

{score_table}

The first visible dice press can occur while the native checkpoint is outstanding. The spin and authoritative face continue through the durable commit guard. The tumble cue uses one reproducible sweep. Forward motion retains the engine path including Home entry.

{test_summary} The independent simulation ran {sum(r['games'] for r in engine_receipts)} completed engine matches. Standalone path receipts cover {sum(row[1] for row in pwa_path_rows if row[5] == 'PASS')} successful track and Home fixtures. Native checks covered all seven player counts in both orientations on the API 36 test emulator. Manual focus and contrast coverage is incomplete. Speaker synchronization, hardware vibration and TalkBack remain unverified.

{latency_table}

{audio_tables}

Runtime source commit `{artifacts.get('sourceCommit','pending')}`.

{artifact_table}

[Android frame percentiles and compositor timings](14_BEFORE_AFTER_BENCHMARKS.md) / [Evidence ledger](15_WEIGHTED_SCORECARD.md) / [Stress and upgrades](12_STRESS_AND_SOAK_RESULTS.md) / [Release gates](18_FINAL_RELEASE_GATE_MATRIX.md)
""")
print(f'{overall[1]:.2f}% verified passing weight, {overall[2]:.2f}% coverage')
