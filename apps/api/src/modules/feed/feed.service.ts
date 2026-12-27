import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PostVisibility, RoomMemberRole, RoomVisibility } from '@pakkaxi/database';
import {
  extractHashtags,
  extractMentions,
  type CreateCommentInput,
  type CreatePostInput,
  type PostCommentDto,
  type PostDto,
  type ReactionSummaryDto,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async getFeed(params: {
    tab: 'following' | 'community' | 'room' | 'match';
    viewerId?: string | null;
    roomId?: string;
    matchId?: string;
    cursor?: string;
    limit?: number;
  }) {
    const limit = Math.min(Math.max(params.limit ?? 20, 1), 50);
    const blockedIds = params.viewerId ? await this.getBlockedPeerIds(params.viewerId) : [];

    let whereClause: Record<string, unknown> = {
      deletedAt: null,
      ...(blockedIds.length ? { authorId: { notIn: blockedIds } } : {}),
    };

    if (params.tab === 'room') {
      if (!params.roomId) throw new BadRequestException('roomId is required for room feed');
      const room = await this.prisma.room.findUnique({ where: { id: params.roomId } });
      if (!room || room.deletedAt) throw new NotFoundException('Room not found');
      if (room.visibility === RoomVisibility.PRIVATE) {
        if (!params.viewerId) throw new ForbiddenException('Authentication required for private room feed');
        await this.assertRoomMember(room.id, params.viewerId);
      }
      whereClause = { ...whereClause, roomId: room.id };
    } else if (params.tab === 'match') {
      if (!params.matchId) throw new BadRequestException('matchId is required for match feed');
      // Only show PUBLIC match posts (never leak private room posts on match feed)
      whereClause = { ...whereClause, matchId: params.matchId, visibility: PostVisibility.PUBLIC };
    } else if (params.tab === 'following') {
      if (!params.viewerId) throw new ForbiddenException('Sign in to view your Following feed');
      const follows = await this.prisma.userFollow.findMany({
        where: { followerId: params.viewerId },
        select: { followingId: true },
      });
      const ids = [params.viewerId, ...follows.map((f) => f.followingId)].filter((id) => !blockedIds.includes(id));
      whereClause = { ...whereClause, authorId: { in: ids }, visibility: PostVisibility.PUBLIC };
    } else {
      // Community chronological feed: STRICTLY PUBLIC posts only (private room posts NEVER leak)
      whereClause = { ...whereClause, visibility: PostVisibility.PUBLIC };
    }

    const posts = await this.prisma.post.findMany({
      where: whereClause,
      include: {
        author: { include: { profile: { include: { favouriteTeam: true } } } },
        room: { select: { id: true, slug: true, name: true, visibility: true } },
        match: { select: { id: true, title: true, matchNumber: true } },
        attachments: { take: 1 },
        reactions: true,
        poll: { include: { options: { include: { votes: true } } } },
        _count: { select: { comments: { where: { deletedAt: null } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });

    const hasMore = posts.length > limit;
    const page = hasMore ? posts.slice(0, limit) : posts;
    const nextCursor = hasMore ? page[page.length - 1]!.id : null;

    return {
      nextCursor,
      items: page.map((p) => this.toPostDto(p, params.viewerId)),
    };
  }

  async createPost(authorId: string, input: CreatePostInput) {
    let visibility: PostVisibility = PostVisibility.PUBLIC;
    let roomId: string | null = input.roomId ?? null;

    if (roomId) {
      const room = await this.prisma.room.findUnique({ where: { id: roomId } });
      if (!room || room.deletedAt) throw new NotFoundException('Room not found');
      await this.assertRoomMember(roomId, authorId);
      // Posts inside PRIVATE rooms are ALWAYS strictly scoped to ROOM visibility
      if (room.visibility === RoomVisibility.PRIVATE) {
        visibility = PostVisibility.ROOM;
      }
    }

    const hashtags = extractHashtags(input.content);
    const mentions = extractMentions(input.content);

    const post = await this.prisma.post.create({
      data: {
        authorId,
        roomId,
        matchId: input.matchId ?? null,
        visibility,
        content: input.content,
        hashtags,
        mentions,
        ...(input.imageUrl
          ? {
              attachments: {
                create: { url: input.imageUrl, mimeType: 'image/external', sizeBytes: 0 },
              },
            }
          : {}),
        ...(input.poll
          ? {
              poll: {
                create: {
                  question: input.poll.question,
                  options: {
                    create: input.poll.options.map((label) => ({ label })),
                  },
                },
              },
            }
          : {}),
      },
      include: {
        author: { include: { profile: { include: { favouriteTeam: true } } } },
        room: { select: { id: true, slug: true, name: true, visibility: true } },
        match: { select: { id: true, title: true, matchNumber: true } },
        attachments: { take: 1 },
        reactions: true,
        poll: { include: { options: { include: { votes: true } } } },
        _count: { select: { comments: { where: { deletedAt: null } } } },
      },
    });

    // Notify mentioned users (never leak private room content to non-members!)
    if (mentions.length > 0) {
      const mentionedUsers = await this.prisma.user.findMany({
        where: { username: { in: mentions }, id: { not: authorId }, deletedAt: null },
        select: { id: true },
      });
      for (const mu of mentionedUsers) {
        if (visibility === PostVisibility.ROOM && roomId) {
          const isMember = await this.prisma.roomMember.findUnique({
            where: { roomId_userId: { roomId, userId: mu.id } },
          });
          if (!isMember || isMember.isBanned) continue;
        }
        await this.notifications.createIfAllowed({
          userId: mu.id,
          type: 'SOCIAL_MENTION',
          prefKey: 'notifySocial',
          title: `@${post.author.username} mentioned you`,
          body: post.content.slice(0, 120),
          linkUrl: roomId && post.room ? `/rooms/${post.room.slug}` : '/feed',
        });
      }
    }

    return { post: this.toPostDto(post, authorId) };
  }

  async deletePost(postId: string, actorId: string, actorRole: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.deletedAt) throw new NotFoundException('Post not found');

    let allowed = post.authorId === actorId || actorRole === 'ADMIN' || actorRole === 'MODERATOR';
    if (!allowed && post.roomId) {
      const rm = await this.prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId: post.roomId, userId: actorId } },
      });
      if (rm && !rm.isBanned && (rm.role === RoomMemberRole.OWNER || rm.role === RoomMemberRole.ADMIN || rm.role === RoomMemberRole.MODERATOR)) {
        allowed = true;
      }
    }
    if (!allowed) throw new ForbiddenException('Not allowed to delete this post');

    await this.prisma.post.update({ where: { id: postId }, data: { deletedAt: new Date() } });
    return { deleted: true };
  }

  async toggleReaction(postId: string, userId: string, emoji: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.deletedAt) throw new NotFoundException('Post not found');
    if (post.visibility === PostVisibility.ROOM && post.roomId) {
      await this.assertRoomMember(post.roomId, userId);
    }

    const existing = await this.prisma.postReaction.findUnique({
      where: { postId_userId_emoji: { postId, userId, emoji } },
    });
    if (existing) {
      await this.prisma.postReaction.delete({ where: { id: existing.id } });
    } else {
      await this.prisma.postReaction.create({ data: { postId, userId, emoji } });
    }

    const all = await this.prisma.postReaction.findMany({ where: { postId } });
    return { reactions: this.summarizeReactions(all, userId) };
  }

  async listComments(postId: string, viewerId?: string | null): Promise<{ items: PostCommentDto[] }> {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.deletedAt) throw new NotFoundException('Post not found');
    if (post.visibility === PostVisibility.ROOM && post.roomId) {
      if (!viewerId) throw new ForbiddenException('Authentication required');
      await this.assertRoomMember(post.roomId, viewerId);
    }

    const rows = await this.prisma.postComment.findMany({
      where: { postId, deletedAt: null },
      include: { author: { include: { profile: { include: { favouriteTeam: true } } } } },
      orderBy: { createdAt: 'asc' },
    });

    const nodeMap = new Map<string, PostCommentDto>();
    const roots: PostCommentDto[] = [];
    for (const r of rows) {
      const node: PostCommentDto = {
        id: r.id,
        postId: r.postId,
        parentId: r.parentId,
        content: r.content,
        createdAt: r.createdAt.toISOString(),
        author: {
          id: r.author.id,
          username: r.author.username,
          displayName: r.author.profile?.displayName ?? r.author.username,
          favouriteTeamCode: r.author.profile?.favouriteTeam?.code ?? null,
        },
        replies: [],
      };
      nodeMap.set(r.id, node);
    }
    for (const node of nodeMap.values()) {
      if (node.parentId && nodeMap.has(node.parentId)) {
        nodeMap.get(node.parentId)!.replies.push(node);
      } else {
        roots.push(node);
      }
    }
    return { items: roots };
  }

  async addComment(postId: string, authorId: string, input: CreateCommentInput) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.deletedAt) throw new NotFoundException('Post not found');
    if (post.visibility === PostVisibility.ROOM && post.roomId) {
      await this.assertRoomMember(post.roomId, authorId);
    }

    const comment = await this.prisma.postComment.create({
      data: {
        postId,
        authorId,
        parentId: input.parentId ?? null,
        content: input.content,
      },
      include: { author: { include: { profile: { include: { favouriteTeam: true } } } } },
    });

    if (post.authorId !== authorId) {
      await this.notifications.createIfAllowed({
        userId: post.authorId,
        type: 'POST_COMMENT',
        prefKey: 'notifySocial',
        title: `@${comment.author.username} replied to your post`,
        body: input.content.slice(0, 120),
        linkUrl: '/feed',
      });
    }

    return { comment };
  }

  async votePoll(pollId: string, userId: string, optionId: string) {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { post: true, options: true },
    });
    if (!poll || poll.post.deletedAt) throw new NotFoundException('Poll not found');
    if (poll.post.visibility === PostVisibility.ROOM && poll.post.roomId) {
      await this.assertRoomMember(poll.post.roomId, userId);
    }
    if (!poll.options.some((o) => o.id === optionId)) {
      throw new BadRequestException('Invalid poll option');
    }

    await this.prisma.pollVote.upsert({
      where: { pollId_userId: { pollId, userId } },
      update: { optionId },
      create: { pollId, userId, optionId },
    });

    const refreshed = await this.prisma.poll.findUniqueOrThrow({
      where: { id: pollId },
      include: { options: { include: { votes: true } } },
    });
    return { poll: this.summarizePoll(refreshed, userId) };
  }

  private async assertRoomMember(roomId: string, userId: string) {
    const member = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!member || member.isBanned) {
      throw new ForbiddenException('Active room membership required');
    }
  }

  private async getBlockedPeerIds(viewerId: string): Promise<string[]> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
    });
    return rows.map((r) => (r.blockerId === viewerId ? r.blockedId : r.blockerId));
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

  private summarizePoll(
    poll: { id: string; question: string; options: Array<{ id: string; label: string; votes: Array<{ userId: string }> }> },
    viewerId?: string | null,
  ) {
    const totalVotes = poll.options.reduce((sum, o) => sum + o.votes.length, 0);
    let myOptionId: string | null = null;
    const options = poll.options.map((o) => {
      if (viewerId && o.votes.some((v) => v.userId === viewerId)) myOptionId = o.id;
      return {
        id: o.id,
        label: o.label,
        votes: o.votes.length,
        percentage: totalVotes > 0 ? Math.round((o.votes.length / totalVotes) * 100) : 0,
      };
    });
    return { id: poll.id, question: poll.question, totalVotes, myOptionId, options };
  }

  private toPostDto(p: any, viewerId?: string | null): PostDto {
    return {
      id: p.id,
      content: p.content,
      visibility: p.visibility,
      hashtags: p.hashtags,
      mentions: p.mentions,
      imageUrl: p.attachments?.[0]?.url ?? null,
      createdAt: p.createdAt.toISOString(),
      author: {
        id: p.author.id,
        username: p.author.username,
        displayName: p.author.profile?.displayName ?? p.author.username,
        favouriteTeamCode: p.author.profile?.favouriteTeam?.code ?? null,
        favouriteTeamColor: p.author.profile?.favouriteTeam?.primaryColor ?? null,
      },
      room: p.room ?? null,
      match: p.match ?? null,
      poll: p.poll ? this.summarizePoll(p.poll, viewerId) : null,
      reactions: this.summarizeReactions(p.reactions ?? [], viewerId),
      commentCount: p._count?.comments ?? 0,
      canDelete: Boolean(viewerId && p.authorId === viewerId),
    };
  }
}
