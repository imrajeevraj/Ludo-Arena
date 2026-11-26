export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';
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

export const VALID_PLAYER_COLORS: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'];
export const VALID_DICE_FACES = [1, 2, 3, 4, 5, 6] as const;
export type ValidDiceValue = (typeof VALID_DICE_FACES)[number];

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
