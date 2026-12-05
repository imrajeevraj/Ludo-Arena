from pathlib import Path
import av, numpy as np,json
p=Path('audit/phase-10-ui-refinement/evidence/native-ui')
rows=[]
for f in p.glob('*-gameplay.webm'):
 with av.open(str(f)) as media:
  streams=[(s.type,s.codec_context.name) for s in media.streams]
  s=media.streams.video[0];s.thread_type='AUTO';s.codec_context.thread_count=2
  frames=0;times=[];prev=None;changes=0
  for frame in media.decode(s):
   a=frame.reformat(width=72,height=144,format='gray').to_ndarray()
   if prev is not None:changes+=int(np.any(prev!=a))
   prev=a;frames+=1;times.append(frame.time)
 peak=0.;full=0;samples=0;energy=0.;firstsound=None
 with av.open(str(f)) as media:
  if media.streams.audio:
   for af in media.decode(audio=0):
    a=af.to_ndarray();a=a.astype(float)/(32768 if a.dtype==np.int16 else 1)
    level=float(abs(a).max());peak=max(level,peak);full+=int((abs(a)>=1).sum());samples+=a.size;energy+=(a*a).sum()
    if firstsound is None and level>.001:firstsound=af.time
 rows.append(dict(file=f.name,streams=streams,frames=frames,videoSeconds=round(times[-1]-times[0],3),changingFramePairs=changes,decodedSampleValues=samples,peak=peak,rms=float((energy/samples)**.5) if samples else None,fullScaleSamples=full,firstNonSilentPacketSec=firstsound))
(p/'media-analysis.json').write_text(json.dumps(rows,indent=2))
