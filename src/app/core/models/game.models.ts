export type PlayerColor =
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'purple'
  | 'orange'
  | 'pink'
  | 'teal';

export type SupportedPlayerCount = 2 | 3 | 4 | 6 | 8;
export type BoardType = 'classic-square' | 'hexagonal-arena' | 'octagonal-arena';

export type GameMode = 'classic' | 'advantage';
export type PlayerType = 'human' | 'computer';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type ActionOrigin = 'human' | 'computer';
export type EnginePhase =
  | 'WAITING_FOR_ROLL'
  | 'ROLLING'
  | 'SELECTING_TOKEN'
  | 'MOVING'
  | 'RESOLVING_TURN'
  | 'GAME_OVER';

export const CLASSIC_PLAYER_COLORS: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
export const HEXAGONAL_PLAYER_COLORS: readonly PlayerColor[] = [
  'red',
  'green',
  'yellow',
  'blue',
  'purple',
  'orange'
];
export const OCTAGONAL_PLAYER_COLORS: readonly PlayerColor[] = [
  'red',
  'green',
  'yellow',
  'blue',
  'purple',
  'orange',
  'pink',
  'teal'
];
export const VALID_PLAYER_COLORS: readonly PlayerColor[] = CLASSIC_PLAYER_COLORS;
export const SUPPORTED_PLAYER_COUNTS: readonly SupportedPlayerCount[] = [2, 3, 4, 6, 8];
export const VALID_DICE_FACES = [1, 2, 3, 4, 5, 6] as const;
export type ValidDiceValue = (typeof VALID_DICE_FACES)[number];

export function isSupportedPlayerCount(value: unknown): value is SupportedPlayerCount {
  return value === 2 || value === 3 || value === 4 || value === 6 || value === 8;
}

export function isBoardType(value: unknown): value is BoardType {
  return (
    value === 'classic-square' ||
    value === 'hexagonal-arena' ||
    value === 'octagonal-arena'
  );
}

export function boardTypeForPlayerCount(count: number): BoardType {
  if (count === 6) return 'hexagonal-arena';
  if (count === 8) return 'octagonal-arena';
  return 'classic-square';
}

export function colorsForBoardType(boardType: BoardType): readonly PlayerColor[] {
  if (boardType === 'hexagonal-arena') return HEXAGONAL_PLAYER_COLORS;
  if (boardType === 'octagonal-arena') return OCTAGONAL_PLAYER_COLORS;
  return CLASSIC_PLAYER_COLORS;
}

export interface Player {
  id: number;
  name: string;
  color: PlayerColor;
  type: PlayerType;
  tokens: number[];
  finished: number;
  captured: number;
}

export interface DiceConfiguration {
  name: 'fair' | 'mild' | 'strong' | 'custom';
  advantage: boolean;
  blueGreen: Record<number, number>;
  redYellow: Record<number, number>;
  smartBoost: number;
}

export interface TurnHistoryEntry {
  playerId: number;
  dice: number;
  captures: number;
  timestamp: number;
}
