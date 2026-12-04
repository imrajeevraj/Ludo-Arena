import { boardRoute } from '../../engine/board-routes';
import {
  DiceConfiguration,
  PlayerColor,
  VALID_DICE_FACES,
  ValidDiceValue
} from '../../models/game.models';
import {
  DEFAULT_THREAT_THRESHOLDS,
  ThreatClassificationThresholds
} from '../models/ai-configuration.models';
import { AIPlayerSnapshot, AIStateSnapshot } from '../models/ai.models';
import {
  OpponentThreatDetail,
  PositionThreatAssessment,
  TacticalCaptureTarget,
  ThreatLevel
} from '../models/move-evaluation.models';
import { getCanonicalCoordinate, isProtectedSafeSquare } from './board-analyzer';
import { ProbabilityAnalyzer } from './probability-analyzer';

/**
 * Probability-aware threat prediction engine (`P03.5`).
 *
 * Computes exact single-roll capture availability (union of unique capturing dice faces per opponent),
 * compound bonus-turn (`6` + follow-up) reach probability, turn-order exposure weighting,
 * and expected progress loss at stake.
 */
export class ThreatAnalyzer {
  readonly probabilityAnalyzer: ProbabilityAnalyzer;
  readonly thresholds: Readonly<ThreatClassificationThresholds>;

  constructor(
    diceConfig?: Readonly<DiceConfiguration>,
    thresholds: Readonly<ThreatClassificationThresholds> = DEFAULT_THREAT_THRESHOLDS
  ) {
    this.probabilityAnalyzer = new ProbabilityAnalyzer(diceConfig);
    this.thresholds = thresholds;
  }

  /**
   * Classifies a direct capture availability probability into `SAFE | LOW_RISK | MODERATE_RISK | HIGH_RISK`.
   */
  classifyThreatLevel(
    directProbability: number,
    compoundProbability = 0
  ): ThreatLevel {
    if (directProbability <= 0 && compoundProbability <= 0) {
      return 'SAFE';
    }
    const effective = Math.max(directProbability, compoundProbability * 0.65);
    if (effective <= 0) {
      return 'SAFE';
    }
    if (effective <= this.thresholds.lowRiskMax + 1e-9) {
      return 'LOW_RISK';
    }
    if (effective <= this.thresholds.moderateRiskMax + 1e-9) {
      return 'MODERATE_RISK';
    }
    return 'HIGH_RISK';
  }

  /**
   * Evaluates capture risk for `playerIndex` at `position` (`-1..57`) on the given `snapshot`.
   */
  assessPositionThreat(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    position: number
  ): PositionThreatAssessment {
    const player = snapshot.players[playerIndex];
    const color = player.color;
    return this.computeCoordinateThreat(
      snapshot,
      playerIndex,
      color,
      position,
      snapshot.players
    );
  }

  /**
   * Evaluates capture risk at `toPosition` AFTER `tokenIndex` moves to `toPosition`
   * and any `capturedTargets` are returned to their yards (`-1`).
   */
  assessPostMoveThreat(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    _tokenIndex: number,
    toPosition: number,
    capturedTargets: readonly TacticalCaptureTarget[]
  ): PositionThreatAssessment {
    const player = snapshot.players[playerIndex];
    if (capturedTargets.length === 0) {
      return this.computeCoordinateThreat(
        snapshot,
        playerIndex,
        player.color,
        toPosition,
        snapshot.players
      );
    }

    // Build post-capture opponent view without mutating snapshot
    const adjustedPlayers: AIPlayerSnapshot[] = snapshot.players.map(p => {
      const hitTokens = capturedTargets.filter(c => c.playerId === p.id);
      if (hitTokens.length === 0) return p;
      const nextTokens: [number, number, number, number] = [
        p.tokens[0],
        p.tokens[1],
        p.tokens[2],
        p.tokens[3]
      ];
      for (const hit of hitTokens) {
        nextTokens[hit.tokenIndex] = -1;
      }
      return {
        ...p,
        tokens: Object.freeze(nextTokens)
      };
    });

    return this.computeCoordinateThreat(
      snapshot,
      playerIndex,
      player.color,
      toPosition,
      adjustedPlayers
    );
  }

  private computeCoordinateThreat(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    color: PlayerColor,
    position: number,
    playersView: readonly AIPlayerSnapshot[]
  ): PositionThreatAssessment {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const isYard = position < 0;
    const isFinished = position === route.finish;
    const isHomeLane = position >= route.homeStart && position < route.finish;
    const coordinate = position >= 0 ? getCanonicalCoordinate(color, position, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion) : null;
    const isProtectedSquare = position >= 0 && position < route.homeStart && isProtectedSafeSquare(color, position, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);

    // Tokens in yard, home lane (52..56), finished (57), or on protected SAFE_SQUARES have 0 capture risk
    if (isYard || isFinished || isHomeLane || isProtectedSquare || !coordinate) {
      return Object.freeze({
        color,
        position,
        coordinate,
        isProtectedSquare,
        isHomeLane,
        isYard,
        isFinished,
        directAvailabilityProbability: 0,
        turnWeightedCaptureProbability: 0,
        compoundBonusCaptureProbability: 0,
        expectedProgressLoss: 0,
        threatLevel: 'SAFE',
        threateningOpponents: Object.freeze([])
      });
    }

    const [targetRow, targetCol] = coordinate;
    const playerCount = playersView.length;
    const player = playersView[playerIndex];
    const threateningOpponents: OpponentThreatDetail[] = [];

    let survivalDirect = 1.0;
    let survivalTurnWeighted = 1.0;
    let survivalCompound = 1.0;

    for (let offset = 1; offset < playerCount; offset++) {
      const oppIdx = (playerIndex + offset) % playerCount;
      const opponent = playersView[oppIdx];
      if (
        !opponent ||
        opponent.id === player.id ||
        opponent.status === 'forfeited' ||
        opponent.finished >= 4 ||
        snapshot.ranking.includes(opponent.id)
      ) {
        continue;
      }

      // 1. Identify the union of DISTINCT dice faces (1..6) that allow opponent to legally capture at [targetRow, targetCol]
      const uniqueFaces: ValidDiceValue[] = [];
      let faceBitmask = 0;

      for (const face of VALID_DICE_FACES) {
        for (let t = 0; t < 4; t++) {
          const oppPos = opponent.tokens[t];
          if (oppPos < 0 || oppPos >= route.homeStart) continue;
          const oppNext = oppPos + face;
          if (oppNext >= route.homeStart) continue;
          const oppDest = getCanonicalCoordinate(opponent.color, oppNext, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
          if (oppDest && oppDest[0] === targetRow && oppDest[1] === targetCol) {
            const bit = 1 << face;
            if ((faceBitmask & bit) === 0) {
              faceBitmask |= bit;
              uniqueFaces.push(face);
            }
            break; // Face already recorded for this opponent — never double-count across multiple tokens!
          }
        }
      }

      const directProb = this.probabilityAnalyzer.getUnionProbability(
        opponent.color,
        uniqueFaces
      );

      // 2. Evaluate 2-step bonus-roll threat (roll 6 -> bonus roll d2 in 1..6) when opponent is 7..12 steps behind
      let bonusFacesBitmask = 0;
      const bonusSecondFaces: ValidDiceValue[] = [];
      if (snapshot.maxConsecutiveSixes === 0 || snapshot.maxConsecutiveSixes >= 2) {
        for (let t = 0; t < 4; t++) {
          const oppPos = opponent.tokens[t];
          if (oppPos < 0 || oppPos + 6 >= route.homeStart) continue;
          const intermediatePos = oppPos + 6;
          for (const d2 of VALID_DICE_FACES) {
            if (d2 === 6 && snapshot.maxConsecutiveSixes === 2) continue;
            const oppNext2 = intermediatePos + d2;
            if (oppNext2 >= route.homeStart) continue;
            const oppDest2 = getCanonicalCoordinate(opponent.color, oppNext2, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
            if (oppDest2 && oppDest2[0] === targetRow && oppDest2[1] === targetCol) {
              const bit = 1 << d2;
              if ((bonusFacesBitmask & bit) === 0) {
                bonusFacesBitmask |= bit;
                bonusSecondFaces.push(d2);
              }
            }
          }
        }
      }

      const pSix = this.probabilityAnalyzer.getFaceProbability(opponent.color, 6);
      const pSecondUnion = this.probabilityAnalyzer.getUnionProbability(
        opponent.color,
        bonusSecondFaces
      );
      const bonusRollProb = pSix * pSecondUnion;

      if (directProb > 0 || bonusRollProb > 0) {
        // Turn-order discount: opponent acting next (offset === 1) has full weight 1.0;
        // later opponents in 3P/4P are slightly discounted for intervening board dynamics.
        const turnOrderWeight = offset === 1 ? 1.0 : offset === 2 ? 0.92 : 0.85;
        // Selection likelihood: tactical/human players strongly prefer legal captures (~0.95)
        const activeOppTokens = opponent.tokens.filter(pos => pos >= 0 && pos < route.finish).length;
        const selectionLikelihood = activeOppTokens <= 1 ? 1.0 : 0.94;

        const combinedOpponentCapture = Math.min(1, directProb + (1 - directProb) * bonusRollProb * 0.75);
        const effectiveThreatProbability =
          combinedOpponentCapture * turnOrderWeight * selectionLikelihood;

        threateningOpponents.push(
          Object.freeze({
            opponentId: opponent.id,
            opponentColor: opponent.color,
            turnDistance: offset,
            uniqueCapturingFaces: Object.freeze(uniqueFaces),
            directCaptureProbability: directProb,
            bonusRollCaptureProbability: bonusRollProb,
            selectionLikelihood,
            effectiveThreatProbability
          })
        );

        survivalDirect *= 1 - directProb;
        survivalTurnWeighted *= 1 - effectiveThreatProbability;
        survivalCompound *= 1 - combinedOpponentCapture;
      }
    }

    const directAvailabilityProbability = Math.min(1, Math.max(0, 1 - survivalDirect));
    const turnWeightedCaptureProbability = Math.min(1, Math.max(0, 1 - survivalTurnWeighted));
    const compoundBonusCaptureProbability = Math.min(1, Math.max(0, 1 - survivalCompound));
    const progressAtStake = position + 1;
    const expectedProgressLoss = progressAtStake * turnWeightedCaptureProbability;
    const threatLevel = this.classifyThreatLevel(
      directAvailabilityProbability,
      compoundBonusCaptureProbability
    );

    return Object.freeze({
      color,
      position,
      coordinate,
      isProtectedSquare,
      isHomeLane,
      isYard,
      isFinished,
      directAvailabilityProbability,
      turnWeightedCaptureProbability,
      compoundBonusCaptureProbability,
      expectedProgressLoss,
      threatLevel,
      threateningOpponents: Object.freeze(threateningOpponents)
    });
  }
}
