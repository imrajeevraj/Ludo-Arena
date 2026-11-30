import type { RulesetVersion } from '../engine/board-routes';
import type { Difficulty, PlayerColor, PlayerType } from '../models/game.models';
import type { AdvantagePreset, CareerEdition, CustomDiceConfiguration, SeatMetrics } from '../models/session.models';

export type CareerMode = 'classic' | AdvantagePreset;
export type Opponents = 'local' | Difficulty;
export type AchievementId = 'first-match' | 'first-victory' | 'hard-classic' | 'capture-ten' | 'reach-level-five' | 'safe-victory';

export interface CareerTotals {
  matches: number;
  wins: number;
  ranks: number[];
  captures: number;
  finishes: number;
  trackedMatches: number;
  events: SeatMetrics;
  fastestWinRolls: number | null;
}

export interface CareerProfile {
  id: string;
  name: string;
  createdAt: number;
  xp: number;
  achievements: AchievementId[];
  totals: CareerTotals;
  categories: Record<string, CareerTotals>;
}

export interface ResultSeat {
  rank: number;
  color: PlayerColor;
  type: PlayerType;
  profileId: string | null;
  captures: number;
  finishes: number;
  events?: SeatMetrics;
  xp: number;
  unlocks: AchievementId[];
}

export interface CompletedMatch {
  id: string;
  completedAt: number;
  edition: CareerEdition;
  ruleset: RulesetVersion;
  mode: CareerMode;
  opponents: Opponents;
  probabilities?: CustomDiceConfiguration;
  rolls: number | null;
  seats: ResultSeat[];
}

export interface CareerLedger {
  version: 2;
  edition: CareerEdition;
  profiles: CareerProfile[];
  history: CompletedMatch[];
  receipts: string[];
}

export const MAX_HISTORY = 100;
export const MAX_PROFILES = 12;
export const MAX_RECEIPTS = 20_000;
export const ACHIEVEMENTS: Readonly<Record<AchievementId, string>> = {
  'first-match': 'First Match',
  'first-victory': 'First Victory',
  'hard-classic': 'Tactical Sweep',
  'capture-ten': 'Capture Ten',
  'reach-level-five': 'Level Five',
  'safe-victory': 'Safe Journey'
};

export function levelFor(xp: number): number {
  return 1 + Math.floor(Math.sqrt(xp / 100));
}
