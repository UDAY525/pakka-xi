import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { RoomsService } from './rooms.service';

describe('RoomsService authorization invariants', () => {
  const basePrivateRoom = {
    id: 'room-1',
    slug: 'secret-room',
    name: 'Secret Room',
    description: null,
    visibility: 'PRIVATE',
    requiresApproval: false,
    inviteCode: 'SEC12345',
    isArchived: false,
    ownerId: 'owner-1',
    deletedAt: null,
    createdAt: new Date(),
    favouriteTeam: null,
    settings: null,
    owner: { id: 'owner-1', username: 'owner', profile: { displayName: 'Owner', avatarUrl: null } },
    members: [{ userId: 'owner-1', role: 'OWNER', joinedAt: new Date(), user: { id: 'owner-1', username: 'owner', profile: { displayName: 'Owner', avatarUrl: null, totalPoints: 100, favouriteTeam: null } } }],
    chatChannels: [],
    _count: { members: 1 },
  };

  it('rejects non-member viewing a private room', async () => {
    const mockPrisma = {
      room: { findUnique: jest.fn().mockResolvedValue(basePrivateRoom) },
    };
    const service = new RoomsService(mockPrisma as never);
    await expect(service.getRoomBySlug('secret-room', 'outsider-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows authorized member to view a private room and exposes invite code', async () => {
    const mockPrisma = {
      room: { findUnique: jest.fn().mockResolvedValue(basePrivateRoom) },
    };
    const service = new RoomsService(mockPrisma as never);
    const res = await service.getRoomBySlug('secret-room', 'owner-1');
    expect(res.room.inviteCode).toBe('SEC12345');
    expect(res.room.isMember).toBe(true);
  });

  it('prevents room owner from leaving their own room', async () => {
    const mockPrisma = {
      room: { findUnique: jest.fn().mockResolvedValue(basePrivateRoom) },
    };
    const service = new RoomsService(mockPrisma as never);
    await expect(service.leaveRoom('secret-room', 'owner-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
