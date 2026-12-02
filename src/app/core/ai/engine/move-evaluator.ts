import { boardRoute } from '../../engine/board-routes';
import { VALID_DICE_FACES, ValidDiceValue } from '../../models/game.models';
import {
  DEFAULT_STRATEGIC_WEIGHTS,
  MoveEvaluationWeights
} from '../models/ai-configuration.models';
import { AIStateSnapshot } from '../models/ai.models';
import {
  MoveEvaluationBreakdown,
  TacticalMoveCandidate
} from '../models/move-evaluation.models';
import { BoardAnalyzer, PlayerBoardSummary, getCanonicalCoordinate, isProtectedSafeSquare } from './board-analyzer';
import { ProbabilityAnalyzer } from './probability-analyzer';

/**
 * Multi-factor explainable tactical move evaluation engine (`P03.4`).
 *
 * Computes context-sensitive score contributions for every legal move candidate:
 *   Move score =
 *     matchWinBonus
 *   + finishBonus
 *   + captureBonus
 *   + threatEscapeBonus
 *   + releaseBonus
 *   + safeSquareBonus
 *   + homeLaneEntryBonus
 *   + mobilityBonus
 *   + progressBonus
 *   + tacticalFollowUpBonus
 *   - threatExposurePenalty
 *   - opportunityCostPenalty
 */
export class MoveEvaluator {
  constructor(
    readonly weights: Readonly<MoveEvaluationWeights> = DEFAULT_STRATEGIC_WEIGHTS
  ) {}

  evaluateCandidates(
    snapshot: AIStateSnapshot,
    candidates: readonly TacticalMoveCandidate[],
    probabilityAnalyzer: ProbabilityAnalyzer,
    playerIndex: number = snapshot.currentPlayerIndex
  ): MoveEvaluationBreakdown[] {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    if (candidates.length === 0) return [];

    const playerSummary = BoardAnalyzer.summarizePlayer(snapshot, playerIndex);

    // Pre-scan peer candidates to detect high-value tactical opportunities for opportunity-cost scoring
    let bestPeerCaptureCount = 0;
    let peerCanFinish = false;
    let maxPeerEscapeThreat = 0;
    let peerHasOuterTrackOrReleaseMove = false;

    for (const c of candidates) {
      if (c.captureCount > bestPeerCaptureCount) {
        bestPeerCaptureCount = c.captureCount;
      }
      if (c.finishesToken) {
        peerCanFinish = true;
      }
      const escapeDelta = Math.max(
        0,
        c.threatBefore.turnWeightedCaptureProbability - c.threatAfter.turnWeightedCaptureProbability
      );
      if (escapeDelta > maxPeerEscapeThreat) {
        maxPeerEscapeThreat = escapeDelta;
      }
      if (c.fromPosition < route.homeStart && !c.toOpponentOccupiedSafeSquare) {
        peerHasOuterTrackOrReleaseMove = true;
      }
    }

    return candidates.map(candidate =>
      this.evaluateSingleCandidate(
        snapshot,
        candidate,
        playerSummary,
        probabilityAnalyzer,
        playerIndex,
        {
          bestPeerCaptureCount,
          peerCanFinish,
          maxPeerEscapeThreat,
          peerHasOuterTrackOrReleaseMove
        }
      )
    );
  }

  private evaluateSingleCandidate(
    snapshot: AIStateSnapshot,
    candidate: TacticalMoveCandidate,
    playerSummary: PlayerBoardSummary,
    probabilityAnalyzer: ProbabilityAnalyzer,
    playerIndex: number,
    peerContext: {
      bestPeerCaptureCount: number;
      peerCanFinish: boolean;
      maxPeerEscapeThreat: number;
      peerHasOuterTrackOrReleaseMove: boolean;
    }
  ): MoveEvaluationBreakdown {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const w = this.weights;
    const player = snapshot.players[playerIndex];

    // 1. Match-winning move (terminal priority)
    const matchWinBonus = candidate.isMatchWinningMove ? w.matchWinningMove : 0;

    // 2. Finish a token (+120..+200 scaled by completion urgency)
    const finishBonus = candidate.finishesToken
      ? w.finishToken * (1 + playerSummary.finishedCount * 0.22)
      : 0;

    // 3. Capture opponent token(s): base + opponent progress denied + lead-opponent bonus
    let captureBonus = 0;
    if (candidate.captureCount > 0) {
      for (const target of candidate.capturedTargets) {
        const deniedProgressBonus = (target.position + 1) * w.captureProgressMultiplier;
        const leadBonus = target.isLeadingOpponent
          ? w.captureLeadingOpponentBonus * (1 + target.opponentFinishedCount * 0.35)
          : 0;
        captureBonus += w.captureOpponentBase + deniedProgressBonus + leadBonus;
      }
    }

    // 4. Escape immediate danger: weighted by risk reduction and token progress at stake
    let threatEscapeBonus = 0;
    const beforeRisk = candidate.threatBefore.turnWeightedCaptureProbability;
    const afterRisk = candidate.threatAfter.turnWeightedCaptureProbability;
    if (beforeRisk > 0 && beforeRisk > afterRisk) {
      const riskReduction = beforeRisk - afterRisk;
      const progressFactor = 0.5 + Math.max(0, candidate.fromPosition + 1) / 26;
      threatEscapeBonus = w.escapeImmediateDanger * riskReduction * progressFactor;
    }

    // 5. Release a new token from the yard on a 6: context-sensitive board presence strategy
    let releaseBonus = 0;
    if (candidate.isReleaseMove) {
      const activeOuter = playerSummary.activeCommonPathCount;
      if (activeOuter === 0) {
        // Zero tokens on outer track: top tactical deployment priority
        releaseBonus = w.releaseNewTokenBase + w.releaseEarlyGameBonus;
      } else if (activeOuter === 1) {
        // Deploy second token so bot has choice flexibility and backup against capture
        releaseBonus = w.releaseNewTokenBase + w.releaseEarlyGameBonus * 0.65;
      } else if (activeOuter === 2) {
        releaseBonus = w.releaseNewTokenBase * 0.72;
      } else {
        releaseBonus = w.releaseNewTokenBase * 0.42;
      }
    }

    // 6. Reach protected safe square
    let safeSquareBonus = 0;
    if (candidate.toSafeSquare && !candidate.isReleaseMove) {
      if (candidate.toOpponentOccupiedSafeSquare) {
        // Co-occupying a safe square with an opponent yields 0 captures and places an opponent at distance 0 behind us
        safeSquareBonus = beforeRisk > 0.15 ? w.reachProtectedSquare * 0.35 : 0;
      } else {
        const trackProgressScale = 0.65 + (candidate.toPosition / route.homeStart) * 0.6;
        safeSquareBonus = w.reachProtectedSquare * trackProgressScale;
      }
    }

    // 7. Enter invincible home lane (52..56) from vulnerable common path (0..51)
    let homeLaneEntryBonus = 0;
    if (candidate.entersHomeLane) {
      const savedProgressScale = 1.0 + beforeRisk * 0.55;
      homeLaneEntryBonus = w.enterHomeLane * savedProgressScale;
    }

    // 8. Improve mobility (and avoid wasting rolls creeping inside already-invincible home lane 52..56)
    let mobilityBonus = 0;
    if (candidate.isReleaseMove && playerSummary.activeCommonPathCount < 3) {
      mobilityBonus += w.improveMobility;
    } else if (candidate.fromPosition >= 0 && candidate.toPosition <= (route.homeStart - 1)) {
      // Tokens in 0..51 can be moved by all 6 dice faces next turn
      mobilityBonus += w.improveMobility * 0.45;
    } else if (candidate.entersHomeLane) {
      // Entering home lane at 52..55 leaves 2..5 exact finishing/advancing faces
      const stepsToFinish = route.finish - candidate.toPosition;
      const finishFaceProb =
        stepsToFinish >= 1 && stepsToFinish <= 6
          ? probabilityAnalyzer.getFaceProbability(player.color, stepsToFinish as ValidDiceValue)
          : 0;
      mobilityBonus += w.improveMobility * (0.4 + finishFaceProb * 1.5);
    } else if (candidate.staysInHomeLane && !candidate.finishesToken) {
      // Advancing inside 52..56 reduces valid move faces without adding safety
      if (peerContext.peerHasOuterTrackOrReleaseMove) {
        mobilityBonus -= w.homeLaneOverAdvancePenalty;
      }
    }

    // 9. Advance toward home: step progress + stage progression along the 57-step track
    const baseStepScore = candidate.progressGained * w.advancePerStep;
    const destinationStageScore =
      candidate.toPosition > 0
        ? (candidate.toPosition / route.homeStart) * (w.advancePerStep * 5.2 * w.lateTrackProgressMultiplier)
        : 0;
    const progressBonus = baseStepScore + destinationStageScore;

    // 10. Create useful follow-up opportunity (exact finish setup, offensive hunting, or bonus turn)
    let tacticalFollowUpBonus = 0;
    if (candidate.grantsBonusTurn) {
      tacticalFollowUpBonus += w.followUpOpportunity * 0.75;
    }
    if (candidate.toPosition >= (route.homeStart - 1) && candidate.toPosition < route.finish) {
      const neededFace = (route.finish - candidate.toPosition) as ValidDiceValue;
      const pFinishNext = probabilityAnalyzer.getFaceProbability(player.color, neededFace);
      tacticalFollowUpBonus += w.followUpOpportunity * (0.6 + pFinishNext * 2.2);
    } else if (candidate.toPosition >= 0 && candidate.toPosition < (route.homeStart - 1)) {
      const offensiveHuntProb = this.computeOffensiveHuntProbability(
        snapshot,
        playerIndex,
        candidate.toPosition,
        probabilityAnalyzer
      );
      tacticalFollowUpBonus += w.followUpOpportunity * offensiveHuntProb * 1.1;
    }

    // 11. Threat exposure penalty: progress-weighted risk at destination + vacating safe square + unsafe stacking
    let threatExposurePenalty = 0;
    if (afterRisk > 0) {
      const progressAtStakeScale = 0.55 + (candidate.toPosition + 1) / 24;
      threatExposurePenalty += w.captureExposurePenalty * afterRisk * progressAtStakeScale;
      if (candidate.fromSafeSquare) {
        threatExposurePenalty += w.vacateSafeIntoDangerPenalty * afterRisk;
      }
    }
    if (
      candidate.friendlyStackCountAtDestination > 0 &&
      !candidate.toSafeSquare &&
      candidate.toPosition >= 0 &&
      candidate.toPosition < route.homeStart
    ) {
      threatExposurePenalty +=
        w.friendlyStackExposurePenalty *
        candidate.friendlyStackCountAtDestination *
        (0.4 + afterRisk);
    }

    // 12. Strategic opportunity cost penalty (wasting a clear capture, finish, or critical escape)
    let opportunityCostPenalty = 0;
    const missedCapture =
      peerContext.bestPeerCaptureCount > 0 &&
      candidate.captureCount === 0 &&
      !candidate.isMatchWinningMove &&
      !candidate.finishesToken;
    const missedFinish =
      peerContext.peerCanFinish && !candidate.finishesToken && candidate.captureCount === 0;
    const missedCriticalEscape =
      peerContext.maxPeerEscapeThreat >= 0.30 &&
      threatEscapeBonus === 0 &&
      !candidate.finishesToken &&
      candidate.captureCount === 0;

    if (missedCapture) {
      opportunityCostPenalty += w.wasteTacticalOpportunityPenalty;
    } else if (missedFinish) {
      opportunityCostPenalty += w.wasteTacticalOpportunityPenalty * 0.85;
    } else if (missedCriticalEscape) {
      opportunityCostPenalty += w.wasteTacticalOpportunityPenalty * 0.65;
    }

    const immediateScore =
      matchWinBonus +
      finishBonus +
      captureBonus +
      threatEscapeBonus +
      releaseBonus +
      safeSquareBonus +
      homeLaneEntryBonus +
      mobilityBonus +
      progressBonus +
      tacticalFollowUpBonus -
      threatExposurePenalty -
      opportunityCostPenalty;

    return Object.freeze({
      tokenIndex: candidate.tokenIndex,
      fromPosition: candidate.fromPosition,
      toPosition: candidate.toPosition,
      totalScore: immediateScore,
      immediateScore,
      lookaheadScore: 0,
      components: Object.freeze({
        matchWinBonus,
        finishBonus,
        captureBonus,
        threatEscapeBonus,
        releaseBonus,
        safeSquareBonus,
        homeLaneEntryBonus,
        mobilityBonus,
        progressBonus,
        tacticalFollowUpBonus,
        threatExposurePenalty,
        opportunityCostPenalty
      })
    });
  }

  /**
   * Computes the probability that a token placed at `fromPos` (`0..50`) can legally capture
   * at least one unprotected opponent token on the player's next roll (`1..6`).
   */
  private computeOffensiveHuntProbability(
    snapshot: AIStateSnapshot,
    playerIndex: number,
    fromPos: number,
    probabilityAnalyzer: ProbabilityAnalyzer
  ): number {
    const route = boardRoute(snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
    const player = snapshot.players[playerIndex];
    const huntFaces: ValidDiceValue[] = [];

    for (const face of VALID_DICE_FACES) {
      const targetPos = fromPos + face;
      if (targetPos >= route.homeStart || isProtectedSafeSquare(player.color, targetPos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion)) {
        continue;
      }
      const targetCoord = getCanonicalCoordinate(player.color, targetPos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
      if (!targetCoord) continue;
      const [tr, tc] = targetCoord;

      let hasPrey = false;
      for (const opp of snapshot.players) {
        if (opp.id === player.id) continue;
        for (let t = 0; t < 4; t++) {
          const oppPos = opp.tokens[t];
          if (oppPos < 0 || oppPos >= route.homeStart) continue;
          const oppCoord = getCanonicalCoordinate(opp.color, oppPos, snapshot.ruleset, snapshot.boardId, snapshot.boardVersion);
          if (oppCoord && oppCoord[0] === tr && oppCoord[1] === tc) {
            hasPrey = true;
            break;
          }
        }
        if (hasPrey) break;
      }
      if (hasPrey) {
        huntFaces.push(face);
      }
    }

    return probabilityAnalyzer.getUnionProbability(player.color, huntFaces);
  }
}
