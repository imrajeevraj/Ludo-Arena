import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';

export function recordFrameTimeline({ ADB, env, adb, PKG, label }) {
  const directory = 'dist/phase09r-traces';
  mkdirSync(directory, { recursive: true });
  const file = directory + '/' + label + '.perfetto-trace';
  const remote = '/data/misc/perfetto-traces/ludo-frame-' + label + '.perfetto-trace';
  const config = `
buffers { size_kb: 16384 fill_policy: RING_BUFFER }
duration_ms: 6500
data_sources { config { name: "android.surfaceflinger.frametimeline" } }
data_sources { config { name: "linux.process_stats" process_stats_config { scan_all_processes_on_start: true } } }
data_sources {
  config {
    name: "linux.ftrace"
    ftrace_config {
      ftrace_events: "sched/sched_switch"
      ftrace_events: "sched/sched_waking"
      atrace_categories: "gfx"
      atrace_categories: "view"
      atrace_categories: "webview"
      atrace_apps: "${PKG}"
    }
  }
}
`;
  const ended = new Promise((resolve, reject) => {
    const child = execFile(ADB, ['shell', '-T', 'perfetto', '--txt', '-c', '-', '-o', remote],
      { env, timeout: 20_000 }, (error, stdout, stderr) => {
        if (error) reject(error);
        else resolve((stdout + stderr).trim());
      });
    child.stdin.on('error', reject);
    child.stdin.end(config);
  });
  return ended.then(diagnostics => {
    adb(['pull', remote, file]);
    const bytes = readFileSync(file);
    return { file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), diagnostics };
  });
}
