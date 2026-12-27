import { ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service';

describe('ChatService authorization, mute & idempotency invariants', () => {
  const privateChannel = {
    id: 'ch-1',
    type: 'ROOM',
    roomId: 'r1',
    name: 'Hostel XI Chat',
    room: { id: 'r1', slug: 'hostel-block-b-xi', visibility: 'PRIVATE' },
  };

  it('rejects non-member accessing a private room chat channel', async () => {
    const mockPrisma = {
      chatChannel: { findUnique: jest.fn().mockResolvedValue(privateChannel) },
      roomMember: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new ChatService(mockPrisma as never, {} as never, {} as never);
    await expect(service.listMessages('ch-1', 'outsider-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks muted room members from sending messages', async () => {
    const mockPrisma = {
      chatChannel: { findUnique: jest.fn().mockResolvedValue(privateChannel) },
      roomMember: {
        findUnique: jest.fn().mockResolvedValue({
          roomId: 'r1',
          userId: 'u-muted',
          isBanned: false,
          mutedUntil: new Date(Date.now() + 3600 * 1000),
        }),
      },
    };
    const service = new ChatService(mockPrisma as never, {} as never, {} as never);
    await expect(service.sendMessage('ch-1', 'u-muted', { body: 'hello?' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('returns existing message idempotently for duplicate clientMsgId', async () => {
    const existingMsg = {
      id: 'm-1',
      channelId: 'ch-1',
      clientMsgId: 'dup-key-1234',
      body: 'hi',
      mentions: [],
      isPinned: false,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date(),
      attachments: [],
      reactions: [],
      replyTo: null,
      sender: { id: 'u1', username: 'arjun_csk', profile: { displayName: 'Arjun', favouriteTeam: null } },
    };
    const create = jest.fn();
    const mockPrisma = {
      chatChannel: { findUnique: jest.fn().mockResolvedValue(privateChannel) },
      roomMember: { findUnique: jest.fn().mockResolvedValue({ roomId: 'r1', userId: 'u1', isBanned: false, mutedUntil: null }) },
      chatMessage: { findUnique: jest.fn().mockResolvedValue(existingMsg), create },
    };
    const service = new ChatService(mockPrisma as never, {} as never, {} as never);
    const res = await service.sendMessage('ch-1', 'u1', { body: 'hi', clientMsgId: 'dup-key-1234' });
    expect(res.duplicate).toBe(true);
    expect(res.message.id).toBe('m-1');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects pin action from regular room members', async () => {
    const mockPrisma = {
      chatMessage: {
        findUnique: jest.fn().mockResolvedValue({ id: 'm-1', channelId: 'ch-1', deletedAt: null, isPinned: false, channel: { roomId: 'r1' } }),
      },
      roomMember: { findUnique: jest.fn().mockResolvedValue({ roomId: 'r1', userId: 'u2', role: 'MEMBER', isBanned: false }) },
    };
    const service = new ChatService(mockPrisma as never, {} as never, {} as never);
    await expect(service.togglePin('m-1', 'u2')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
