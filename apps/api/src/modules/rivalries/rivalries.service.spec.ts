import { BadRequestException } from '@nestjs/common';
import { computeRivalryTitle } from '@pakkaxi/shared';
import { RivalriesService } from './rivalries.service';

describe('RivalriesService titles & invariants', () => {
  it('assigns entertaining rivalry titles deterministically', () => {
    expect(computeRivalryTitle({ matchesTogether: 0, myWins: 0, opponentWins: 0, pointsDiff: 0, currentStreak: 0, streakIsMine: false })).toBe('Fresh Matchup');
    expect(computeRivalryTitle({ matchesTogether: 4, myWins: 4, opponentWins: 0, pointsDiff: 35, currentStreak: 4, streakIsMine: true })).toBe('Prediction Destroyer');
    expect(computeRivalryTitle({ matchesTogether: 4, myWins: 0, opponentWins: 4, pointsDiff: -35, currentStreak: 4, streakIsMine: false })).toBe('Cricket Nemesis');
    expect(computeRivalryTitle({ matchesTogether: 5, myWins: 2, opponentWins: 3, pointsDiff: -5, currentStreak: 2, streakIsMine: true })).toBe('Comeback King');
    expect(computeRivalryTitle({ matchesTogether: 3, myWins: 1, opponentWins: 2, pointsDiff: -5, currentStreak: 1, streakIsMine: false })).toBe('Ultimate Jinx');
    expect(computeRivalryTitle({ matchesTogether: 2, myWins: 1, opponentWins: 1, pointsDiff: 0, currentStreak: 1, streakIsMine: true })).toBe('Arch Rival');
  });

  it('rejects comparing a user against themselves', async () => {
    const mockPrisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'u1', username: 'arjun_csk', profile: null }) },
    };
    const service = new RivalriesService(mockPrisma as never, {} as never);
    await expect(service.compare('u1', 'arjun_csk')).rejects.toBeInstanceOf(BadRequestException);
  });
});
