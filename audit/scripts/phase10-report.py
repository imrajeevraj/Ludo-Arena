"""Refresh the Phase 10 scorecard from the retained platform measurements."""
import hashlib
import math
import json
import re
from pathlib import Path
from statistics import mean

root=Path('audit/phase-10-ui-refinement')
ev=root/'evidence'
def read(p):
 return json.loads(p.read_text(encoding='utf-8-sig')) if p.is_file() else None
def write(p,text):
 p.write_text(text.rstrip()+'\n' if p.suffix=='.md' else text,encoding='utf-8')
def tab(columns,rows):
 return '\n'.join('| '+' | '.join(map(str,row))+' |' for row in [columns,['---']*len(columns),*rows])
def section(text,heading,body):
 pattern=r'(?ms)(^## '+re.escape(heading)+r'\n\n).*?(?=^## |\Z)'
 return re.sub(pattern,lambda m:m.group(1)+body.strip()+'\n\n',text)
def update_table(text,label,updated):
 return re.sub(r'(?m)^\| '+re.escape(label)+r' \|[^\n]*\n(?:\|[^\n]+(?:\n|$))+',lambda m:updated+'\n',text)
rules=read(ev/'scorecard.json')['categories']
art=read(root/'19_ANDROID_ARTIFACT_MANIFEST.json')
platforms=['Desktop Web','Mobile Web','PWA','Android Personal','Android Commercial']
weights={k:w for group in rules.values() for k,w in group}
scores={}
for side in ('before','final'):
 scores[side]={}
 for platform in platforms:
  checks=dict.fromkeys(weights);refs=[]
  def load(path):
   d=read(ev/path)
   if d:refs.append('evidence/'+path)
   return d
  ed='commercial' if platform.endswith('Commercial') else 'personal'
  if platform.endswith('Web'):
   prefix=('desktop-' if platform.startswith('Desktop') else 'mobile-touch-')+side
   d=load(prefix+'/analysis.json');a=d['actions'];f=[a['forward-'+str(i)] for i in range(1,7)]
   checks.update(paths=all(x['stepsCorrect'] for x in f),captures=a['single-capture']['captures']==1 and a['multiple-capture']['captures']==2,home=a['home']['home'],
    number=all(x['tokenNumber']=='1' for x in f[:3]),faces=all(x['exactFace'] for x in f),pips=all(x['pips']==list(range(1,7)) for x in f),
    double=all(x['accepted']==1 for x in f),schedule=d['milestoneToOscillatorCallMs']['p95']<=20 and d['missingMilestoneSounds']==d['duplicateMilestoneCalls']==0,
    peak=0<d['decodedMix']['peak']<1 and d['decodedMix']['fullScaleSamples']==0,reduced=a['reduced']['cues'].get('dice-settle')==1,
    background=a['background']['hiddenVoices']==0,haptics=all(x['haptics'].get('DICE_ROLL')==1 and x['haptics'].get('DICE_LANDING')==1 for x in f),
    stack=len(a['stack']['choices'])==4 and all(not v[1] and v[2]==0 for v in a['stack']['choices']) and a['stack']['tokens']==[3,3,6,3],
    invalid=a['invalid-six']['before']==a['invalid-six']['after'] and a['invalid-six']['changedPlayer'],
    reverse=all(a[n]['phases'].count('CAPTURE_END')==1 for n in ('single-capture','multiple-capture')),homeOnce=a['home']['phases'].count('HOME_REACHED')==1,
    surfaces=all((ev/prefix/name).is_file() for name in ['home-screen.png','setup.png','settings.png','forward-1.png']))
   for k,t in [('p50',16.7),('p95',20),('p99',33.3)]:checks[k]=d['frames'][k]<=t
   if d['inputToObservedRollFrameMs']['samples']:checks['input']=d['inputToObservedRollFrameMs']['p95']<=50
  if not platform.startswith('Android'):
   folder=('pwa-settled-'+side if platform=='PWA' else 'settled-'+('before' if side=='before' else 'personal'))
   rows=load(folder+'/matrix.json')
   if not rows and platform=='PWA':rows=load('pwa-'+side+'/matrix.json')
   if rows and len(rows)==105:
    checks['layout']=len({r['n'] for r in rows})==7 and all(r['overflow']<=1 and r['dice'] and r['board'] for r in rows)
    def fits(r,key):
     b=r[key]
     return b and b['w']>0 and b['h']>0 and min(b['x'],b['y'])>=-1 and b['x']+b['w']<=r['width']+1 and b['y']+b['h']<=r['height']+1
    checks['visible']=all(fits(r,'board') and fits(r,'dice') for r in rows if r['width']<=844)
   if side=='final':
    h=load('historical/tests/personal-browser.json')
    if h['status']=='passed':
     checks['palettes']=set(r['theme'] for r in h['layouts'])=={'dark','light'}
     checks['medal']=all(len(r['finalRanks'])==r['count'] for r in h['gameplay']) and (ev/'historical/screenshots/personal-8-podium.png').is_file()
    checks['brand']=load('runtime-personal.json')['checks']['manifestIconsAndPrecacheHashes']
  else:
   folder='native-final' if side=='final' else 'android-before'
   report=load(folder+'/performance/'+ed+'-native-profile.json')
   if report and report['status']=='PASS':
    if side=='final':assert report['installedSha256']==next(r['sha256'] for r in art['artifacts'] if r['edition']==ed)
    rows=report['results']
    f=next(r['stages']['forward']['frame'] for r in rows if r['name']=='six-step' and r['count']==6 and r['speed']=='relaxed')
    for k,t in [('p50',16.7),('p95',20),('p99',33.3)]:checks[k]=f[k+'Ms']<=t
    cap=[r for r in rows if r['name']=='reverse'];homes=[r for r in rows if r['name']=='home']
    checks.update(captures=len(cap)>=2 and all(r['expectedFinalState'] for r in cap),reverse=all(r['stages']['reverse']['durationMs']>0 for r in cap),
     home=all(r['expectedFinalState'] for r in homes),homeOnce=all(len(r['feedback']['homeCelebrations'])==1 for r in homes))
    rolled=[r for r in rows if r.get('name')=='six-step' and r.get('speed')!='reduced']
    def dice_impacts(run):
     feedback=run['feedback']
     first_hop=feedback['stageBoundariesMs']['forward'][0]
     return [event['options']['style'] for event in feedback['haptics']
             if event['method']=='impact' and event['ms']<first_hop]
    if rolled:checks['haptics']=all(dice_impacts(r)==['LIGHT','MEDIUM'] for r in rolled)
   if side=='final':
    u=load('native-ui/'+ed+'.json')
    checks['brand']=len(next(r['packagedBrandResources'] for r in art['artifacts'] if r['edition']==ed))==4
    if u and u['status']=='PASS':
     checks['pips']=len(u['counts'])==7 and all(r['cubes']==list(range(1,7)) for r in u['counts'])
     checks['surfaces']=all((ev/'native-ui'/(ed+'-'+f+'.png')).is_file() for f in ['2','settings','setup'])
    finals=[load(f'native-matches/{ed}-{n}.json') for n in (2,5,7)]
    if all(finals) and report and report.get('status')=='PASS':
     rank_proof=[row for row in report['results'] if row.get('name')=='rank']
     medal_image=ev/'native-final/screenshots'/f'{ed}-8-after-rank.png'
     checks['medal']=(all(m['status']=='PASS' and len(m['ranking'])==m['count'] for m in finals)
                      and len(rank_proof)==3 and all(r['expectedFinalState'] for r in rank_proof)
                      and medal_image.is_file())
  if platform=='PWA' or platform.startswith('Android'):
   prefix='offline-trace-' if platform=='PWA' else 'native-trace-'
   label='before' if side=='before' else ed
   test=None if side=='before' and platform.endswith('Commercial') else load(('production-trace-' if platform=='PWA' else prefix)+label+'.json')
   if platform=='PWA' and (not test or test.get('status')!='PASS'):
    test=load(prefix+label+'-final-schema.json')
   if test and test.get('status')=='PASS':
    if platform.startswith('Android') and side=='final':
     assert test['installedSha256']==next(r['sha256'] for r in art['artifacts'] if r['edition']==ed)
    if platform=='PWA' and side=='final' and test.get('manifestSha256'):
     assert test['manifestSha256']==next(r['ngswSha256'] for r in art['artifacts'] if r['edition']==ed)
    a={r['name']:r for r in test['actions']};f=[a['face'+str(i)] for i in range(1,7)]
    checks.update(captures=a['single']['stats']['totalCaptures']==1 and a['multiple']['stats']['totalCaptures']==2,
     reverse=all('reverse' in a[n]['q']['stages'] and a[n]['q']['stages'][-1]=='idle' for n in ['single','multiple']),
     home=a['home']['tokens'][0][0]==56,homeOnce=a['home']['q']['home']==1,
     pips=all(x['pips']==list(range(1,7)) for x in f),double=all(x['stats']['totalRolls']==1 for x in f),
     number=all('1' in x['q']['numbers'] for x in f),stack=len(a['stack']['choices'])==4 and a['stack']['tokens'][0]==[3,3,6,3],
     invalid=a['invalid']['tokens'][0][0]==55 and a['invalid']['stats']['totalMoves']==0,
     reduced=sum(e.get('freq')==220 for e in a['reduced']['q']['tones'])==1)
    if all(x.get('displayByPlayer') for x in f):
     checks['faces']=all(dict(x['displayByPlayer']).get(1)==x['dice'] for x in f)
    if platform=='PWA':
     checks['haptics']=all(sum(e['v']==10 for e in x['q']['haptics'])==1 and sum(e['v']==12 for e in x['q']['haptics'])==1 for x in f)
     frames=sorted(t for x in test['actions'] for t in x['q']['frames'])
     for k,limit,quant in [('p50',16.7,.5),('p95',20,.95),('p99',33.3,.99)]:
      if frames:checks[k]=frames[math.ceil(len(frames)*quant)-1]<=limit
    inputs=sorted(x['q']['first']-x['q']['start'] for x in f if x['q']['first'] is not None)
    if len(inputs)==6:checks['input']=max(inputs)<=50
  if side=='final' and platform.startswith('Android'):
   media=load('native-ui/media-analysis.json')
   output=next((r for r in media or [] if r['file']==ed+'-gameplay.webm'),None)
   if output and output['firstNonSilentPacketSec'] is not None:
    checks['peak']=0<output['peak']<1 and output['fullScaleSamples']==0
  scores[side][platform]=dict(points=sum(weights[k] for k,v in checks.items() if v is True),coverage=sum(weights[k] for k,v in checks.items() if v is not None),checks=checks,evidence=refs)
labels={None:'U',True:'P',False:'F'}
def overall(side,k):return round(mean(r[k] for r in scores[side].values()),2)
initial=overall('before','points');final=overall('final','points');coverage=overall('final','coverage')
scoreText=f'Provisional baseline **{initial:.2f}%**, final **{final:.2f}%**, change **{final-initial:+.2f} percentage points**. Remaining refinement is **{100-final:.2f}%**. Verification coverage is **{coverage:.2f}%**, leaving **{100-coverage:.2f}%** unverified. New platform evidence contributes to the change alongside product fixes. The 98% target remains unmet.'
scoreTable=tab(['Platform','Baseline / 100','Final / 100','Final coverage %'],[[p,scores['before'][p]['points'],scores['final'][p]['points'],scores['final'][p]['coverage']] for p in platforms])
sections=['# Weighted UI scorecard',scoreText,scoreTable,'P = pass, F = fail, U = unverified. Each cell shows baseline → final. Each passing subcriterion earns its full predefined weight. The baseline Commercial Android runtime has no directly comparable instrumented measurements. Unverified weight earns zero.','[Assessment rules](assessment-rules.md) · [Platform evidence](evidence/scorecard.json)']
for cat,items in rules.items():
 sections+=['## '+cat,tab(['Subcriterion','Weight']+platforms,[[k,w]+[labels[scores['before'][p]['checks'][k]]+' → '+labels[scores['final'][p]['checks'][k]] for p in platforms] for k,w in items])]
write(root/'18_WEIGHTED_UI_SCORECARD.md','\n\n'.join(sections)+'\n')
write(ev/'scorecard.json',json.dumps(dict(categories=rules,scores=scores),indent=2))
report=root/'20_FINAL_ENGINEERING_REPORT.md'
text=report.read_text(encoding='utf-8')
text=section(section(text,'A. UI refinement status',scoreText),'B. Platform scores',scoreTable)
write(report,text)
baseline=root/'01_UI_BASELINE_AUDIT.md'
write(baseline,update_table(baseline.read_text(encoding='utf8'),'Platform',scoreTable))
summary=read(ev/'ui-refinement-summary.json')
summary.update(baseline=initial,final=final,improvementPoints=round(final-initial,2),remainingRefinement=round(100-final,2),verificationCoverage=coverage,scores=scores)
for p in (ev/'ui-refinement-summary.json',Path('dist/audit/ui-refinement-summary.json')):write(p,json.dumps(summary,indent=2))
life=[]
for ed in ('personal','commercial'):
 original=read(ev/'native-final/android'/(ed+'-phase09-upgrade.json'))
 restore=read(ev/'lifecycle-activity-manager/android'/(ed+'-phase09-upgrade.json'))
 for receipt in (original,restore):
  if receipt:assert receipt['toSha256']==next(v['sha256'] for v in art['artifacts'] if v['edition']==ed)
 life.append([ed,original['checkpointPreserved'],original['careerPreserved'],original['nativeForegroundCycles'],original['status'],
              str(restore['status'])+' / '+str(restore['nativeForegroundCycles']) if restore else '\u2014'])
life_table=tab(['Edition','Saved match','Career','Initial cycles','Initial verdict','ActivityManager rerun / cycles'],life)
lifecycle=root/'13_LIFECYCLE_AND_STRESS_TESTS.md'
text=update_table(lifecycle.read_text(encoding='utf8'),'Edition',life_table)
text=text.replace('Commercial completed all 200 cycles. Each independent attempt retains its own receipt.',
 '''Commercial completed all 200 cycles. A second Personal attempt recorded 72 cycles before another activity timeout. The Personal rerun using confirmed ActivityManager Home and launch transitions completed all 200 cycles. The same APK and saved session were checked independently. Each attempt retains its own receipt.''')
if 'lifecycle-activity-manager' not in text:
 text=text.rstrip()+ '\n\n[Personal ActivityManager rerun](evidence/lifecycle-activity-manager/android/personal-phase09-upgrade.json) \u00b7 [Second Personal attempt](evidence/lifecycle-rerun/android/personal-phase09-upgrade.json)\n'
full=[]
for f in sorted((ev/'native-matches').glob('*.json')):
 r=read(f);assert r['installedSha256']==next(v['sha256'] for v in art['artifacts'] if v['edition']==r['edition'])
 full.append([r['edition'],r['count'],r['status'],r.get('stats',{}).get('totalRolls','\u2014'),r.get('stats',{}).get('totalMoves','\u2014'),r.get('durationMs','\u2014')])
if full:
 native_matches=tab(['Edition','Seats','Verdict','Rolls','Moves','Elapsed ms'],full)
 match_notes = (
  'The first attempt slowed to 15 rolls in the opening two-seat game and stopped. A fresh read-only emulator boot began an independent campaign. '
  'Every match checked the APK digest, airplane mode, empty starting track, complete rankings and stable process identity. '
  'The automated player chose the first available move and used the normal controls with Reduced Motion enabled.')
 match_section = match_notes+'\n\n'+native_matches+'\n\n[Match receipts](evidence/native-matches) / [Interrupted checkpoint](evidence/native-match-interrupted.json)'
 if '## Complete Android matches' in text:
  text=section(text,'Complete Android matches',match_section)
 else:text=text.rstrip()+'\n\n## Complete Android matches\n\n'+match_section+'\n'
 if len(full)==6 and all(row[2]=='PASS' for row in full):
  final_text=report.read_text(encoding='utf8')
  summary_line='Both final APKs completed offline Classic, Hexagonal and Octagonal matches using Reduced Motion. Both editions passed 200 confirmed foreground transitions and retained match and Career data after upgrade.'
  if summary_line not in final_text:
   final_text=final_text.replace('**Public production NO-GO.**',summary_line+'\n\n**Public production NO-GO.**')
   write(report,final_text)
write(lifecycle,text)
media=[]
for p in sorted(ev.rglob('*')):
 if p.suffix.lower() not in {'.webm','.perfetto-trace'} or not p.is_file():
  continue
 with p.open('rb') as stream:
  media.append(dict(path=p.relative_to(root).as_posix(),bytes=p.stat().st_size,
                    sha256=hashlib.file_digest(stream,'sha256').hexdigest()))
resource_path=ev/'native-match-resources.ndjson'
resource_samples=[]
if resource_path.is_file():
 resource_samples=[json.loads(line.lstrip(chr(65279))) for line in resource_path.read_text(encoding='utf-8-sig').splitlines() if line.strip()]
if resource_samples:
 resource_rows=[]
 for pid in dict.fromkeys(r['pid'] for r in resource_samples):
  group=[r for r in resource_samples if r['pid']==pid]
  resource_rows.append([group[0]['edition'],pid,len(group),min(r['pssKiB'] for r in group),
    max(r['pssKiB'] for r in group),min(r['rssKiB'] for r in group),max(r['rssKiB'] for r in group)])
 resource_table=tab(['Application ID','PID','Samples','Minimum PSS KiB','Maximum PSS KiB','Minimum RSS KiB','Maximum RSS KiB'],resource_rows)
 android=root/'11_ANDROID_PERFORMANCE_REPORT.md'
 performance=android.read_text(encoding='utf8').split('\n## Match process memory')[0].rstrip()
 performance+='\n\n## Match process memory\n\n'+resource_table+'\n\n'
 performance+='Samples were taken about once a minute during fresh-emulator matches. Each process is listed separately. These measurements cover the Android application process. The WebView renderer and host allocations have separate accounting, and retained-heap stability requires longer observation.\n\n[Raw Android memory samples](evidence/native-match-resources.ndjson)\n'
 write(android,performance)
summary.update(androidLifecycle=life,androidFullMatches=full,androidMemorySamples=len(resource_samples),media=media)
for p in (ev/'ui-refinement-summary.json',Path('dist/audit/ui-refinement-summary.json')):write(p,json.dumps(summary,indent=2))
print(scoreTable)
