import { GameEngine } from '../../src/app/core/engine/game-engine';
import { AIDecisionService } from '../../src/app/core/ai/services/ai-decision.service';

export function measureDecisions() {
  const engine = new GameEngine();
  const service = new AIDecisionService();
  const colors = ['red', 'green', 'yellow', 'blue'] as const;
  const positions = [[4, 19, 33, 47], [2, 16, 28, 51], [8, 22, 41, -1], [0, 14, 37, 53]];
  engine.start(colors.map((color, index) => ({
    id: index + 1, name: color, color, type: 'computer', tokens: [-1, -1, -1, -1], finished: 0, captured: 0
  })));
  engine.players.forEach((player, index) => { player.tokens = [...positions[index]]; });
  engine.phase = 'SELECTING_TOKEN';
  const results = [];
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const times = [];
    for (let i = 0; i < 100; i++) {
      engine.currentPlayerIndex = i % 4;
      engine.dice = (i % 6) + 1;
      const context = service.createDecisionContext(engine, difficulty, { simulationSeed: i + 1 })!;
      const decision = service.decideSync(context);
      if (!engine.legalMoves(engine.dice).includes(decision.tokenIndex)) throw new Error('Illegal benchmark move');
      times.push(decision.computationTimeMs);
    }
    times.sort((a, b) => a - b);
    results.push({ difficulty, samples: times.length, p50Ms: times[49], p95Ms: times[94], maxMs: times[99] });
  }
  service.ngOnDestroy();
  return results;
}
