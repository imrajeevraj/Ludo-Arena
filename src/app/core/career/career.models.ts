import type { RulesetVersion } from '../engine/board-routes';
import type { BoardType, Difficulty, PlayerColor, PlayerType, SupportedPlayerCount } from '../models/game.models';
import type { AdvantagePreset, CareerEdition, CustomDiceConfiguration, SeatMetrics } from '../models/session.models';

export type CareerMode = 'classic' | AdvantagePreset;
export type Opponents = 'local' | Difficulty;
export const AVATARS = ['red', 'green', 'yellow', 'blue'] as const;
export type CareerAvatar = (typeof AVATARS)[number];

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
  avatar?: CareerAvatar;
  xp: number;
  achievements: AchievementId[];
  totals: CareerTotals;
  categories: Record<string, CareerTotals>;
  streak?: { current: number; best: number; partial: boolean };
}

export interface ResultSeat {
  rank: number;
  color: PlayerColor;
  type: PlayerType;
  profileId: string | null;
  captures: number;
  finishes: number;
  events?: SeatMetrics;
  forfeited?: boolean;
  xp: number;
  unlocks: AchievementId[];
}

export interface CompletedMatch {
  id: string;
  completedAt: number;
  edition: CareerEdition;
  ruleset: RulesetVersion;
  boardId?: BoardType;
  boardVersion?: number;
  playerCount?: SupportedPlayerCount;
  mode: CareerMode;
  opponents: Opponents;
  probabilities?: CustomDiceConfiguration;
  rolls: number | null;
  rewardPolicy?: 1;
  hardAiEligible?: boolean;
  completionReason?: 'standard' | 'forfeit' | 'abandoned';
  seats: ResultSeat[];
}

export interface CareerLedger {
  version: 2;
  edition: CareerEdition;
  profiles: CareerProfile[];
  history: CompletedMatch[];
  receipts: string[];
  statisticsResetAt?: number;
  progressionResetAt?: number;
  historyClearedAt?: number;
}

export const MAX_HISTORY = 100;
export const MAX_PROFILES = 12;
export const MAX_RECEIPTS = 20_000;
export const XP_POLICY_VERSION = 1 as const;
export const ACHIEVEMENTS = {
  'first-match': 'First Match',
  'first-victory': 'First Victory',
  'hard-classic': 'Tactical Sweep',
  'capture-ten': 'Capture Ten',
  'reach-level-five': 'Level Five',
  'safe-victory': 'Safe Journey',
  'match-ten': 'Ten Matches',
  'finish-twenty': 'Twenty Tokens Home',
  'win-three': 'Three in a Row',
  'four-human-win': 'Full Table Victory'
} as const;
export type AchievementId = keyof typeof ACHIEVEMENTS;

export function levelFor(xp: number): number {
  const base = Math.floor(Math.sqrt(xp / 100));
  return 1 + base - Number(100 * base ** 2 > xp);
}
