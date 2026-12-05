"""Analyze the real browser trace, software audio recording, and video frames."""
from pathlib import Path
from collections import Counter
import json, math
import sys
import av
import numpy as np

root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('audit/phase-10-ui-refinement/evidence')
def pct(values,q):
 return round(sorted(values)[math.ceil(len(values)*q)-1],3) if values else None
def distribution(x):
 return dict(samples=len(x),p50=pct(x,.5),p95=pct(x,.95),p99=pct(x,.99),over50=sum(v>50 for v in x))
for folder in (sys.argv[2:] or ['desktop-before','desktop-final','mobile-touch-before','mobile-touch-final']):
 path=root/folder
 raw=json.loads((path/'timeline.json').read_text())
 actions={}
 timing=[]
 missing=duplicates=0
 inputs=[]
 for action in raw['actions']:
  name=action['name']; events=[e for e in raw['events'] if e['id']==action['id']]
  def select(kind,detail=None):
   return [e for e in events if e['event']==kind and (detail is None or e.get('detail')==detail)]
  entered=select('INPUT_RECEIVED')
  frame=select('FIRST_ROLL_FRAME')
  if frame and entered: inputs.append(frame[0]['ms']-entered[0]['ms'])
  starts=[e for e in select('OSCILLATOR_START') if e['detail'].get('cue')]
  hidden=select('HIDDEN');visible=select('VISIBLE')
  cues=Counter(e['detail'] for e in select('CUE'))
  haptics=Counter(e['detail'] for e in select('HAPTIC'))
  hops=[e for e in select('EXIT') if e['detail'].startswith('hop-') and e['detail'][4:].isdigit()]
  # A cue can be a chord. Compare the first actual oscillator in the event.
  if name not in ('reduced','background','player-exit'):
   milestones=[(e,{'token-land','home','home-entry','safe-star'}) for e in hops]
   milestones+= [(e,{'dice-settle'}) for e in select('ENTER','dice-landing-settle')]
   for milestone,sounds in milestones:
    following=[e for e in events if e['sequence']>milestone['sequence']]
    end=next((e['sequence'] for e in following if e['event'] in ['ENTER','EXIT']),float('inf'))
    match=[e for e in following if e['sequence']<end and e['event']=='CUE' and e['detail'] in sounds]
    voice=[e for e in starts if milestone['sequence']<e['sequence']<end and e['detail']['cue'] in sounds]
    missing+=int(not voice);duplicates+=max(0,len(match)-1)
    if voice:timing.append(voice[0]['ms']-milestone['ms'])
  actions[name]=dict(cues=cues,haptics=haptics,accepted=len(select('INPUT_ACCEPTED')),landings=len(hops),
   hiddenVoices=sum(bool(hidden and visible and hidden[0]['sequence']<e['sequence']<visible[0]['sequence']) for e in starts),
   tokenNumber=next((e['detail'] for e in select('MOVING_NUMBER')),None),stepsCorrect=action['visited']==action['expectedPath'],
   exactFace=action['face']==action['displayed'],pips=action['pips'],captures=action['captures'],home=action['after']==action['finish'],
   changedPlayer=action['changedPlayer'],before=action['before'],after=action['after'],ranks=action['ranking'],
   phases=[e['event'] for e in events if e['event'] in ('CAPTURE_START','CAPTURE_END','HOME_REACHED','NEXT_PLAYER_READY')],
   choices=next((e['detail'] for e in select('STACK_CHOICES')),[]),tokens=action.get('tokens'),forfeited=action['forfeited'])
 audioFile=path/'game-mix.webm'
 with av.open(str(audioFile)) as media:
  peak=0.;samples=clips=0;energy=0.
  for f in media.decode(audio=0):
   data=f.to_ndarray().astype(float)
   peak=max(peak,float(np.max(np.abs(data)))); samples+=data.size;clips+=int((np.abs(data)>=1).sum());energy+=float(np.square(data).sum())
 with av.open(str(next(path.glob('page*.webm')))) as media:
  video=media.streams.video[0]; times=[];diffs=[];prev=None
  for frame in media.decode(video=0):
   small=frame.reformat(width=88,height=88,format='gray').to_ndarray().astype(float)
   if prev is not None:diffs.append(float(np.mean(abs(small-prev))))
   prev=small;times.append(float(frame.time))
 result=dict(actions=actions,frames=distribution([f['dt'] for f in raw['frames']]),inputToObservedRollFrameMs=distribution(inputs),
  milestoneToOscillatorCallMs=distribution(timing),missingMilestoneSounds=missing,duplicateMilestoneCalls=duplicates,
  decodedMix=dict(sampleValues=samples,peak=peak,rms=(energy/samples)**.5,fullScaleSamples=clips),
  decodedVideo=dict(frames=len(times),seconds=times[-1]-times[0],staticFramePairs=sum(v==0 for v in diffs),
   changingPairs=sum(v>0 for v in diffs),intervalMs=distribution([1000*(b-a) for a,b in zip(times,times[1:])]),audioTrack=False),errors=raw['errors'])
 (path/'analysis.json').write_text(json.dumps(result,indent=2))
