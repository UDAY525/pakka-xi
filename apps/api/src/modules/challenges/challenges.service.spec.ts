import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ChallengesService } from './challenges.service';

describe('ChallengesService Pakka Challenge rules', () => {
  const openWinnerPred = {
    id: 'p1',
    userId: 'u1',
    deletedAt: null,
    status: 'OPEN',
    isPakkaChallenge: false,
    pakkaChallenge: null,
    category: { code: 'MATCH_WINNER' },
    match: {
      id: 'm1',
      seasonId: 's1',
      status: 'SCHEDULED',
      startTimeUtc: new Date(Date.now() + 3600 * 1000 * 24),
      lockAtUtc: new Date(Date.now() + 3600 * 1000 * 24),
    },
  };

  function makeService(txMock: Record<string, unknown>) {
    const mockPrisma = {
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
    };
    return new ChallengesService(mockPrisma as never);
  }

  it('rejects activating Pakka Challenge on non-MATCH_WINNER category', async () => {
    const service = makeService({
      prediction: { findUnique: jest.fn().mockResolvedValue({ ...openWinnerPred, category: { code: 'TOSS_WINNER' } }) },
    });
    await expect(service.activate('u1', 'p1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects activating Pakka Challenge on another user prediction', async () => {
    const service = makeService({
      prediction: { findUnique: jest.fn().mockResolvedValue(openWinnerPred) },
    });
    await expect(service.activate('other-user', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects activating Pakka Challenge after match lock', async () => {
    const locked = {
      ...openWinnerPred,
      match: { ...openWinnerPred.match, lockAtUtc: new Date(Date.now() - 1000) },
    };
    const service = makeService({
      prediction: { findUnique: jest.fn().mockResolvedValue(locked) },
    });
    await expect(service.activate('u1', 'p1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('enforces 1-per-week quota with 409 Conflict when already used', async () => {
    const service = makeService({
      prediction: { findUnique: jest.fn().mockResolvedValue(openWinnerPred) },
      pakkaChallenge: {
        findMany: jest.fn().mockResolvedValue([{ id: 'c1', slotNumber: 1, status: 'USED' }]),
      },
    });
    await expect(service.activate('u1', 'p1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('recycles slot 1 cleanly when prior challenge in the same week was REFUNDED', async () => {
    const updateChallenge = jest.fn().mockResolvedValue({});
    const createChallenge = jest.fn().mockResolvedValue({ id: 'c-new', slotNumber: 1, status: 'USED' });
    const updatePred = jest.fn().mockResolvedValue({});
    const service = makeService({
      prediction: { findUnique: jest.fn().mockResolvedValue(openWinnerPred), update: updatePred },
      pakkaChallenge: {
        findMany: jest.fn().mockResolvedValue([{ id: 'c-ref', slotNumber: 1, status: 'REFUNDED' }]),
        update: updateChallenge,
        create: createChallenge,
      },
    });
    const res = await service.activate('u1', 'p1');
    expect(res.ok).toBe(true);
    expect(updateChallenge).toHaveBeenCalled();
    expect(createChallenge).toHaveBeenCalled();
    expect(updatePred).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { isPakkaChallenge: true } });
  });

  it('converts concurrent unique constraint P2002 error into 409 Conflict', async () => {
    const mockPrisma = {
      $transaction: jest.fn().mockRejectedValue({ code: 'P2002' }),
    };
    const service = new ChallengesService(mockPrisma as never);
    await expect(service.activate('u1', 'p1')).rejects.toBeInstanceOf(ConflictException);
  });
});
