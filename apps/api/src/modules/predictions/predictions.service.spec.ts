import { ConflictException } from '@nestjs/common';
import { compareLeaderboardEntries } from '@pakkaxi/shared';
import { PredictionsService } from './predictions.service';

describe('PredictionsService locking & hidden-before-lock invariants', () => {
  const futureMatch = {
    id: 'm1',
    seasonId: 's1',
    homeTeamId: 't-home',
    awayTeamId: 't-away',
    status: 'SCHEDULED',
    tossTimeUtc: new Date(Date.now() + 60 * 60 * 1000),
    lockAtUtc: new Date(Date.now() + 90 * 60 * 1000),
    playingXiConfirmed: false,
    playingXI: [],
  };

  it('rejects late submissions with 409 Conflict after lock timestamp', async () => {
    const lockedMatch = {
      ...futureMatch,
      tossTimeUtc: new Date(Date.now() - 10 * 60 * 1000),
      lockAtUtc: new Date(Date.now() - 5 * 60 * 1000),
    };
    const mockPrisma: Record<string, unknown> = {
      match: { findUnique: jest.fn().mockResolvedValue(lockedMatch) },
      predictionCategory: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'cat-1', code: 'MATCH_WINNER', label: 'Match Winner', targetType: 'TEAM', lockRule: 'PRE_MATCH' },
        ]),
      },
      teamSquad: { findMany: jest.fn().mockResolvedValue([]) },
    };
    mockPrisma.$transaction = jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma));
    const service = new PredictionsService(mockPrisma as never, { emit: jest.fn() } as never);

    await expect(
      service.submitPredictions('u1', 'm1', {
        scope: 'GLOBAL',
        picks: [{ categoryCode: 'MATCH_WINNER', selectedTeamId: 't-home' }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hides both individual picks and aggregate distributions before lockAt', async () => {
    const mockPrisma = {
      match: { findUnique: jest.fn().mockResolvedValue(futureMatch) },
      userFollow: { findMany: jest.fn().mockResolvedValue([]) },
      predictionCategory: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'cat-1', code: 'MATCH_WINNER', label: 'Match Winner', lockRule: 'PRE_MATCH' },
        ]),
      },
      prediction: { findMany: jest.fn() },
    };
    const service = new PredictionsService(mockPrisma as never, { emit: jest.fn() } as never);
    const res = await service.getReveal('m1', 'GLOBAL', null, 'u1');

    expect(res.categories[0]!.hidden).toBe(true);
    expect(res.categories[0]!.picks).toEqual([]);
    expect(res.categories[0]!.distribution).toEqual([]);
    expect(mockPrisma.prediction.findMany).not.toHaveBeenCalled();
  });

  it('breaks leaderboard ties deterministically (points → accuracy → correct → mvp → earliest lock)', () => {
    const entries = [
      { userId: 'u-late', totalPoints: 50, accuracyPct: 80, correctPredictions: 4, correctMvpCount: 1, earliestLockAtMs: 2000 },
      { userId: 'u-early', totalPoints: 50, accuracyPct: 80, correctPredictions: 4, correctMvpCount: 1, earliestLockAtMs: 1000 },
      { userId: 'u-mvp', totalPoints: 50, accuracyPct: 80, correctPredictions: 4, correctMvpCount: 2, earliestLockAtMs: 5000 },
      { userId: 'u-top', totalPoints: 60, accuracyPct: 60, correctPredictions: 3, correctMvpCount: 0, earliestLockAtMs: 9000 },
    ];
    entries.sort(compareLeaderboardEntries);
    expect(entries.map((e) => e.userId)).toEqual(['u-top', 'u-mvp', 'u-early', 'u-late']);
  });
});
