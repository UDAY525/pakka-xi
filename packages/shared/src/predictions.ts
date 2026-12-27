import { z } from 'zod';

export type PredictionScopeType = 'GLOBAL' | 'ROOM';
export type PredictionCategoryCode =
  | 'MATCH_WINNER'
  | 'PLAYER_OF_THE_MATCH'
  | 'HIGHEST_RUN_SCORER'
  | 'HIGHEST_WICKET_TAKER'
  | 'TOSS_WINNER';

export type LeaderboardScopeType = 'GLOBAL' | 'ROOM' | 'FRIENDS' | 'TEAM_FAN';
export type LeaderboardPeriodType = 'ALL_TIME' | 'SEASON' | 'MONTHLY' | 'WEEKLY';

export const POLLING_INTERVALS_SECONDS = {
  FUTURE_FIXTURES: 6 * 3600,
  UPCOMING_MATCH: 15 * 60,
  NEAR_TOSS: 90,
  LIVE_MATCH: 45,
  COMPLETED_PENDING_OFFICIAL: 5 * 60,
} as const;

export const predictionPickItemSchema = z
  .object({
    categoryCode: z.enum([
      'MATCH_WINNER',
      'PLAYER_OF_THE_MATCH',
      'HIGHEST_RUN_SCORER',
      'HIGHEST_WICKET_TAKER',
      'TOSS_WINNER',
    ]),
    selectedTeamId: z.string().uuid().optional().nullable(),
    selectedPlayerId: z.string().uuid().optional().nullable(),
  })
  .refine(
    (v) => Boolean(v.selectedTeamId) || Boolean(v.selectedPlayerId),
    'Either selectedTeamId or selectedPlayerId is required',
  );

export const submitPredictionsSchema = z.object({
  scope: z.enum(['GLOBAL', 'ROOM']).default('GLOBAL'),
  roomId: z.string().uuid().optional().nullable(),
  picks: z.array(predictionPickItemSchema).min(1).max(10),
});

export const copyGlobalPredictionsSchema = z.object({
  roomIds: z.array(z.string().uuid()).min(1).max(25),
});

export const leaderboardQuerySchema = z.object({
  scope: z.enum(['GLOBAL', 'ROOM', 'FRIENDS', 'TEAM_FAN']).default('GLOBAL'),
  scopeId: z.string().optional(),
  period: z.enum(['ALL_TIME', 'SEASON', 'MONTHLY', 'WEEKLY']).default('ALL_TIME'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const simulateMatchStageSchema = z.object({
  action: z.enum([
    'TOSS',
    'PLAYING_XI',
    'START_LIVE',
    'COMPLETE_AND_SETTLE',
    'CORRECT_RESULT',
    'ABANDON',
  ]),
  tossWinnerCode: z.string().optional(),
  tossDecision: z.enum(['BAT', 'BOWL']).optional(),
  winnerTeamCode: z.string().optional(),
  playerOfMatchId: z.string().uuid().optional(),
  isSuperOver: z.boolean().optional(),
});

export type SubmitPredictionsInput = z.infer<typeof submitPredictionsSchema>;
export type CopyGlobalPredictionsInput = z.infer<typeof copyGlobalPredictionsSchema>;
export type LeaderboardQueryInput = z.infer<typeof leaderboardQuerySchema>;
export type SimulateMatchStageInput = z.infer<typeof simulateMatchStageSchema>;

export interface PredictionCategoryDto {
  id: string;
  code: PredictionCategoryCode;
  label: string;
  targetType: 'TEAM' | 'PLAYER';
  defaultPoints: number;
  lockRule: 'PRE_TOSS' | 'PRE_MATCH';
  version: number;
}

export interface MyPredictionDto {
  id: string;
  categoryCode: PredictionCategoryCode;
  categoryLabel: string;
  scope: PredictionScopeType;
  roomId: string | null;
  selectedTeamId: string | null;
  selectedTeamCode: string | null;
  selectedPlayerId: string | null;
  selectedPlayerName: string | null;
  status: 'OPEN' | 'LOCKED' | 'INELIGIBLE' | 'SETTLED' | 'VOID';
  isLocked: boolean;
  isPakkaChallenge: boolean;
  submittedAt: string;
  lockedAt: string | null;
  settlement: {
    outcome: 'CORRECT' | 'INCORRECT' | 'VOID';
    awardedPoints: number;
    revision: number;
  } | null;
}

export interface RevealDistributionOption {
  optionId: string;
  label: string;
  subLabel?: string;
  color?: string;
  count: number;
  percentage: number;
}

export interface RevealCategoryDto {
  categoryCode: PredictionCategoryCode;
  categoryLabel: string;
  lockAtUtc: string;
  isLocked: boolean;
  hidden: boolean;
  totalPicks: number;
  distribution: RevealDistributionOption[];
  picks: Array<{
    userId: string;
    username: string;
    displayName: string;
    favouriteTeamCode: string | null;
    selectionLabel: string;
    selectionId: string;
    isFriend: boolean;
    status: string;
    isPakkaChallenge?: boolean;
    outcome: string | null;
    awardedPoints: number | null;
  }>;
}

export interface LeaderboardComparable {
  userId: string;
  totalPoints: number;
  accuracyPct: number;
  correctPredictions: number;
  correctMvpCount: number;
  earliestLockAtMs: number;
}

/**
 * Deterministic PakkaXI leaderboard tie-breaker ordering:
 * 1. Total points DESC
 * 2. Accuracy % DESC
 * 3. Correct predictions DESC
 * 4. Correct MVP (POTM) picks DESC
 * 5. Earliest lock timestamp ASC (rewarding earlier conviction)
 * 6. Stable userId ASC
 */
export function compareLeaderboardEntries(a: LeaderboardComparable, b: LeaderboardComparable): number {
  if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
  if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
  if (b.correctPredictions !== a.correctPredictions) return b.correctPredictions - a.correctPredictions;
  if (b.correctMvpCount !== a.correctMvpCount) return b.correctMvpCount - a.correctMvpCount;
  if (a.earliestLockAtMs !== b.earliestLockAtMs) return a.earliestLockAtMs - b.earliestLockAtMs;
  return a.userId.localeCompare(b.userId);
}

export interface LeaderboardEntryDto {
  rank: number;
  previousRank: number | null;
  rankDelta: number | null;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  favouriteTeam: {
    code: string;
    primaryColor: string;
  } | null;
  topBadge: {
    name: string;
    rarity: string;
  } | null;
  totalPoints: number;
  accuracyPct: number;
  correctPredictions: number;
  totalPredictions: number;
  winningStreak: number;
  correctMvpCount: number;
}
