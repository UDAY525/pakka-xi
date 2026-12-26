import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatChannelType, RoomMemberRole, RoomVisibility } from '@pakkaxi/database';
import { DEFAULT_SCORING_RULES, type CreateRoomInput, type UpdateRoomInput } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async listRooms(query?: string, viewerId?: string | null) {
    const q = query?.trim();
    const rooms = await this.prisma.room.findMany({
      where: {
        deletedAt: null,
        isArchived: false,
        visibility: RoomVisibility.PUBLIC,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        owner: { include: { profile: true } },
        members: viewerId ? { where: { userId: viewerId, isBanned: false } } : false,
        _count: { select: { members: { where: { isBanned: false } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    return {
      items: rooms.map((r) => this.toSummary(r, viewerId)),
    };
  }

  async listMyRooms(userId: string) {
    const memberships = await this.prisma.roomMember.findMany({
      where: { userId, isBanned: false, room: { deletedAt: null } },
      include: {
        room: {
          include: {
            owner: { include: { profile: true } },
            members: { where: { userId, isBanned: false } },
            _count: { select: { members: { where: { isBanned: false } } } },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });

    return {
      items: memberships.map((m) => this.toSummary(m.room, userId)),
    };
  }

  async createRoom(ownerId: string, input: CreateRoomInput) {
    const slug = await this.generateUniqueSlug(input.name);
    const inviteCode = randomBytes(4).toString('hex').toUpperCase();
    const favTeam = input.favouriteTeamCode
      ? await this.prisma.team.findUnique({ where: { code: input.favouriteTeamCode.toUpperCase() } })
      : null;

    const room = await this.prisma.room.create({
      data: {
        slug,
        inviteCode,
        name: input.name,
        description: input.description ?? null,
        visibility: input.visibility,
        requiresApproval: input.requiresApproval,
        ownerId,
        favouriteTeamId: favTeam?.id ?? null,
        settings: {
          create: {
            scoringRulesJson: DEFAULT_SCORING_RULES,
            allowPakkaChallenge: true,
          },
        },
        members: {
          create: {
            userId: ownerId,
            role: RoomMemberRole.OWNER,
          },
        },
        chatChannels: {
          create: {
            type: ChatChannelType.ROOM,
            name: `${input.name} Chat`,
          },
        },
      },
      include: {
        owner: { include: { profile: true } },
        members: { where: { userId: ownerId } },
        _count: { select: { members: { where: { isBanned: false } } } },
      },
    });

    return this.toSummary(room, ownerId, true);
  }

  async getRoomBySlug(slug: string, viewerId?: string | null) {
    const room = await this.prisma.room.findUnique({
      where: { slug },
      include: {
        owner: { include: { profile: true } },
        favouriteTeam: true,
        settings: true,
        members: {
          where: { isBanned: false },
          include: { user: { include: { profile: { include: { favouriteTeam: true } } } } },
          orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
        },
        chatChannels: { select: { id: true, name: true, type: true } },
        _count: { select: { members: { where: { isBanned: false } } } },
      },
    });

    if (!room || room.deletedAt) {
      throw new NotFoundException('Room not found');
    }

    const myMembership = viewerId ? room.members.find((m) => m.userId === viewerId) : undefined;
    const isMember = Boolean(myMembership);

    // Strictly enforce private room authorization
    if (room.visibility === RoomVisibility.PRIVATE && !isMember) {
      throw new ForbiddenException('This room is private. Join with an invite code to access it.');
    }

    return {
      room: {
        id: room.id,
        slug: room.slug,
        name: room.name,
        description: room.description,
        visibility: room.visibility,
        requiresApproval: room.requiresApproval,
        inviteCode: isMember ? room.inviteCode : undefined,
        isArchived: room.isArchived,
        memberCount: room._count.members,
        isMember,
        myRole: myMembership?.role ?? null,
        favouriteTeam: room.favouriteTeam,
        settings: room.settings,
        owner: {
          id: room.owner.id,
          username: room.owner.username,
          displayName: room.owner.profile?.displayName ?? room.owner.username,
          avatarUrl: room.owner.profile?.avatarUrl ?? null,
        },
        channels: room.chatChannels,
        members: room.members.map((m) => ({
          id: m.user.id,
          username: m.user.username,
          displayName: m.user.profile?.displayName ?? m.user.username,
          avatarUrl: m.user.profile?.avatarUrl ?? null,
          role: m.role,
          totalPoints: m.user.profile?.totalPoints ?? 0,
          favouriteTeamCode: m.user.profile?.favouriteTeam?.code ?? null,
          joinedAt: m.joinedAt.toISOString(),
        })),
        createdAt: room.createdAt.toISOString(),
      },
    };
  }

  async joinPublicRoom(slug: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt || room.isArchived) {
      throw new NotFoundException('Room not found');
    }
    if (room.visibility === RoomVisibility.PRIVATE) {
      throw new ForbiddenException('Private rooms require an invite code');
    }

    if (room.requiresApproval) {
      await this.prisma.roomJoinRequest.upsert({
        where: { roomId_userId: { roomId: room.id, userId } },
        update: { status: 'PENDING' },
        create: { roomId: room.id, userId, status: 'PENDING' },
      });
      return { status: 'PENDING_APPROVAL' };
    }

    await this.ensureMembership(room.id, userId);
    return { status: 'JOINED', slug: room.slug };
  }

  async joinByCode(inviteCode: string, userId: string) {
    const code = inviteCode.trim().toUpperCase();
    const room = await this.prisma.room.findUnique({ where: { inviteCode: code } });
    if (!room || room.deletedAt || room.isArchived) {
      throw new NotFoundException('Invalid room invite code');
    }

    await this.ensureMembership(room.id, userId);
    return { status: 'JOINED', slug: room.slug, name: room.name };
  }

  async leaveRoom(slug: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt) throw new NotFoundException('Room not found');
    if (room.ownerId === userId) {
      throw new BadRequestException('Room owner cannot leave without transferring ownership or archiving the room');
    }
    await this.prisma.roomMember.deleteMany({
      where: { roomId: room.id, userId },
    });
    return { left: true };
  }

  async updateRoom(slug: string, actorId: string, input: UpdateRoomInput) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt) throw new NotFoundException('Room not found');

    const actor = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: actorId } },
    });
    if (!actor || (actor.role !== RoomMemberRole.OWNER && actor.role !== RoomMemberRole.ADMIN)) {
      throw new ForbiddenException('Only room owners or admins can update room settings');
    }

    const updated = await this.prisma.room.update({
      where: { id: room.id },
      data: {
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        requiresApproval: input.requiresApproval,
        isArchived: input.isArchived,
      },
      include: {
        owner: { include: { profile: true } },
        members: { where: { userId: actorId } },
        _count: { select: { members: { where: { isBanned: false } } } },
      },
    });

    return this.toSummary(updated, actorId, true);
  }

  async updateMemberRole(slug: string, actorId: string, targetUserId: string, role: RoomMemberRole) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt) throw new NotFoundException('Room not found');

    const actor = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: actorId } },
    });
    if (!actor || actor.role !== RoomMemberRole.OWNER) {
      throw new ForbiddenException('Only the room owner can change member roles');
    }
    if (targetUserId === room.ownerId) {
      throw new BadRequestException('Cannot change role of room owner');
    }

    await this.prisma.roomMember.update({
      where: { roomId_userId: { roomId: room.id, userId: targetUserId } },
      data: { role },
    });
    return { updated: true, role };
  }

  private async ensureMembership(roomId: string, userId: string) {
    const existing = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (existing?.isBanned) {
      throw new ForbiddenException('You are banned from this room');
    }
    if (!existing) {
      await this.prisma.roomMember.create({
        data: { roomId, userId, role: RoomMemberRole.MEMBER },
      });
    }
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'room';
    const existing = await this.prisma.room.findUnique({ where: { slug: base } });
    if (!existing) return base;
    return `${base}-${randomBytes(2).toString('hex')}`;
  }

  private toSummary(
    room: {
      id: string;
      slug: string;
      name: string;
      description: string | null;
      visibility: RoomVisibility;
      requiresApproval: boolean;
      inviteCode: string;
      isArchived: boolean;
      createdAt: Date;
      owner: { id: string; username: string; profile: { displayName: string; avatarUrl: string | null } | null };
      members?: Array<{ role: RoomMemberRole }> | false;
      _count: { members: number };
    },
    _viewerId?: string | null,
    includeInviteCode = false,
  ) {
    const myMembership = Array.isArray(room.members) ? room.members[0] : undefined;
    return {
      id: room.id,
      slug: room.slug,
      name: room.name,
      description: room.description,
      visibility: room.visibility,
      requiresApproval: room.requiresApproval,
      inviteCode: includeInviteCode || Boolean(myMembership) ? room.inviteCode : undefined,
      memberCount: room._count.members,
      isMember: Boolean(myMembership),
      myRole: myMembership?.role ?? null,
      isArchived: room.isArchived,
      owner: {
        id: room.owner.id,
        username: room.owner.username,
        displayName: room.owner.profile?.displayName ?? room.owner.username,
        avatarUrl: room.owner.profile?.avatarUrl ?? null,
      },
      createdAt: room.createdAt.toISOString(),
    };
  }
}
