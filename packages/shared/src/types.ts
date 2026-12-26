import type { AchievementRarity, MatchStatus, RoomRole, RoomVisibility } from './constants';

export interface AuthUserDto {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  coverImageUrl: string | null;
  bio: string | null;
  isPrivate: boolean;
  onboardingComplete: boolean;
  favouriteTeam: TeamSummaryDto | null;
}

export interface TeamSummaryDto {
  id: string;
  code: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  city: string;
}

export interface UserProfileStatsDto {
  totalPredictions: number;
  correctPredictions: number;
  accuracyPct: number;
  totalPoints: number;
  currentStreak: number;
  longestStreak: number;
  globalRank: number | null;
  followersCount: number;
  followingCount: number;
}

export interface RoomSummaryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  visibility: RoomVisibility;
  requiresApproval: boolean;
  inviteCode?: string;
  memberCount: number;
  myRole?: RoomRole | null;
  isMember: boolean;
  isArchived: boolean;
  owner: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  createdAt: string;
}

export interface MatchSummaryDto {
  id: string;
  matchNumber: number;
  title: string;
  status: MatchStatus;
  startTimeUtc: string;
  tossTimeUtc: string;
  lockAtUtc: string;
  venue: {
    name: string;
    city: string;
  };
  homeTeam: TeamSummaryDto;
  awayTeam: TeamSummaryDto;
  tossWinnerCode: string | null;
  tossDecision: string | null;
  homeScoreText: string | null;
  awayScoreText: string | null;
  resultSummary: string | null;
  winnerTeamCode: string | null;
  dataSource: string;
  lastSyncedAt: string | null;
  playingXiConfirmed: boolean;
}

export interface AchievementCardDto {
  id: string;
  code: string;
  name: string;
  description: string;
  rarity: AchievementRarity;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp: string;
  path: string;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}
