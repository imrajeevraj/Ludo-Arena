import { PlayerColor, VALID_PLAYER_COLORS } from '../models/game.models';

export type RulesetVersion = 'legacy-v1' | 'traditional-v2';
export const LEGACY_RULESET = 'legacy-v1';
export const TRADITIONAL_RULESET = 'traditional-v2';

export const COMMON_PATH: [number, number][] = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

export const START_OFFSETS: Record<PlayerColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
export const SAFE_SQUARES = new Set(['6,1', '2,6', '1,8', '6,12', '8,13', '12,8', '13,6', '8,2']);

const HOME_PATHS: Record<PlayerColor, [number, number][]> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]]
};

export const SHARED_TRACK_LENGTH = COMMON_PATH.length;
const routes = {
  'legacy-v1': buildRoutes(SHARED_TRACK_LENGTH),
  'traditional-v2': buildRoutes(SHARED_TRACK_LENGTH - 1)
};

function buildRoutes(homeStart: number) {
  const coordinates = {} as Record<PlayerColor, [number, number][]>;
  const protectedCells = {} as Record<PlayerColor, boolean[]>;
  for (const color of VALID_PLAYER_COLORS) {
    const track = Array.from({ length: homeStart },
      (_, index) => COMMON_PATH[(START_OFFSETS[color] + index) % SHARED_TRACK_LENGTH]);
    coordinates[color] = [...track, ...HOME_PATHS[color]];
    protectedCells[color] = track.map(([row, col]) => SAFE_SQUARES.has(`${row},${col}`));
  }
  return { homeStart, finish: coordinates.red.length - 1, coordinates, protectedCells };
}

export function boardRoute(ruleset: RulesetVersion = LEGACY_RULESET) {
  return routes[ruleset];
}

export function isRulesetVersion(value: unknown): value is RulesetVersion {
  return value === LEGACY_RULESET || value === TRADITIONAL_RULESET;
}

export function earnsBonusRoll(
  ruleset: RulesetVersion, dice: number, captures: number, reachedHome: boolean, captureBonus: boolean
): boolean {
  return dice === 6 || (captures > 0 && (captureBonus || ruleset === TRADITIONAL_RULESET)) ||
    (reachedHome && ruleset === TRADITIONAL_RULESET);
}
