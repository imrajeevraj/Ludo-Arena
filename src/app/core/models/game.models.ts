export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';
export type GameMode = 'classic' | 'advantage';
export type PlayerType = 'human' | 'computer';
export type Difficulty = 'easy' | 'medium' | 'hard';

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
