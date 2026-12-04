import type { Player, PlayerColor } from './game.models';

export type RankTierStatus = 'GOLD' | 'SILVER' | 'BRONZE' | 'FINISHER' | 'DEFEATED' | 'FORFEITED';

export interface PlayerRankDescriptor {
  readonly rank: number;
  readonly ordinal: string;
  readonly status: RankTierStatus;
  readonly isDefeated: boolean;
  readonly isForfeited?: boolean;
  readonly isForfeitWin?: boolean;
  readonly iconSrc: string;
  readonly crownSrc: string | null;
  readonly yardLabel: string;
  readonly yardSubLabel: string;
  readonly panelBadge: string;
  readonly announcementHeading: string;
  readonly announcementSub: string;
  readonly ariaDescription: string;
}

export const COLOR_SHAPE_SYMBOL: Readonly<Record<string, string>> = Object.freeze({
  red: '◆',
  green: '▲',
  yellow: '♛',
  blue: '✦',
  purple: '⬢',
  orange: '☀',
  pink: '☾',
  teal: '♆'
});

export function colorSymbolFor(color: PlayerColor | string): string {
  return COLOR_SHAPE_SYMBOL[color] ?? '●';
}

export function formatOrdinal(rank: number): string {
  const n = Math.max(1, Math.trunc(rank));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}TH`;
  switch (n % 10) {
    case 1:
      return `${n}ST`;
    case 2:
      return `${n}ND`;
    case 3:
      return `${n}RD`;
    default:
      return `${n}TH`;
  }
}

/**
 * Computes the authoritative rank emblem and announcement descriptor strictly from
 * persisted `ranking` and `isGameOver`. Never mutates `player.finished` or invents a trophy
 * for the final remaining unfinished participant.
 */
export function resolvePlayerRankDescriptor(
  player: Player | undefined,
  ranking: readonly number[],
  isGameOver: boolean,
  totalPlayers = 4
): PlayerRankDescriptor | null {
  if (!player) return null;
  const idx = ranking.indexOf(player.id);

  if (player.status === 'forfeited') {
    const forfeitRank = idx >= 0 ? idx + 1 : Math.max(2, totalPlayers);
    const ord = formatOrdinal(forfeitRank);
    return {
      rank: forfeitRank,
      ordinal: ord,
      status: 'FORFEITED',
      isDefeated: true,
      isForfeited: true,
      iconSrc: 'assets/effects/rank-defeated.svg',
      crownSrc: null,
      yardLabel: 'FORFEITED',
      yardSubLabel: 'LEFT MATCH',
      panelBadge: 'FORFEITED',
      announcementHeading: 'FORFEITED',
      announcementSub: `${player.name.toUpperCase()} · LEFT MATCH`,
      ariaDescription: `${player.name}, forfeited and left the match`
    };
  }

  if (idx < 0) {
    if (isGameOver && player.finished < 4) {
      const fallbackRank = Math.max(2, totalPlayers);
      const ord = formatOrdinal(fallbackRank);
      return {
        rank: fallbackRank,
        ordinal: ord,
        status: 'DEFEATED',
        isDefeated: true,
        iconSrc: 'assets/effects/rank-defeated.svg',
        crownSrc: null,
        yardLabel: 'DEFEATED',
        yardSubLabel: `FINAL PLACE · ${player.finished} / 4 HOME`,
        panelBadge: 'DEFEATED',
        announcementHeading: 'DEFEATED',
        announcementSub: `${player.name.toUpperCase()} · FINAL PLACE`,
        ariaDescription: `${player.name}, ${ord} place, defeated (${player.finished} of 4 tokens home)`
      };
    }
    return null;
  }

  const rank = idx + 1;
  const ord = formatOrdinal(rank);

  if (player.finished < 4) {
    if (isGameOver && rank < totalPlayers) {
      if (rank === 1) {
        return {
          rank: 1,
          ordinal: '1ST',
          status: 'GOLD',
          isDefeated: false,
          isForfeitWin: true,
          iconSrc: 'assets/effects/rank-gold-trophy.svg',
          crownSrc: 'assets/effects/victory-crown.svg',
          yardLabel: 'WINNER (FORFEIT)',
          yardSubLabel: `${player.finished} / 4 HOME`,
          panelBadge: '🏆 1ST (FORFEIT)',
          announcementHeading: '🏆 VICTORY BY FORFEIT',
          announcementSub: `${player.name.toUpperCase()} WINS!`,
          ariaDescription: `${player.name}, 1st place winner by forfeit`
        };
      }
      return {
        rank,
        ordinal: ord,
        status: rank === 2 ? 'SILVER' : rank === 3 ? 'BRONZE' : 'FINISHER',
        isDefeated: false,
        iconSrc:
          rank === 2
            ? 'assets/effects/rank-silver-medal.svg'
            : rank === 3
              ? 'assets/effects/rank-bronze-medal.svg'
              : 'assets/effects/rank-finisher.svg',
        crownSrc: null,
        yardLabel: `${ord} PLACE`,
        yardSubLabel: `${player.finished} / 4 HOME`,
        panelBadge: `${ord} PLACE`,
        announcementHeading: `${ord} PLACE`,
        announcementSub: player.name.toUpperCase(),
        ariaDescription: `${player.name}, ${ord} place (${player.finished} of 4 tokens home)`
      };
    }
    return {
      rank,
      ordinal: ord,
      status: 'DEFEATED',
      isDefeated: true,
      iconSrc: 'assets/effects/rank-defeated.svg',
      crownSrc: null,
      yardLabel: 'DEFEATED',
      yardSubLabel: `FINAL PLACE · ${player.finished} / 4 HOME`,
      panelBadge: 'DEFEATED',
      announcementHeading: 'DEFEATED',
      announcementSub: `${player.name.toUpperCase()} · FINAL PLACE`,
      ariaDescription: `${player.name}, ${ord} place, defeated (${player.finished} of 4 tokens home)`
    };
  }

  if (rank === 1) {
    return {
      rank: 1,
      ordinal: '1ST',
      status: 'GOLD',
      isDefeated: false,
      iconSrc: 'assets/effects/rank-gold-trophy.svg',
      crownSrc: 'assets/effects/victory-crown.svg',
      yardLabel: 'WINNER',
      yardSubLabel: '4 / 4 HOME',
      panelBadge: '🏆 1ST PLACE',
      announcementHeading: '🏆 FIRST PLACE',
      announcementSub: `${player.name.toUpperCase()} WINS!`,
      ariaDescription: `${player.name}, 1st place winner, all 4 tokens home`
    };
  }

  if (rank === 2) {
    return {
      rank: 2,
      ordinal: '2ND',
      status: 'SILVER',
      isDefeated: false,
      iconSrc: 'assets/effects/rank-silver-medal.svg',
      crownSrc: null,
      yardLabel: 'SECOND PLACE',
      yardSubLabel: '4 / 4 HOME',
      panelBadge: '🥈 2ND PLACE',
      announcementHeading: '🥈 SECOND PLACE',
      announcementSub: player.name.toUpperCase(),
      ariaDescription: `${player.name}, 2nd place silver medalist, all 4 tokens home`
    };
  }

  if (rank === 3) {
    return {
      rank: 3,
      ordinal: '3RD',
      status: 'BRONZE',
      isDefeated: false,
      iconSrc: 'assets/effects/rank-bronze-medal.svg',
      crownSrc: null,
      yardLabel: 'THIRD PLACE',
      yardSubLabel: '4 / 4 HOME',
      panelBadge: '🥉 3RD PLACE',
      announcementHeading: '🥉 THIRD PLACE',
      announcementSub: player.name.toUpperCase(),
      ariaDescription: `${player.name}, 3rd place bronze medalist, all 4 tokens home`
    };
  }

  return {
    rank,
    ordinal: ord,
    status: 'FINISHER',
    isDefeated: false,
    iconSrc: 'assets/effects/rank-finisher.svg',
    crownSrc: null,
    yardLabel: 'FINISHED',
    yardSubLabel: '4 / 4 HOME',
    panelBadge: `#${rank} FINISHED`,
    announcementHeading: `${ord} PLACE`,
    announcementSub: `${player.name.toUpperCase()} · FINISHED`,
    ariaDescription: `${player.name}, ${ord} place finisher, all 4 tokens home`
  };
}
