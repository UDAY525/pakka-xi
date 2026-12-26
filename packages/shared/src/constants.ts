export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export const DEFAULT_SCORING_RULES = {
  MATCH_WINNER: 10,
  PLAYER_OF_THE_MATCH: 20,
  HIGHEST_RUN_SCORER: 15,
  HIGHEST_WICKET_TAKER: 15,
  TOSS_WINNER: 5,
  WINNER_AND_MVP_BONUS: 5,
} as const;

export const PAKKA_CHALLENGE_DEFAULTS = {
  WEEKLY_ALLOWANCE: 1,
  WIN_MULTIPLIER: 2,
  LOSS_MULTIPLIER: -1,
} as const;

export const IPL_TEAMS = [
  { code: 'CSK', name: 'Chennai Super Kings', shortName: 'CSK', primaryColor: '#FACC15', secondaryColor: '#1E3A8A', city: 'Chennai' },
  { code: 'MI', name: 'Mumbai Indians', shortName: 'MI', primaryColor: '#004BA0', secondaryColor: '#D1AB3E', city: 'Mumbai' },
  { code: 'RCB', name: 'Royal Challengers Bengaluru', shortName: 'RCB', primaryColor: '#DC2626', secondaryColor: '#18181B', city: 'Bengaluru' },
  { code: 'KKR', name: 'Kolkata Knight Riders', shortName: 'KKR', primaryColor: '#6D28D9', secondaryColor: '#F59E0B', city: 'Kolkata' },
  { code: 'SRH', name: 'Sunrisers Hyderabad', shortName: 'SRH', primaryColor: '#F97316', secondaryColor: '#18181B', city: 'Hyderabad' },
  { code: 'RR', name: 'Rajasthan Royals', shortName: 'RR', primaryColor: '#EC4899', secondaryColor: '#1D4ED8', city: 'Jaipur' },
  { code: 'DC', name: 'Delhi Capitals', shortName: 'DC', primaryColor: '#2563EB', secondaryColor: '#EF4444', city: 'New Delhi' },
  { code: 'PBKS', name: 'Punjab Kings', shortName: 'PBKS', primaryColor: '#EF4444', secondaryColor: '#CBD5E1', city: 'Mullanpur' },
  { code: 'GT', name: 'Gujarat Titans', shortName: 'GT', primaryColor: '#334155', secondaryColor: '#C5A059', city: 'Ahmedabad' },
  { code: 'LSG', name: 'Lucknow Super Giants', shortName: 'LSG', primaryColor: '#06B6D4', secondaryColor: '#F97316', city: 'Lucknow' },
] as const;

export const INITIAL_ACHIEVEMENTS = [
  { code: 'ROOKIE_PREDICTOR', name: 'Rookie Predictor', description: 'Submit your very first match prediction.', rarity: 'COMMON', target: 1 },
  { code: 'FIRST_BLOOD', name: 'First Blood', description: 'Land your first correct prediction.', rarity: 'COMMON', target: 1 },
  { code: 'LOYAL_FAN', name: 'Loyal Fan', description: 'Back your favourite IPL team in 10 matches.', rarity: 'RARE', target: 10 },
  { code: 'CRICKET_GURU', name: 'Cricket Guru', description: 'Maintain 75% accuracy across 20+ settled winner picks.', rarity: 'EPIC', target: 20 },
  { code: 'MVP_HUNTER', name: 'MVP Hunter', description: 'Correctly call 5 Players of the Match.', rarity: 'EPIC', target: 5 },
  { code: 'HAT_TRICK_HERO', name: 'Hat-Trick Hero', description: 'Nail 3 consecutive correct match winner predictions.', rarity: 'RARE', target: 3 },
  { code: 'UNSTOPPABLE', name: 'Unstoppable', description: 'Reach 10 consecutive correct match winner predictions.', rarity: 'LEGENDARY', target: 10 },
  { code: 'JINX_MASTER', name: 'Jinx Master', description: 'Endure 5 consecutive incorrect winner predictions.', rarity: 'RARE', target: 5 },
  { code: 'DELULU_FAN', name: 'Delulu Fan', description: 'Back your favourite team 5 times and lose all 5.', rarity: 'RARE', target: 5 },
  { code: 'SCRIPT_WRITER', name: 'Script Writer', description: 'Call winner, MVP, top scorer & top wicket-taker in one match.', rarity: 'LEGENDARY', target: 1 },
  { code: 'PAKKA_LEGEND', name: 'Pakka Legend', description: 'Win 5 Pakka Challenges.', rarity: 'LEGENDARY', target: 5 },
  { code: 'COMEBACK_KING', name: 'Comeback King', description: 'Climb 10 leaderboard places in a qualifying week.', rarity: 'EPIC', target: 10 },
  { code: 'ROOM_DOMINATOR', name: 'Room Dominator', description: 'Finish first in an eligible community room.', rarity: 'LEGENDARY', target: 1 },
  { code: 'IPL_ORACLE', name: 'IPL Oracle', description: 'Finish #1 overall on the global season leaderboard.', rarity: 'MYTHIC', target: 1 },
] as const;

export const LEADERBOARD_TIE_BREAKERS = [
  'totalPoints DESC',
  'accuracyPct DESC',
  'correctPredictions DESC',
  'correctMvpCount DESC',
  'earliestLockAt ASC',
] as const;

export type RoomVisibility = 'PUBLIC' | 'PRIVATE';
export type RoomRole = 'OWNER' | 'ADMIN' | 'MODERATOR' | 'MEMBER';
export type MatchStatus =
  | 'SCHEDULED'
  | 'TOSS_COMPLETED'
  | 'PLAYING_XI_ANNOUNCED'
  | 'LIVE'
  | 'DELAYED'
  | 'INTERRUPTED'
  | 'COMPLETED'
  | 'ABANDONED'
  | 'CANCELLED'
  | 'NO_RESULT';
export type AchievementRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
