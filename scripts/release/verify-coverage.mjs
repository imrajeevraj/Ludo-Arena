import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { evaluateCoverage, readJson } from './release-checks.mjs';

const output = process.argv[2] ?? 'dist/phase09-validation/coverage-results.json';
const result = evaluateCoverage(readJson('coverage/ludo-arena/coverage-summary.json').total);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
if (!result.passed.release) process.exitCode = 1;
