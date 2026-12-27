import { NotificationsService } from './notifications.service';

describe('NotificationsService preference gating', () => {
  it('suppresses notification creation when user disabled that preference', async () => {
    const create = jest.fn();
    const mockPrisma = {
      userPreference: {
        upsert: jest.fn().mockResolvedValue({
          notifyMatchStart: true,
          notifyDeadlines: true,
          notifyPlayingXI: true,
          notifyIneligible: true,
          notifySettlement: false,
          notifyRankChange: true,
          notifyAchievements: true,
          notifySocial: true,
        }),
      },
      notification: { create },
    };
    const service = new NotificationsService(mockPrisma as never);
    const res = await service.createIfAllowed({
      userId: 'u1',
      type: 'PREDICTION_SETTLED',
      prefKey: 'notifySettlement',
      title: 'Match settled',
      body: '+10 pts',
    });
    expect(res).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});
