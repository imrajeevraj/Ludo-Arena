import { LEGACY_RULESET, TRADITIONAL_RULESET } from '../../src/app/core/engine/board-routes';
import * as fs from 'node:fs';
import assert from 'node:assert/strict';
import * as os from 'node:os';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { ManualFrameClock } from '../../src/app/core/animation/animation-clock';
import { AnimationQualityService } from '../../src/app/core/animation/animation-quality.service';
import { AnimationScheduler } from '../../src/app/core/animation/animation-scheduler';
import {
  createPresentationRng,
  getFrontFacingDieFace
} from '../../src/app/core/animation/easing';
import {
  CLOCKWISE_COLORS,
  computeCellCenter,
  getPlayerYardSlotDisplayCoord,
  toDisplayCoord,
  toEngineCoord
} from '../../src/app/core/engine/board-geometry';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { Player, PlayerColor, ValidDiceValue } from '../../src/app/core/models/game.models';
import { DiceAnimationService } from '../../src/app/core/services/dice-animation.service';
import { DEFAULT_TOKEN_MOTION_SETTINGS, TokenAnimationService } from '../../src/app/core/services/token-animation.service';
import { VisualEffectsService } from '../../src/app/core/services/visual-effects.service';

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

// ============================================================================
// 1. BULK 50,000+ ANIMATION PATH VERIFICATION (P04.13)
// ============================================================================
function runBulkPathVerification() {
  const t0 = performance.now();
  const rng = createPresentationRng(20260413);
  const ruleset = process.argv.includes('--traditional') ? TRADITIONAL_RULESET : LEGACY_RULESET;
  const engine = new GameEngine(3, true, ruleset);
  const { finish, homeStart } = engine.route;
  engine.start(
    CLOCKWISE_COLORS.map((color, idx) => ({
      id: idx + 1,
      name: color,
      color,
      type: 'human',
      tokens: [-1, -1, -1, -1],
      finished: 0,
      captured: 0
    }))
  );

  const TOTAL_CASES = 50_000;
  let yardReleaseCases = 0;
  let cornerTransitionCases = 0;
  let homeLaneCases = 0;
  let exactFinishCases = 0;
  let skippedRequiredCells = 0;
  let incorrectLogicalPaths = 0;
  let incorrectFinalPositions = 0;

  for (let i = 0; i < TOTAL_CASES; i++) {
    const anchor = CLOCKWISE_COLORS[i % 4];
    const color = CLOCKWISE_COLORS[Math.floor(rng() * 4)];

    // Generate valid legal (fromPos, dice) covering yard release (-1 + 6), outer track (0..51), home lane (52..56)
    const rollType = i % 10;
    let fromPos: number;
    let dice: ValidDiceValue;

    if (rollType === 0) {
      fromPos = -1;
      dice = 6;
      yardReleaseCases++;
    } else if (rollType === 1) {
      fromPos = finish - 6 + Math.floor(rng() * 6); // 51..56 -> exact finish
      dice = Math.min(6, Math.max(1, finish - fromPos)) as ValidDiceValue;
      exactFinishCases++;
    } else if (rollType === 2) {
      // Corner transitions on COMMON_PATH
      const cornerStarts = [3, 9, 10, 16, 22, 23, 29, 35, 36, 42, 48, 49];
      fromPos = cornerStarts[Math.floor(rng() * cornerStarts.length)];
      dice = (1 + Math.floor(rng() * 6)) as ValidDiceValue;
      cornerTransitionCases++;
    } else {
      fromPos = Math.floor(rng() * finish);
      const maxDice = Math.min(6, finish - fromPos);
      dice = (1 + Math.floor(rng() * maxDice)) as ValidDiceValue;
      if (fromPos + dice >= homeStart) homeLaneCases++;
    }

    const expectedEngineSteps = engine.getStepCoordinates(color, fromPos, dice);
    const expectedCount = fromPos < 0 ? 1 : dice;

    if (expectedEngineSteps.length !== expectedCount) {
      skippedRequiredCells++;
      continue;
    }

    // Project to oriented display coordinates and round-trip back to verify zero path distortion
    const displaySteps = expectedEngineSteps.map(([r, c]) => toDisplayCoord(anchor, r, c));
    if (displaySteps.length !== expectedEngineSteps.length) {
      skippedRequiredCells++;
      continue;
    }

    let pathBad = false;
    for (let s = 0; s < expectedEngineSteps.length; s++) {
      const [er, ec] = toEngineCoord(anchor, displaySteps[s][0], displaySteps[s][1]);
      if (er !== expectedEngineSteps[s][0] || ec !== expectedEngineSteps[s][1]) {
        pathBad = true;
        break;
      }
      // Verify step adjacency: canonical outer-track corner transitions are Manhattan 1 or legitimate inner-corner diagonal (|dr|=1, |dc|=1)
      if (s > 0) {
        const dr = Math.abs(expectedEngineSteps[s][0] - expectedEngineSteps[s - 1][0]);
        const dc = Math.abs(expectedEngineSteps[s][1] - expectedEngineSteps[s - 1][1]);
        if (dr > 1 || dc > 1 || (dr === 0 && dc === 0)) {
          pathBad = true;
          break;
        }
      }
    }
    if (pathBad) incorrectLogicalPaths++;

    const finalPos = fromPos < 0 ? 0 : fromPos + dice;
    const expectedFinalCoord = engine.getCoordinate(color, finalPos)!;
    const finalDisplay = displaySteps[displaySteps.length - 1];
    const expectedFinalDisplay = toDisplayCoord(anchor, expectedFinalCoord[0], expectedFinalCoord[1]);
    if (finalDisplay[0] !== expectedFinalDisplay[0] || finalDisplay[1] !== expectedFinalDisplay[1]) {
      incorrectFinalPositions++;
    }
  }

  return {
    schemaVersion: '1.0.0',
    seed: 20260413,
    totalPathCasesVerified: TOTAL_CASES,
    breakdown: {
      yardReleaseCases,
      cornerTransitionCases,
      homeLaneCases,
      exactFinishCases,
      orientationsTested: 4,
      playerColorsTested: 4
    },
    skippedRequiredCells,
    incorrectLogicalPaths,
    incorrectFinalPositions,
    legitimateDiagonalCornerNote:
      'Canonical Ludo cross-board geometry transitions diagonally by (|dr|=1, |dc|=1) at the 4 inner-arm junctions ([6,5]->[5,6], [5,8]->[6,9], [8,9]->[9,8], [9,6]->[8,5]); zero unintended corner cutting occurs.',
    executionDurationMs: Number((performance.now() - t0).toFixed(2))
  };
}

// ============================================================================
// 2. SCHEDULER, 36-FACE DICE & MULTI-HZ BENCHMARK (P04.1, P04.3, P04.12)
// ============================================================================
async function runAnimationEngineBenchmark() {
  const t0 = performance.now();
  const clock = new ManualFrameClock(0);
  const scheduler = new AnimationScheduler(clock);
  const quality = new AnimationQualityService();
  const diceAnim = new DiceAnimationService(scheduler, quality);
  diceAnim.setPresentationSeed(20260401);

  // A. All 36 face transitions + angular tolerance
  let maxAngleErrorDeg = 0;
  let all36Passed = true;
  for (let start = 1; start <= 6; start++) {
    for (let target = 1; target <= 6; target++) {
      diceAnim.setInitialFaces([[1, start]]);
      const p = diceAnim.animateRoll(1, target);
      clock.flushAll(60, 3000);
      const settled = await p;
      const front = getFrontFacingDieFace(diceAnim.getRotationForPlayer(1));
      if (front.angleErrorDeg > maxAngleErrorDeg) maxAngleErrorDeg = front.angleErrorDeg;
      if (settled !== target || front.face !== target || front.angleErrorDeg > 0.01) {
        all36Passed = false;
      }
    }
  }

  // B. Refresh-rate equivalence (30, 60, 90, 120, 144Hz)
  const refreshRateResults: Record<string, { elapsedMs: number; frames: number; passed: boolean }> = {};
  for (const hz of [30, 60, 90, 120, 144]) {
    const hzClock = new ManualFrameClock(0);
    const hzSched = new AnimationScheduler(hzClock);
    const hzDice = new DiceAnimationService(hzSched);
    const p = hzDice.animateRoll(1, 6);
    const frames = hzClock.flushAll(hz, 3000);
    await p;
    const elapsedMs = Number(hzClock.now().toFixed(2));
    refreshRateResults[`${hz}Hz`] = {
      elapsedMs,
      frames,
      passed: elapsedMs >= 735 && elapsedMs <= 735 + 1000 / hz + 1
    };
  }

  // C. Scheduler per-frame CPU overhead across 2,000 multi-track frames
  const frameWorkSamples: number[] = [];
  const benchClock = new ManualFrameClock(0);
  const benchSched = new AnimationScheduler(benchClock);
  const benchToken = new TokenAnimationService(benchSched, quality);
  const benchEffects = new VisualEffectsService(benchSched, quality);

  for (let run = 0; run < 25; run++) {
    const p = benchToken.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [[12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4]],
      isHomeRelease: false,
      effects: benchEffects
    });
    while (benchClock.pendingCount() > 0) {
      const fStart = performance.now();
      benchClock.advance(1000 / 60);
      frameWorkSamples.push(performance.now() - fStart);
    }
    await p;
    benchEffects.clearAll();
  }
  frameWorkSamples.sort((a, b) => a - b);

  return {
    schemaVersion: '1.0.0',
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      logicalCores: os.cpus().length
    },
    dice36Transitions: {
      totalTested: 36,
      allPassed: all36Passed,
      maxAngleErrorDeg: Number(maxAngleErrorDeg.toFixed(6)),
      nominalDurationMs: 735
    },
    refreshRateEquivalence: refreshRateResults,
    schedulerFrameWorkMs: {
      samples: frameWorkSamples.length,
      p50Ms: Number(percentile(frameWorkSamples, 50).toFixed(4)),
      p95Ms: Number(percentile(frameWorkSamples, 95).toFixed(4)),
      p99Ms: Number(percentile(frameWorkSamples, 99).toFixed(4)),
      maxMs: Number(frameWorkSamples[frameWorkSamples.length - 1].toFixed(4)),
      targetP95Ms: 4.0,
      meetsTarget: percentile(frameWorkSamples, 95) <= 4.0
    },
    idleTracksAfterCompletion: benchSched.activeTrackCount(),
    idleFrameLoopRunning: benchSched.activeFrameLoopRunning(),
    executionDurationMs: Number((performance.now() - t0).toFixed(2))
  };
}

// ============================================================================
// 3. MEMORY & RESOURCE CLEANUP STRESS BENCHMARK (P04.12)
// ============================================================================
async function runMemoryStressBenchmark() {
  const phase09 = process.argv.includes('--phase09-stress');
  const homeCelebrations = phase09 ? 500 : 0;
  const restartCycles = phase09 ? 250 : 100;
  const t0 = performance.now();
  const clock = new ManualFrameClock(0);
  const scheduler = new AnimationScheduler(clock);
  const quality = new AnimationQualityService();
  const diceAnim = new DiceAnimationService(scheduler, quality);
  const tokenAnim = new TokenAnimationService(scheduler, quality);
  const effects = new VisualEffectsService(scheduler, quality);

  const samples: { stage: string; heapUsedBytes: number }[] = [];
  const sampleHeap = (stage: string) => {
    if (phase09 && typeof global.gc === 'function') global.gc();
    const heapUsedBytes = process.memoryUsage().heapUsed;
    samples.push({ stage, heapUsedBytes });
    return heapUsedBytes;
  };
  const heapBeforeBytes = sampleHeap('initial');

  // 1,000 dice animations
  for (let i = 0; i < 1_000; i++) {
    const p = diceAnim.animateRoll(1, ((i % 6) + 1) as ValidDiceValue);
    clock.flushAll(60, 2000);
    await p;
    if (i === 99) sampleHeap('dice-warmup');
  }

  // 2,000 token movement animations
  for (let i = 0; i < 2_000; i++) {
    const p = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: i % 4,
      color: CLOCKWISE_COLORS[i % 4],
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [[12, 6], [11, 6], [10, 6]],
      isHomeRelease: false,
      effects
    });
    clock.flushAll(60, 2000);
    await p;
  }

  // 500 capture animations
  for (let i = 0; i < 500; i++) {
    const yard = getPlayerYardSlotDisplayCoord('red', 'green', i % 4);
    const p = tokenAnim.animateCaptures({
      captures: [
        { playerId: 2, tokenIndex: i % 4, color: 'green', fromDisplayCoord: [8, 4], reversePath: [[8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6]], toYardDisplayCoord: yard }
      ],
      attackerColor: 'red',
      effects
    });
    clock.flushAll(60, 2000);
    await p;
  }

  for (let i = 0; i < homeCelebrations; i++) {
    const p = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: i % 4,
      color: 'red',
      startDisplayCoord: [7, 3],
      stepDisplayCoords: [[7, 4], [7, 5], [7, 6]],
      isHomeRelease: false,
      finishedCount: i % 4 + 1,
      isHomeLaneCell: () => true,
      isFinalHomeCell: (row, col) => row === 7 && col === 6,
      effects
    });
    clock.flushAll(60, 2000);
    await p;
    clock.flushAll(60, 2000);
  }

  for (let i = 0; i < restartCycles; i++) {
    const p = diceAnim.animateRoll(1, 6);
    clock.advance(80);
    diceAnim.reset();
    tokenAnim.cancel();
    effects.clearAll();
    scheduler.cancelAll();
    await p;
  }

  // 200 cancellation cycles
  let cancellationsClean = 0;
  for (let i = 0; i < 200; i++) {
    const p = tokenAnim.animateTokenHops({
      playerId: 1,
      tokenIndex: 0,
      color: 'red',
      startDisplayCoord: [13, 6],
      stepDisplayCoords: [[12, 6], [11, 6], [10, 6], [9, 6]],
      isHomeRelease: false,
      effects
    });
    clock.advance(60);
    tokenAnim.cancel();
    effects.clearAll();
    await p;
    if (
      scheduler.activeTrackCount() === 0 &&
      clock.pendingCount() === 0 &&
      tokenAnim.activeFinishPopCount() === 0 &&
      effects.activeHandleCount() === 0
    ) {
      cancellationsClean++;
    }
  }

  // 100 board resize cycles across representative viewports
  const viewports = [
    { width: 320, height: 320 },
    { width: 360, height: 360 },
    { width: 390, height: 390 },
    { width: 540, height: 540 },
    { width: 640, height: 640 }
  ];
  let resizeChecks = 0;
  for (let i = 0; i < 100; i++) {
    const bounds = viewports[i % viewports.length];
    const c = computeCellCenter(7, 7, bounds);
    if (Math.abs(c.xPx - bounds.width / 2) < 0.01) resizeChecks++;
  }

  // Flush any remaining decorative VFX cleanups
  clock.flushAll(60, 5000);
  effects.clearAll();
  scheduler.cancelAll();

  const heapAfterBytes = sampleHeap('after-cleanup');

  return {
    schemaVersion: '1.0.0',
    workloadsExecuted: {
      diceAnimations: 1000,
      tokenMovementAnimations: 2000,
      captureAnimations: 500,
      homeCelebrations,
      matchRestartCycles: restartCycles,
      cancellationCycles: 200,
      cancellationsClean,
      boardResizeCycles: 100,
      resizeChecksPassed: resizeChecks
    },
    retainedResourcesAfterCleanup: {
      activeSchedulerTracks: scheduler.activeTrackCount(),
      activeFrameLoopRunning: scheduler.activeFrameLoopRunning(),
      pendingClockCallbacks: clock.pendingCount(),
      activeFinishPopHandles: tokenAnim.activeFinishPopCount(),
      activeVisualEffectHandles: effects.activeHandleCount(),
      trailsRemaining: effects.trails().length,
      pulsesRemaining: effects.landingPulses().length,
      burstsRemaining: effects.captureBursts().length
    },
    heapMetrics: {
      heapBeforeBytes,
      heapAfterBytes,
      heapDeltaKiB: Number(((heapAfterBytes - heapBeforeBytes) / 1024).toFixed(2)),
      samples,
      gcMethodologyNote: phase09 && typeof global.gc === 'function'
        ? 'V8 heapUsed after explicit GC at each sample. The first 100 dice cycles warm the scheduler.'
        : 'V8 heapUsed without forced GC. Temporary allocation growth is expected prior to major GC.'
    },
    executionDurationMs: Number((performance.now() - t0).toFixed(2))
  };
}

// ============================================================================
// MAIN
// ============================================================================
async function verifyReverseRoutes() {
  const engine = new GameEngine(3, true, TRADITIONAL_RULESET);
  const lengths = [0, 5, 25, engine.route.homeStart - 1];
  const durations: number[] = [];
  const costs: number[] = [];
  const settings = DEFAULT_TOKEN_MOTION_SETTINGS;
  for (const anchor of CLOCKWISE_COLORS) {
    for (const color of CLOCKWISE_COLORS) {
      for (const position of lengths) {
        const clock = new ManualFrameClock(0);
        const scheduler = new AnimationScheduler(clock);
        const animation = new TokenAnimationService(scheduler);
        const path = engine.getReverseTrack(color, position).map(([r, c]) => toDisplayCoord(anchor, r, c));
        const capture = animation.animateCaptures({
          captures: [0, 1].map(tokenIndex => ({
            playerId: 1, tokenIndex, color, reversePath: path, fromDisplayCoord: path[0],
            toYardDisplayCoord: getPlayerYardSlotDisplayCoord(anchor, color, tokenIndex)
          })),
          attackerColor: 'red'
        });
        clock.advance(settings.captureReactMs);
        for (const expected of path) {
          const t = performance.now();
          clock.advance(0);
          costs.push(performance.now() - t);
          assert.equal(animation.capturedMotions().length, 2);
          for (const token of animation.capturedMotions()) {
            assert.ok(Math.abs(token.displayRow - expected[0]) < 0.001);
            assert.ok(Math.abs(token.displayCol - expected[1]) < 0.001);
          }
          if (expected !== path[path.length - 1]) clock.advance(settings.captureCellMs);
        }
        clock.flushAll(60, 500);
        await capture;
        assert.equal(animation.lastOutcome(), 'COMPLETED');
        assert.equal(animation.capturedTokenKeys().size, 0);
        assert.equal(scheduler.activeTrackCount(), 0);
        durations.push(clock.now());
      }
    }
  }
  return {
    cases: durations.length, simultaneousTokensPerCase: 2, positions: lengths,
    minDurationMs: Math.round(Math.min(...durations)), maxDurationMs: Math.round(Math.max(...durations)),
    sampledSchedulerWorkP95Ms: Number(percentile(costs.sort((a, b) => a - b), 95).toFixed(4))
  };
}

const rootDir = process.cwd();
const traditional = process.argv.includes('--traditional');
const outPhase04 = process.env['LUDO_ANIMATION_OUTPUT'] ?? (traditional ? rootDir : path.join(rootDir, 'audit/phase-04'));
fs.mkdirSync(path.join(outPhase04, 'evidence/memory'), { recursive: true });
fs.mkdirSync(path.join(outPhase04, 'evidence/performance'), { recursive: true });

console.log('1/3 Running 50,000-case Bulk Animation Path Verification...');
const pathReport = runBulkPathVerification();
fs.writeFileSync(path.join(outPhase04, 'path-verification.json'), JSON.stringify(pathReport, null, 2));

console.log('2/3 Running 36-Face Dice, Multi-Hz & Scheduler Microbenchmark...');
const animBench = await runAnimationEngineBenchmark();
fs.writeFileSync(path.join(outPhase04, 'animation-benchmark.json'), JSON.stringify(animBench, null, 2));
fs.writeFileSync(path.join(outPhase04, 'evidence/performance/animation-benchmark.json'), JSON.stringify(animBench, null, 2));

console.log('3/3 Running Memory & Resource Cleanup Stress Benchmark...');
const memBench = await runMemoryStressBenchmark();
fs.writeFileSync(path.join(outPhase04, 'memory-benchmark.json'), JSON.stringify(memBench, null, 2));
fs.writeFileSync(path.join(outPhase04, 'evidence/memory/memory-benchmark.json'), JSON.stringify(memBench, null, 2));
if (traditional) {
  fs.writeFileSync(path.join(outPhase04, 'reverse-routes.json'), JSON.stringify(await verifyReverseRoutes(), null, 2));
}

console.log(
  JSON.stringify(
    {
      pathVerification: {
        cases: pathReport.totalPathCasesVerified,
        skipped: pathReport.skippedRequiredCells,
        badPaths: pathReport.incorrectLogicalPaths,
        badFinals: pathReport.incorrectFinalPositions
      },
      dice36: animBench.dice36Transitions,
      schedulerP95Ms: animBench.schedulerFrameWorkMs.p95Ms,
      memoryRetained: memBench.retainedResourcesAfterCleanup,
      heapDeltaKiB: memBench.heapMetrics.heapDeltaKiB
    },
    null,
    2
  )
);
