import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UpdateProfileInput } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async searchUsers(query: string, viewerId?: string | null) {
    const q = query.trim();
    if (!q) return { items: [] };

    const blockedIds = viewerId ? await this.getBlockedPeerIds(viewerId) : [];

    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        id: blockedIds.length ? { notIn: blockedIds } : undefined,
        OR: [
          { username: { contains: q, mode: 'insensitive' } },
          { profile: { displayName: { contains: q, mode: 'insensitive' } } },
        ],
      },
      take: 20,
      include: {
        profile: { include: { favouriteTeam: true } },
      },
    });

    return {
      items: users.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.profile?.displayName ?? u.username,
        avatarUrl: u.profile?.avatarUrl ?? null,
        bio: u.profile?.bio ?? null,
        favouriteTeam: u.profile?.favouriteTeam ?? null,
        totalPoints: u.profile?.totalPoints ?? 0,
      })),
    };
  }

  async getProfileByUsername(username: string, viewerId?: string | null) {
    const user = await this.prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      include: {
        profile: { include: { favouriteTeam: true } },
        achievements: { include: { achievement: true }, orderBy: { unlockedAt: 'desc' } },
        _count: {
          select: { followers: true, following: true },
        },
      },
    });

    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }

    const isOwner = viewerId === user.id;
    let isFollowing = false;
    let isBlocked = false;

    if (viewerId && !isOwner) {
      const [follow, block] = await Promise.all([
        this.prisma.userFollow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: user.id } },
        }),
        this.prisma.userBlock.findFirst({
          where: {
            OR: [
              { blockerId: viewerId, blockedId: user.id },
              { blockerId: user.id, blockedId: viewerId },
            ],
          },
        }),
      ]);
      isFollowing = Boolean(follow);
      isBlocked = Boolean(block);
    }

    if (isBlocked) {
      throw new NotFoundException('Profile unavailable');
    }

    const profile = user.profile;
    const isPrivateRestricted = Boolean(profile?.isPrivate && !isOwner && !isFollowing);

    const higherRankedCount = profile
      ? await this.prisma.userProfile.count({
          where: { totalPoints: { gt: profile.totalPoints } },
        })
      : 0;

    const total = profile?.totalPredictions ?? 0;
    const correct = profile?.correctPicks ?? 0;
    const accuracyPct = total > 0 ? Math.round((correct / total) * 1000) / 10 : 0;

    const visibleRoomMemberships = isPrivateRestricted
      ? []
      : await this.prisma.roomMember.findMany({
          where: {
            userId: user.id,
            isBanned: false,
            room: {
              deletedAt: null,
              isArchived: false,
              OR: [
                { visibility: 'PUBLIC' },
                ...(viewerId
                  ? [{ members: { some: { userId: viewerId, isBanned: false } } }]
                  : []),
              ],
            },
          },
          include: {
            room: { select: { id: true, slug: true, name: true, visibility: true } },
          },
          take: 10,
        });

    return {
      user: {
        id: user.id,
        username: user.username,
        displayName: profile?.displayName ?? user.username,
        avatarUrl: profile?.avatarUrl ?? null,
        coverImageUrl: profile?.coverImageUrl ?? null,
        bio: isPrivateRestricted ? null : (profile?.bio ?? null),
        isPrivate: profile?.isPrivate ?? false,
        favouriteTeam: profile?.favouriteTeam ?? null,
        joinedAt: user.createdAt.toISOString(),
      },
      stats: {
        totalPredictions: total,
        correctPredictions: correct,
        accuracyPct,
        totalPoints: profile?.totalPoints ?? 0,
        currentStreak: profile?.currentStreak ?? 0,
        longestStreak: profile?.longestStreak ?? 0,
        globalRank: higherRankedCount + 1,
        followersCount: user._count.followers,
        followingCount: user._count.following,
      },
      achievements: isPrivateRestricted
        ? []
        : (() => {
            const showcasedSet = new Set(profile?.showcasedCardIds ?? []);
            return user.achievements
              .map((ua) => ({
                id: ua.achievement.id,
                code: ua.achievement.code,
                name: ua.achievement.name,
                description: ua.achievement.description,
                rarity: ua.achievement.rarity,
                unlockedAt: ua.unlockedAt.toISOString(),
                isShowcased: showcasedSet.has(ua.achievement.id),
              }))
              .sort((a, b) => Number(b.isShowcased) - Number(a.isShowcased));
          })(),
      showcasedCardIds: isPrivateRestricted ? [] : (profile?.showcasedCardIds ?? []),
      rooms: visibleRoomMemberships.map((rm) => ({
        id: rm.room.id,
        slug: rm.room.slug,
        name: rm.room.name,
        visibility: rm.room.visibility,
        role: rm.role,
      })),
      viewerContext: { isOwner, isFollowing, isPrivateRestricted },
    };
  }

  async updateMe(userId: string, input: UpdateProfileInput) {
    if (input.username) {
      const existing = await this.prisma.user.findUnique({ where: { username: input.username } });
      if (existing && existing.id !== userId) {
        throw new ConflictException('Username is already taken');
      }
      await this.prisma.user.update({
        where: { id: userId },
        data: { username: input.username, onboardingComplete: true },
      });
    }

    let favouriteTeamId: string | null | undefined = undefined;
    if (input.favouriteTeamCode === null) {
      favouriteTeamId = null;
    } else if (input.favouriteTeamCode) {
      const team = await this.prisma.team.findUnique({
        where: { code: input.favouriteTeamCode.toUpperCase() },
      });
      if (!team) {
        throw new BadRequestException(`Unknown team code: ${input.favouriteTeamCode}`);
      }
      favouriteTeamId = team.id;
    }

    await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        displayName: input.displayName,
        bio: input.bio,
        avatarUrl: input.avatarUrl === '' ? null : input.avatarUrl,
        coverImageUrl: input.coverImageUrl === '' ? null : input.coverImageUrl,
        favouriteTeamId,
        isPrivate: input.isPrivate,
      },
      create: {
        userId,
        displayName: input.displayName ?? 'Pakka Fan',
        bio: input.bio ?? null,
        avatarUrl: input.avatarUrl || null,
        coverImageUrl: input.coverImageUrl || null,
        favouriteTeamId: favouriteTeamId ?? null,
        isPrivate: input.isPrivate ?? false,
      },
    });

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.getProfileByUsername(user.username, userId);
  }

  async follow(followerId: string, targetUserId: string) {
    if (followerId === targetUserId) {
      throw new BadRequestException('Cannot follow yourself');
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target || target.deletedAt) throw new NotFoundException('User not found');

    await this.prisma.userFollow.upsert({
      where: { followerId_followingId: { followerId, followingId: targetUserId } },
      update: {},
      create: { followerId, followingId: targetUserId },
    });
    return { following: true };
  }

  async unfollow(followerId: string, targetUserId: string) {
    await this.prisma.userFollow.deleteMany({
      where: { followerId, followingId: targetUserId },
    });
    return { following: false };
  }

  async block(blockerId: string, targetUserId: string) {
    if (blockerId === targetUserId) {
      throw new BadRequestException('Cannot block yourself');
    }
    await this.prisma.$transaction([
      this.prisma.userBlock.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId: targetUserId } },
        update: {},
        create: { blockerId, blockedId: targetUserId },
      }),
      this.prisma.userFollow.deleteMany({
        where: {
          OR: [
            { followerId: blockerId, followingId: targetUserId },
            { followerId: targetUserId, followingId: blockerId },
          ],
        },
      }),
    ]);
    return { blocked: true };
  }

  async unblock(blockerId: string, targetUserId: string) {
    await this.prisma.userBlock.deleteMany({
      where: { blockerId, blockedId: targetUserId },
    });
    return { blocked: false };
  }

  private async getBlockedPeerIds(viewerId: string): Promise<string[]> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
    });
    return rows.map((r) => (r.blockerId === viewerId ? r.blockedId : r.blockerId));
  }
}
