"""Summarize the app and SurfaceFlinger portions of local Perfetto traces."""

import hashlib
import json
from pathlib import Path
import sys

from perfetto.trace_processor import TraceProcessor


def rows(trace, sql):
    return [vars(row) for row in trace.query(sql)]


def summarize(file):
    with TraceProcessor(trace=str(file)) as trace:
        frames = rows(trace, """
          SELECT p.name AS process, f.layer_name AS layer, f.present_type AS presentation,
                 f.jank_type AS jank, COUNT(*) AS frames,
                 ROUND(AVG(f.dur) / 1e6, 3) AS mean_duration_ms,
                 ROUND(MAX(f.dur) / 1e6, 3) AS max_duration_ms
          FROM actual_frame_timeline_slice f LEFT JOIN process p USING(upid)
          WHERE f.dur > 0 AND (f.layer_name LIKE '%com.smvmsoftware.ludoarena%'
                 OR p.name LIKE 'com.smvmsoftware.ludoarena%' OR p.name LIKE '%surfaceflinger')
          GROUP BY p.name, f.layer_name, f.present_type, f.jank_type
          ORDER BY frames DESC
        """)
        scheduling = rows(trace, """
          SELECT p.name AS process, t.name AS thread, COUNT(*) AS slices,
                 ROUND(SUM(s.dur) / 1e6, 3) AS cpu_ms
          FROM sched s JOIN thread t USING(utid) LEFT JOIN process p USING(upid)
          WHERE s.dur > 0 AND (p.name LIKE 'com.smvmsoftware.ludoarena%' OR p.name LIKE '%surfaceflinger'
                 OR (p.name IS NULL AND t.name IN ('CrRendererMain', 'Compositor', 'RenderThread', 'surfaceflinger')))
          GROUP BY p.name, t.name
          ORDER BY cpu_ms DESC
          LIMIT 20
        """)
        losses = rows(trace, "SELECT name, value FROM stats WHERE severity = 'data_loss' AND value > 0")
    with file.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    return {'file': file.as_posix(), 'sha256': digest, 'frames': frames, 'scheduling': scheduling, 'traceLoss': losses}


directory = Path(sys.argv[1])
output = Path(sys.argv[2])
pattern = sys.argv[3] if len(sys.argv) > 3 else 'host-perfetto-*.perfetto-trace'
results = [summarize(file) for file in sorted(directory.glob(pattern))]
if not results:
    raise SystemExit('No host Perfetto traces were found')
output.write_text(json.dumps({
    'scope': 'FrameTimeline records matched by app layer or process. Thread-name matches without a process name are unattributed.',
    'traces': results
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
