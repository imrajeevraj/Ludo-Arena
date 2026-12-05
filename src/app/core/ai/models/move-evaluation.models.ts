import { PlayerColor, ValidDiceValue } from '../../models/game.models';

/**
 * Probability-backed threat classification labels (P03.5).
 */
export type ThreatLevel = 'SAFE' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK';

/**
 * Per-opponent threat breakdown for a specific board square (P03.5).
 */
export interface OpponentThreatDetail {
  readonly opponentId: number;
  readonly opponentColor: PlayerColor;
  readonly turnDistance: number;
  readonly uniqueCapturingFaces: readonly ValidDiceValue[];
  readonly directCaptureProbability: number;
  readonly bonusRollCaptureProbability: number;
  readonly selectionLikelihood: number;
  readonly effectiveThreatProbability: number;
}

/**
 * Aggregate threat assessment for a token at a logical position (P03.5).
 */
export interface PositionThreatAssessment {
  readonly color: PlayerColor;
  readonly position: number;
  readonly coordinate: readonly [number, number] | null;
  readonly isProtectedSquare: boolean;
  readonly isHomeLane: boolean;
  readonly isYard: boolean;
  readonly isFinished: boolean;
  readonly directAvailabilityProbability: number;
  readonly turnWeightedCaptureProbability: number;
  readonly compoundBonusCaptureProbability: number;
  readonly expectedProgressLoss: number;
  readonly threatLevel: ThreatLevel;
  readonly threateningOpponents: readonly OpponentThreatDetail[];
}

/**
 * Captured opponent token preview with tactical progress metadata (P03.3, P03.4).
 */
export interface TacticalCaptureTarget {
  readonly playerId: number;
  readonly tokenIndex: number;
  readonly color: PlayerColor;
  readonly position: number;
  readonly coordinate: readonly [number, number];
  readonly isLeadingOpponent: boolean;
  readonly opponentFinishedCount: number;
}

/**
 * Candidate legal move enriched with full positional and tactical geometry (P03.3).
 */
export interface TacticalMoveCandidate {
  readonly tokenIndex: number;
  readonly playerColor: PlayerColor;
  readonly dice: ValidDiceValue;
  readonly fromPosition: number;
  readonly toPosition: number;
  readonly fromCoordinate: readonly [number, number] | null;
  readonly toCoordinate: readonly [number, number];
  readonly progressGained: number;
  readonly isReleaseMove: boolean;
  readonly fromSafeSquare: boolean;
  readonly toSafeSquare: boolean;
  readonly toOpponentOccupiedSafeSquare: boolean;
  readonly entersHomeLane: boolean;
  readonly staysInHomeLane: boolean;
  readonly finishesToken: boolean;
  readonly isMatchWinningMove: boolean;
  readonly capturedTargets: readonly TacticalCaptureTarget[];
  readonly captureCount: number;
  readonly grantsBonusTurn: boolean;
  readonly friendlyStackCountAtDestination: number;
  readonly threatBefore: PositionThreatAssessment;
  readonly threatAfter: PositionThreatAssessment;
}

/**
 * Explainable multi-factor score contribution breakdown for a candidate move (P03.4).
 */
export interface MoveEvaluationBreakdown {
  readonly tokenIndex: number;
  readonly fromPosition: number;
  readonly toPosition: number;
  readonly totalScore: number;
  readonly immediateScore: number;
  readonly lookaheadScore: number;
  readonly components: {
    readonly matchWinBonus: number;
    readonly finishBonus: number;
    readonly captureBonus: number;
    readonly threatEscapeBonus: number;
    readonly releaseBonus: number;
    readonly safeSquareBonus: number;
    readonly homeLaneEntryBonus: number;
    readonly mobilityBonus: number;
    readonly progressBonus: number;
    readonly tacticalFollowUpBonus: number;
    readonly threatExposurePenalty: number;
    readonly opportunityCostPenalty: number;
  };
}
