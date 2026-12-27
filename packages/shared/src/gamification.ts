import { z } from 'zod';
import type { AchievementRarity } from './constants';

export const showcaseCardsSchema = z.object({
  achievementIds: z.array(z.string().uuid()).max(4),
});

export const shareRivalrySchema = z.object({
  roomId: z.string().uuid().optional().nullable(),
  message: z.string().trim().max(240).optional(),
});

export type ShowcaseCardsInput = z.infer<typeof showcaseCardsSchema>;
export type ShareRivalryInput = z.infer<typeof shareRivalrySchema>;

export interface PakkaChallengeStatusDto {
  seasonId: string;
  weekKey: string;
  weeklyAllowance: number;
  usedThisWeek: number;
  remainingThisWeek: number;
  activeChallenge: {
    id: string;
    predictionId: string;
    matchId: string;
    matchTitle: string;
    selectedTeamCode: string | null;
    status: 'USED' | 'WON' | 'LOST' | 'REFUNDED';
  } | null;
  history: Array<{
    id: string;
    weekKey: string;
    matchId: string;
    matchTitle: string;
    selectedTeamCode: string | null;
    status: 'USED' | 'WON' | 'LOST' | 'REFUNDED';
    createdAt: string;
  }>;
}

export type RivalryTitle =
  | 'Arch Rival'
  | 'Cricket Nemesis'
  | 'Prediction Destroyer'
  | 'Comeback King'
  | 'Ultimate Jinx'
  | 'Fresh Matchup';

export function computeRivalryTitle(params: {
  matchesTogether: number;
  myWins: number;
  opponentWins: number;
  pointsDiff: number;
  currentStreak: number;
  streakIsMine: boolean;
}): RivalryTitle {
  if (params.matchesTogether === 0) return 'Fresh Matchup';
  if (params.pointsDiff >= 25 || (params.myWins >= 3 && params.opponentWins === 0)) {
    return 'Prediction Destroyer';
  }
  if (params.pointsDiff <= -25 || (params.opponentWins >= 3 && params.myWins === 0)) {
    return 'Cricket Nemesis';
  }
  if (params.currentStreak >= 2 && params.streakIsMine && params.myWins <= params.opponentWins) {
    return 'Comeback King';
  }
  if (params.myWins < params.opponentWins && params.matchesTogether >= 2) {
    return 'Ultimate Jinx';
  }
  return 'Arch Rival';
}

export interface RivalryComparisonDto {
  opponent: {
    id: string;
    username: string;
    displayName: string;
    favouriteTeamCode: string | null;
    favouriteTeamColor: string | null;
  };
  roomId: string | null;
  title: RivalryTitle;
  matchesTogether: number;
  disagreements: number;
  myWins: number;
  opponentWins: number;
  ties: number;
  myPoints: number;
  opponentPoints: number;
  pointsDiff: number;
  myAccuracyPct: number;
  opponentAccuracyPct: number;
  currentStreak: number;
  streakLeaderUsername: string | null;
  recentMatches: Array<{
    matchId: string;
    matchNumber: number;
    title: string;
    myPick: string | null;
    opponentPick: string | null;
    myPoints: number;
    opponentPoints: number;
    winner: 'ME' | 'OPPONENT' | 'TIE';
  }>;
}

export interface AchievementCollectionItemDto {
  id: string;
  code: string;
  name: string;
  description: string;
  rarity: AchievementRarity;
  artworkKey: string;
  targetValue: number;
  currentValue: number;
  unlocked: boolean;
  unlockedAt: string | null;
  isShowcased: boolean;
}

export interface SeasonWrappedDto {
  seasonId: string;
  seasonName: string;
  year: number;
  funTitle: string;
  generatedAt: string;
  stats: {
    totalPredictions: number;
    correctPredictions: number;
    accuracyPct: number;
    totalPoints: number;
    globalRank: number | null;
    totalPlayers: number;
    bestStreak: number;
    favouriteTeamCode: string | null;
    favouriteTeamName: string | null;
    favouriteTeamPicks: number;
    favouriteTeamWinRate: number;
    bestCategory: { code: string; label: string; accuracyPct: number; correct: number } | null;
    biggestRivalry: {
      username: string;
      displayName: string;
      matchesTogether: number;
      title: RivalryTitle;
    } | null;
    pakka: {
      used: number;
      won: number;
      lost: number;
      refunded: number;
    };
  };
  earnedCards: Array<{
    id: string;
    code: string;
    name: string;
    rarity: AchievementRarity;
    unlockedAt: string;
  }>;
  previousSeasonComparison: {
    seasonName: string;
    pointsDelta: number;
    accuracyDelta: number;
  } | null;
}
