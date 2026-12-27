import { BadRequestException } from '@nestjs/common';
import { AchievementsService } from './achievements.service';

describe('AchievementsService rule engine & showcase', () => {
  it('unlocks SCRIPT_WRITER and FIRST_BLOOD idempotently when all 4 categories hit in one match', async () => {
    const catalog = [
      { id: 'a1', code: 'ROOKIE_PREDICTOR', name: 'Rookie', description: '', rarity: 'COMMON', targetValue: 1 },
      { id: 'a2', code: 'FIRST_BLOOD', name: 'First Blood', description: '', rarity: 'COMMON', targetValue: 1 },
      { id: 'a3', code: 'SCRIPT_WRITER', name: 'Script Writer', description: '', rarity: 'LEGENDARY', targetValue: 1 },
    ];
    const preds = ['MATCH_WINNER', 'PLAYER_OF_THE_MATCH', 'HIGHEST_RUN_SCORER', 'HIGHEST_WICKET_TAKER'].map((code) => ({
      matchId: 'm1',
      status: 'SETTLED',
      selectedTeamId: 't1',
      category: { code },
      settlements: [{ outcome: 'CORRECT' }],
    }));

    const upsertEarned = jest.fn().mockResolvedValue({});
    const mockPrisma = {
      season: { findFirst: jest.fn().mockResolvedValue({ id: 's1' }) },
      achievement: { findMany: jest.fn().mockResolvedValue(catalog) },
      userProfile: { findUnique: jest.fn().mockResolvedValue({ favouriteTeamId: 't1' }) },
      prediction: { findMany: jest.fn().mockResolvedValue(preds) },
      pakkaChallenge: { count: jest.fn().mockResolvedValue(0) },
      userAchievement: {
        findMany: jest.fn().mockResolvedValue([{ achievementId: 'a1' }]), // Rookie already unlocked
        upsert: upsertEarned,
      },
      achievementProgress: { upsert: jest.fn().mockResolvedValue({}) },
      leaderboardSnapshot: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const emit = jest.fn();
    const service = new AchievementsService(mockPrisma as never, { emit } as never, { createIfAllowed: jest.fn() } as never);
    const unlocked = await service.evaluateUser('u1');

    expect(unlocked).toEqual(['FIRST_BLOOD', 'SCRIPT_WRITER']);
    expect(upsertEarned).toHaveBeenCalledTimes(2); // Rookie skipped!
  });

  it('rejects showcasing locked cards', async () => {
    const mockPrisma = {
      userAchievement: { findMany: jest.fn().mockResolvedValue([]) },
      userProfile: { update: jest.fn() },
    };
    const service = new AchievementsService(mockPrisma as never, {} as never, {} as never);
    await expect(service.updateShowcase('u1', ['locked-card-id'])).rejects.toBeInstanceOf(BadRequestException);
  });
});
