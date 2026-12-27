import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatChannelType, RoomMemberRole, RoomVisibility } from '@pakkaxi/database';
import {
  extractMentions,
  type ChatMessageDto,
  type ReactionSummaryDto,
  type SendMessageInput,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import { RedisService } from '../../common/redis.module';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  async getOrCreateRoomChannel(slug: string, viewerId?: string | null) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt) throw new NotFoundException('Room not found');
    if (room.visibility === RoomVisibility.PRIVATE) {
      if (!viewerId) throw new ForbiddenException('Authentication required for private room chat');
      await this.assertRoomMember(room.id, viewerId, false);
    }
    let channel = await this.prisma.chatChannel.findFirst({
      where: { type: ChatChannelType.ROOM, roomId: room.id },
    });
    if (!channel) {
      channel = await this.prisma.chatChannel.create({
        data: { type: ChatChannelType.ROOM, roomId: room.id, name: `${room.name} Chat` },
      });
    }
    return { channel };
  }

  async getOrCreateMatchChannel(matchId: string) {
    const match = await this.prisma.match.findUnique({ where: { id: matchId } });
    if (!match) throw new NotFoundException('Match not found');
    let channel = await this.prisma.chatChannel.findFirst({
      where: { type: ChatChannelType.MATCH, matchId },
    });
    if (!channel) {
      channel = await this.prisma.chatChannel.create({
        data: { type: ChatChannelType.MATCH, matchId, name: `${match.title} Live Thread` },
      });
    }
    return { channel };
  }

  async assertChannelAccess(channelId: string, viewerId: string | null | undefined, requireWrite: boolean) {
    const channel = await this.prisma.chatChannel.findUnique({
      where: { id: channelId },
      include: { room: true },
    });
    if (!channel) throw new NotFoundException('Channel not found');

    if (channel.type === ChatChannelType.ROOM && channel.room) {
      if (channel.room.visibility === RoomVisibility.PRIVATE || requireWrite) {
        if (!viewerId) throw new ForbiddenException('Authentication required');
        await this.assertRoomMember(channel.room.id, viewerId, requireWrite);
      }
    } else if (requireWrite && !viewerId) {
      throw new ForbiddenException('Sign in to send messages');
    }

    return channel;
  }

  async listMessages(channelId: string, viewerId?: string | null, cursor?: string, limit = 30) {
    await this.assertChannelAccess(channelId, viewerId, false);
    const take = Math.min(Math.max(limit, 1), 60);

    const rows = await this.prisma.chatMessage.findMany({
      where: { channelId, deletedAt: null },
      include: {
        sender: { include: { profile: { include: { favouriteTeam: true } } } },
        replyTo: {
          include: { sender: { include: { profile: true } } },
        },
        reactions: true,
        attachments: { take: 1 },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const nextCursor = hasMore ? page[page.length - 1]!.id : null;

    // Return oldest → newest for chat pane display
    return {
      nextCursor,
      items: page.reverse().map((m) => this.toMessageDto(m, viewerId)),
    };
  }

  async listPinned(channelId: string, viewerId?: string | null) {
    await this.assertChannelAccess(channelId, viewerId, false);
    const rows = await this.prisma.chatMessage.findMany({
      where: { channelId, isPinned: true, deletedAt: null },
      include: {
        sender: { include: { profile: { include: { favouriteTeam: true } } } },
        replyTo: { include: { sender: { include: { profile: true } } } },
        reactions: true,
        attachments: { take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return { items: rows.map((m) => this.toMessageDto(m, viewerId)) };
  }

  async sendMessage(channelId: string, senderId: string, input: SendMessageInput) {
    const channel = await this.assertChannelAccess(channelId, senderId, true);

    // Idempotency via clientMsgId
    if (input.clientMsgId) {
      const existing = await this.prisma.chatMessage.findUnique({
        where: { clientMsgId: input.clientMsgId },
        include: {
          sender: { include: { profile: { include: { favouriteTeam: true } } } },
          replyTo: { include: { sender: { include: { profile: true } } } },
          reactions: true,
          attachments: { take: 1 },
        },
      });
      if (existing) {
        return { message: this.toMessageDto(existing, senderId), duplicate: true };
      }
    }

    const mentions = extractMentions(input.body);
    const created = await this.prisma.chatMessage.create({
      data: {
        channelId,
        senderId,
        clientMsgId: input.clientMsgId ?? null,
        replyToId: input.replyToId ?? null,
        body: input.body,
        mentions,
        ...(input.imageUrl
          ? {
              attachments: {
                create: { url: input.imageUrl, mimeType: 'image/external', sizeBytes: 0 },
              },
            }
          : {}),
      },
      include: {
        sender: { include: { profile: { include: { favouriteTeam: true } } } },
        replyTo: { include: { sender: { include: { profile: true } } } },
        reactions: true,
        attachments: { take: 1 },
      },
    });

    if (mentions.length > 0) {
      const targets = await this.prisma.user.findMany({
        where: { username: { in: mentions }, id: { not: senderId }, deletedAt: null },
        select: { id: true },
      });
      for (const t of targets) {
        if (channel.room?.visibility === RoomVisibility.PRIVATE && channel.roomId) {
          const member = await this.prisma.roomMember.findUnique({
            where: { roomId_userId: { roomId: channel.roomId, userId: t.id } },
          });
          if (!member || member.isBanned) continue;
        }
        await this.notifications.createIfAllowed({
          userId: t.id,
          type: 'CHAT_MENTION',
          prefKey: 'notifySocial',
          title: `@${created.sender.username} mentioned you in ${channel.name}`,
          body: created.body.slice(0, 120),
          linkUrl: channel.room ? `/rooms/${channel.room.slug}` : channel.matchId ? `/matches/${channel.matchId}` : '/',
        });
      }
    }

    return { message: this.toMessageDto(created, senderId), duplicate: false };
  }

  async editMessage(messageId: string, actorId: string, body: string) {
    const msg = await this.prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!msg || msg.deletedAt) throw new NotFoundException('Message not found');
    if (msg.senderId !== actorId) throw new ForbiddenException('You can only edit your own messages');
    await this.assertChannelAccess(msg.channelId, actorId, true);

    const updated = await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { body, editedAt: new Date(), mentions: extractMentions(body) },
      include: {
        sender: { include: { profile: { include: { favouriteTeam: true } } } },
        replyTo: { include: { sender: { include: { profile: true } } } },
        reactions: true,
        attachments: { take: 1 },
      },
    });
    return { message: this.toMessageDto(updated, actorId) };
  }

  async deleteMessage(messageId: string, actorId: string, actorRole: string) {
    const msg = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { channel: true },
    });
    if (!msg || msg.deletedAt) throw new NotFoundException('Message not found');

    let allowed = msg.senderId === actorId || actorRole === 'ADMIN' || actorRole === 'MODERATOR';
    if (!allowed && msg.channel.roomId) {
      const rm = await this.prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId: msg.channel.roomId, userId: actorId } },
      });
      if (rm && !rm.isBanned && [RoomMemberRole.OWNER, RoomMemberRole.ADMIN, RoomMemberRole.MODERATOR].includes(rm.role as never)) {
        allowed = true;
      }
    }
    if (!allowed) throw new ForbiddenException('Not allowed to delete this message');

    await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, channelId: msg.channelId, messageId };
  }

  async toggleReaction(messageId: string, userId: string, emoji: string) {
    const msg = await this.prisma.chatMessage.findUnique({ where: { id: messageId } });
    if (!msg || msg.deletedAt) throw new NotFoundException('Message not found');
    await this.assertChannelAccess(msg.channelId, userId, true);

    const existing = await this.prisma.messageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
    });
    if (existing) {
      await this.prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.messageReaction.create({ data: { messageId, userId, emoji } });
    }
    const all = await this.prisma.messageReaction.findMany({ where: { messageId } });
    return { channelId: msg.channelId, messageId, reactions: this.summarizeReactions(all, userId) };
  }

  async togglePin(messageId: string, actorId: string) {
    const msg = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { channel: true },
    });
    if (!msg || msg.deletedAt) throw new NotFoundException('Message not found');

    if (msg.channel.roomId) {
      const rm = await this.prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId: msg.channel.roomId, userId: actorId } },
      });
      if (!rm || rm.isBanned || ![RoomMemberRole.OWNER, RoomMemberRole.ADMIN, RoomMemberRole.MODERATOR].includes(rm.role as never)) {
        throw new ForbiddenException('Room moderator role required to pin messages');
      }
    }

    const updated = await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { isPinned: !msg.isPinned },
      include: {
        sender: { include: { profile: { include: { favouriteTeam: true } } } },
        replyTo: { include: { sender: { include: { profile: true } } } },
        reactions: true,
        attachments: { take: 1 },
      },
    });
    return { message: this.toMessageDto(updated, actorId) };
  }

  async trackPresence(channelId: string, userId: string, online: boolean): Promise<string[]> {
    const key = `presence:channel:${channelId}`;
    try {
      if (online) {
        await this.redis.client.sadd(key, userId);
        await this.redis.client.expire(key, 300);
      } else {
        await this.redis.client.srem(key, userId);
      }
      return await this.redis.client.smembers(key);
    } catch {
      return [];
    }
  }

  private async assertRoomMember(roomId: string, userId: string, checkMute: boolean) {
    const member = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!member || member.isBanned) {
      throw new ForbiddenException('Active room membership required');
    }
    if (checkMute && member.mutedUntil && member.mutedUntil > new Date()) {
      throw new ForbiddenException(`You are muted in this room until ${member.mutedUntil.toISOString()}`);
    }
  }

  private summarizeReactions(rows: Array<{ emoji: string; userId: string }>, viewerId?: string | null): ReactionSummaryDto[] {
    const map = new Map<string, { count: number; reactedByMe: boolean }>();
    for (const r of rows) {
      const curr = map.get(r.emoji) ?? { count: 0, reactedByMe: false };
      curr.count++;
      if (viewerId && r.userId === viewerId) curr.reactedByMe = true;
      map.set(r.emoji, curr);
    }
    return Array.from(map.entries()).map(([emoji, v]) => ({ emoji, ...v }));
  }

  private toMessageDto(m: any, viewerId?: string | null): ChatMessageDto {
    return {
      id: m.id,
      channelId: m.channelId,
      clientMsgId: m.clientMsgId ?? null,
      body: m.body,
      mentions: m.mentions ?? [],
      isPinned: Boolean(m.isPinned),
      editedAt: m.editedAt?.toISOString() ?? null,
      deletedAt: m.deletedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      imageUrl: m.attachments?.[0]?.url ?? null,
      sender: {
        id: m.sender.id,
        username: m.sender.username,
        displayName: m.sender.profile?.displayName ?? m.sender.username,
        favouriteTeamCode: m.sender.profile?.favouriteTeam?.code ?? null,
        favouriteTeamColor: m.sender.profile?.favouriteTeam?.primaryColor ?? null,
      },
      replyTo: m.replyTo
        ? {
            id: m.replyTo.id,
            body: m.replyTo.body,
            senderDisplayName: m.replyTo.sender.profile?.displayName ?? m.replyTo.sender.username,
          }
        : null,
      reactions: this.summarizeReactions(m.reactions ?? [], viewerId),
    };
  }
}
