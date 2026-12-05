"""Decode digital recordings from an installed PWA mixer qualification run."""
import json
import re
import sys
from pathlib import Path
import av
import numpy as np

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('audit/phase-10B-ui-remediation/evidence')
rows = []
for recording in sorted(ROOT.glob('pwa-gain-*-gain-*.webm')):
    gain = int(re.search(r'-(\d+)\.webm$', recording.name).group(1))
    samples = full_scale = 0
    peak = energy = 0.
    if recording.stat().st_size < 256:
        rows.append(dict(file=recording.name, gain=gain, status='NO_AUDIO_PACKETS'))
        continue
    with av.open(str(recording)) as source:
        for frame in source.decode(audio=0):
            original = frame.to_ndarray()
            signal = original.astype(np.float64)
            if np.issubdtype(original.dtype, np.integer):
                signal /= 2 ** (np.iinfo(original.dtype).bits - 1)
            current_peak = float(np.max(np.abs(signal)))
            peak = max(peak, current_peak)
            samples += signal.size
            full_scale += int((np.abs(signal) >= 1).sum())
            energy += float(np.square(signal).sum())
    assert samples > 0, recording
    rows.append(dict(file=recording.name, gain=gain, peak=peak, sampleValues=samples,
                     rms=(energy/samples)**.5, fullScaleSamples=full_scale))
(ROOT / 'pwa-gain-analysis.json').write_text(json.dumps(rows, indent=2) + '\n', encoding='utf-8')
