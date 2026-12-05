import { writeFileSync } from 'node:fs';
import { toDisplayCoord } from '../../src/app/core/engine/board-geometry';
import { pointToOverlayCoord, radialCell } from '../../src/app/core/engine/board-definitions';
import { GameEngine } from '../../src/app/core/engine/game-engine';
import { boardTypeForPlayerCount, colorsForBoardType } from '../../src/app/core/models/game.models';

const fixtures = [];
for (let count = 2; count <= 8; count++) {
  const board = boardTypeForPlayerCount(count);
  const engine = new GameEngine(3, true, 'traditional-v2', board);
  const players = colorsForBoardType(board).slice(0, count).map((color, index) => ({
    id: index + 1,
    name: `QA ${index + 1}`,
    color,
    type: 'human' as const,
    tokens: [-1, -1, -1, -1],
    finished: 0,
    captured: 0
  }));
  engine.start(players, board);
  const color = engine.currentPlayer.color;
  for (let face = 1; face <= 6; face++) {
    for (const [region, start] of [['track', 4], ['finish', engine.route.finish - face]] as const) {
      const coords = [engine.getCoordinate(color, start)!, ...engine.getStepCoordinates(color, start, face)];
      const points = coords.map(([r, c]) => board === 'classic-square'
        ? toDisplayCoord(color, r, c)
        : pointToOverlayCoord(radialCell(engine.boardDefinition, r, c)!.point));
      fixtures.push({ count, board, color, region, start, face, points });
    }
  }
}
writeFileSync(process.argv[2], JSON.stringify(fixtures, null, 2) + '\n');
