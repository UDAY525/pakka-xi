import { ForbiddenException } from '@nestjs/common';
import { FeedService } from './feed.service';

describe('FeedService privacy & isolation invariants', () => {
  it('filters community feed strictly to PUBLIC visibility', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const mockPrisma = {
      userBlock: { findMany: jest.fn().mockResolvedValue([]) },
      post: { findMany },
    };
    const service = new FeedService(mockPrisma as never, {} as never);
    await service.getFeed({ tab: 'community', viewerId: null });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ visibility: 'PUBLIC', deletedAt: null }),
      }),
    );
  });

  it('rejects non-member reading a private room feed', async () => {
    const mockPrisma = {
      userBlock: { findMany: jest.fn().mockResolvedValue([]) },
      room: { findUnique: jest.fn().mockResolvedValue({ id: 'r1', visibility: 'PRIVATE', deletedAt: null }) },
      roomMember: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new FeedService(mockPrisma as never, {} as never);
    await expect(service.getFeed({ tab: 'room', roomId: 'r1', viewerId: 'outsider-1' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('forces visibility=ROOM for posts created inside private rooms', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'p1',
      content: 'Secret banter',
      visibility: 'ROOM',
      hashtags: [],
      mentions: [],
      attachments: [],
      reactions: [],
      poll: null,
      createdAt: new Date(),
      authorId: 'u1',
      author: { id: 'u1', username: 'arjun_csk', profile: { displayName: 'Arjun', favouriteTeam: null } },
      room: { id: 'r1', slug: 'secret', name: 'Secret', visibility: 'PRIVATE' },
      match: null,
      _count: { comments: 0 },
    });
    const mockPrisma = {
      room: { findUnique: jest.fn().mockResolvedValue({ id: 'r1', visibility: 'PRIVATE', deletedAt: null }) },
      roomMember: { findUnique: jest.fn().mockResolvedValue({ roomId: 'r1', userId: 'u1', isBanned: false }) },
      post: { create },
    };
    const service = new FeedService(mockPrisma as never, { createIfAllowed: jest.fn() } as never);
    await service.createPost('u1', { content: 'Secret banter', roomId: 'r1' });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ visibility: 'ROOM', roomId: 'r1' }),
      }),
    );
  });
});
