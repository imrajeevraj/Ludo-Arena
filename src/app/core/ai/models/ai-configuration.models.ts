import { AIDifficulty } from './ai.models';

export interface MoveEvaluationWeights {
  readonly matchWinningMove: number;
  readonly finishToken: number;
  readonly captureOpponentBase: number;
  readonly captureProgressMultiplier: number;
  readonly captureLeadingOpponentBonus: number;
  readonly escapeImmediateDanger: number;
  readonly releaseNewTokenBase: number;
  readonly releaseEarlyGameBonus: number;
  readonly reachProtectedSquare: number;
  readonly enterHomeLane: number;
  readonly improveMobility: number;
  readonly advancePerStep: number;
  readonly lateTrackProgressMultiplier: number;
  readonly followUpOpportunity: number;
  readonly captureExposurePenalty: number;
  readonly vacateSafeIntoDangerPenalty: number;
  readonly homeLaneOverAdvancePenalty: number;
  readonly friendlyStackExposurePenalty: number;
  readonly wasteTacticalOpportunityPenalty: number;
}

export interface AISearchBudget {
  readonly maxTimeMs: number;
  readonly maxSimulatedNodes: number;
  readonly maxDepthPly: number;
  readonly maxRolloutsPerCandidate: number;
  readonly rolloutHorizonTurns: number;
}

export type SimulatedOpponentPolicy = 'random' | 'legacy_heuristic' | 'tactical' | 'threat_aware';

export interface ThreatClassificationThresholds {
  readonly lowRiskMax: number;
  readonly moderateRiskMax: number;
}

export const DEFAULT_THREAT_THRESHOLDS: Readonly<ThreatClassificationThresholds> = Object.freeze({
  lowRiskMax: 0.17,
  moderateRiskMax: 0.34
});

/**
 * Expected-value optimal strategic weights for Expert AI (P03.4, P03.7).
 */
export const DEFAULT_STRATEGIC_WEIGHTS: Readonly<MoveEvaluationWeights> = Object.freeze({
  matchWinningMove: 5000,
  finishToken: 155,
  captureOpponentBase: 95,
  captureProgressMultiplier: 1.55,
  captureLeadingOpponentBonus: 25,
  escapeImmediateDanger: 42,
  releaseNewTokenBase: 36,
  releaseEarlyGameBonus: 28,
  reachProtectedSquare: 24,
  enterHomeLane: 58,
  improveMobility: 12,
  advancePerStep: 2.9,
  lateTrackProgressMultiplier: 1.05,
  followUpOpportunity: 14,
  captureExposurePenalty: 28,
  vacateSafeIntoDangerPenalty: 10,
  homeLaneOverAdvancePenalty: 18,
  friendlyStackExposurePenalty: 6,
  wasteTacticalOpportunityPenalty: 18
});

/**
 * Calibrated defensive-tactical weights for Hard difficulty (P03.6):
 * Strong threat prediction, safe-square shelter, and capture awareness that decisively beats
 * Medium and Original Hard, while slightly over-weighting defensive shelter relative to Expert.
 */
export const HARD_STRATEGIC_WEIGHTS: Readonly<MoveEvaluationWeights> = Object.freeze({
  matchWinningMove: 4500,
  finishToken: 145,
  captureOpponentBase: 88,
  captureProgressMultiplier: 1.45,
  captureLeadingOpponentBonus: 20,
  escapeImmediateDanger: 95,
  releaseNewTokenBase: 68,
  releaseEarlyGameBonus: 46,
  reachProtectedSquare: 38,
  enterHomeLane: 78,
  improveMobility: 18,
  advancePerStep: 2.8,
  lateTrackProgressMultiplier: 1.45,
  followUpOpportunity: 18,
  captureExposurePenalty: 92,
  vacateSafeIntoDangerPenalty: 42,
  homeLaneOverAdvancePenalty: 16,
  friendlyStackExposurePenalty: 14,
  wasteTacticalOpportunityPenalty: 24
});

/**
 * Calibrated tactical weights for Medium difficulty (P03.6).
 */
export const MEDIUM_TACTICAL_WEIGHTS: Readonly<MoveEvaluationWeights> = Object.freeze({
  matchWinningMove: 2500,
  finishToken: 115,
  captureOpponentBase: 50,
  captureProgressMultiplier: 0.2,
  captureLeadingOpponentBonus: 0,
  escapeImmediateDanger: 10,
  releaseNewTokenBase: 14,
  releaseEarlyGameBonus: 8,
  reachProtectedSquare: 12,
  enterHomeLane: 16,
  improveMobility: 4,
  advancePerStep: 2.4,
  lateTrackProgressMultiplier: 0.45,
  followUpOpportunity: 4,
  captureExposurePenalty: 12,
  vacateSafeIntoDangerPenalty: 4,
  homeLaneOverAdvancePenalty: 0,
  friendlyStackExposurePenalty: 0,
  wasteTacticalOpportunityPenalty: 6
});

export const DEFAULT_SEARCH_BUDGETS: Readonly<Record<AIDifficulty, Readonly<AISearchBudget>>> = Object.freeze({
  easy: Object.freeze({
    maxTimeMs: 8,
    maxSimulatedNodes: 16,
    maxDepthPly: 0,
    maxRolloutsPerCandidate: 0,
    rolloutHorizonTurns: 0
  }),
  medium: Object.freeze({
    maxTimeMs: 15,
    maxSimulatedNodes: 32,
    maxDepthPly: 0,
    maxRolloutsPerCandidate: 0,
    rolloutHorizonTurns: 0
  }),
  hard: Object.freeze({
    maxTimeMs: 50,
    maxSimulatedNodes: 256,
    maxDepthPly: 1,
    maxRolloutsPerCandidate: 0,
    rolloutHorizonTurns: 1
  }),
  expert: Object.freeze({
    maxTimeMs: 180,
    maxSimulatedNodes: 512,
    maxDepthPly: 2,
    maxRolloutsPerCandidate: 1,
    rolloutHorizonTurns: 2
  })
});
