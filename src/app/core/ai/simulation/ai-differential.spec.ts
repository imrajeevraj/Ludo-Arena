import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/game-engine';
import { Player, VALID_DICE_FACES, ValidDiceValue } from '../../models/game.models';
import {
  createAIStateSnapshot,
  createIsolatedSeededRng
} from '../engine/ai-state-snapshot';
import { SimulationEngine } from './simulation-engine';

function makePlayers(count: 2 | 3 | 4): Player[] {
  const colors = count === 2 ? (['red', 'yellow'] as const) : (['red', 'green', 'yellow', 'blue'] as const).slice(0, count);
  return colors.map((color, idx) => ({
    id: idx + 1,
    name: `P${idx + 1}`,
    color,
    type: 'computer',
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
}

describe('P03.2 — Differential Verification: Authoritative GameEngine vs SimulationEngine', () => {
  it('verifies 0 rule mismatches across 5,000 reachable multi-player game states and all 6 dice faces (30,000+ transitions)', () => {
    const rng = createIsolatedSeededRng(20261127);
    let statesVerified = 0;
    let transitionsVerified = 0;
    let mismatches = 0;

    const playerCounts: (2 | 3 | 4)[] = [2, 3, 4];

    for (let matchIdx = 0; matchIdx < 120; matchIdx++) {
      const pCount = playerCounts[matchIdx % 3];
      const maxSixes = matchIdx % 5 === 0 ? 0 : 3;
      const engine = new GameEngine(maxSixes, true);
      engine.start(makePlayers(pCount));
      let simState = createAIStateSnapshot(engine);

      for (let step = 0; step < 250 && engine.phase !== 'GAME_OVER'; step++) {
        statesVerified++;

        // 1. Differential check across ALL 6 hypothetical dice outcomes from the current state
        for (const face of VALID_DICE_FACES) {
          const authLegal = engine.legalMoves(face, engine.currentPlayer);
          const simLegal = SimulationEngine.legalMoves(simState, face, simState.currentPlayerIndex);
          if (
            authLegal.length !== simLegal.length ||
            authLegal.some((v, idx) => v !== simLegal[idx])
          ) {
            mismatches++;
          }
          for (const t of authLegal) {
            const authCaps = engine.previewCaptures(t, face, engine.currentPlayer);
            const simCaps = SimulationEngine.previewCaptures(simState, t, face, simState.currentPlayerIndex);
            if (authCaps.length !== simCaps.length) {
              mismatches++;
            }
          }
          transitionsVerified++;
        }

        // 2. Sample an actual roll and step both engines forward in lockstep
        const dice = (Math.floor(rng() * 6) + 1) as ValidDiceValue;
        const authEval = engine.evaluateRoll(dice);
        const simEval = SimulationEngine.evaluateRoll(simState, dice);

        if (authEval !== simEval.outcome) {
          mismatches++;
        }

        simState = simEval.state;

        if (authEval === 'SELECTING_TOKEN') {
          const legal = engine.legalMoves(dice);
          const chosenToken = legal[Math.floor(rng() * legal.length)];

          const authMove = engine.move(chosenToken, dice);
          const simMoved = SimulationEngine.applyMoveOnly(simState, chosenToken, dice);

          if (
            authMove.captures !== simMoved.captures ||
            authMove.finished !== simMoved.finished
          ) {
            mismatches++;
          }

          engine.resolveTurn(dice, authMove.captures, authMove.finished);
          simState = SimulationEngine.resolveTurn(
            simMoved.state,
            dice,
            simMoved.captures,
            simMoved.finished
          );
        }

        // 3. Compare complete state parity after turn resolution
        if (
          engine.phase !== simState.phase ||
          engine.currentPlayerIndex !== simState.currentPlayerIndex ||
          engine.dice !== simState.dice ||
          engine.consecutiveSixes !== simState.consecutiveSixes ||
          engine.ranking.length !== simState.ranking.length ||
          engine.ranking.some((id, idx) => id !== simState.ranking[idx])
        ) {
          mismatches++;
        }

        for (let p = 0; p < pCount; p++) {
          const ap = engine.players[p];
          const sp = simState.players[p];
          if (
            ap.finished !== sp.finished ||
            ap.captured !== sp.captured ||
            ap.tokens.some((pos, tIdx) => pos !== sp.tokens[tIdx])
          ) {
            mismatches++;
          }
        }
      }
    }

    expect(statesVerified).toBeGreaterThanOrEqual(5000);
    expect(transitionsVerified).toBeGreaterThanOrEqual(30000);
    expect(mismatches).toBe(0);
  });
});
