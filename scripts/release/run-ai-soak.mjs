import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const [duration, filename] = process.argv.slice(2);
const seconds = Number(duration);
assert.ok(Number.isSafeInteger(seconds) && seconds > 0);
const output = path.dirname(filename);
mkdirSync(output, { recursive: true });
const started = performance.now();
let completedMatches = 0;
let batches = 0;
function record(status, extra = {}) {
  appendFileSync(filename, JSON.stringify({ mode: 'ai', status, requiredMs: seconds * 1000,
    elapsedMs: Math.round(performance.now() - started), timestamp: new Date().toISOString(),
    completedMatches, batches, ...extra }) + '\n');
}
try {
  do {
    const count = batches % 2 ? 8 : 6;
    const seed = 91_273_000 + batches;
    const success = await new Promise((resolve, reject) => {
      const worker = spawn(process.execPath, ['dist/phase09-qualification/arenas.mjs', String(count), '240', '--tournament'], {
        env: { ...process.env, LUDO_QA_ARENA_SEED: String(seed), LUDO_QA_EVIDENCE: output },
        stdio: ['ignore', 'ignore', 'inherit']
      });
      worker.once('error', reject);
      worker.once('exit', code => resolve(code === 0));
    });
    assert.ok(success, 'A tournament batch did not complete');
    const result = JSON.parse(readFileSync(path.join(output, 'simulations', `tournament-${count}.json`)));
    assert.equal(result.seed, seed);
    assert.equal(result.status, 'passed');
    assert.equal(result.completedMatches, 240);
    assert.equal(result.mixedDifficultyMatches, 240);
    completedMatches += result.completedMatches;
    batches++;
    record('RUNNING', { count, seed, sampleDurationMs: result.elapsedMs });
    await pause(1000);
  } while (performance.now() - started < 1000 * seconds);
  record('PASS');
} catch (error) {
  record('FAIL', { error: error.message });
  throw error;
}
