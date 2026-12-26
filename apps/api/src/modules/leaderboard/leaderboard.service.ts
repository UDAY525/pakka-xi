import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PredictionScope, PredictionStatus, RoomVisibility, SettlementOutcome } from '@pakkaxi/database';
import {
  compareLeaderboardEntries,
  getIsoWeekKey,
  type LeaderboardEntryDto,
  type LeaderboardQueryInput,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class LeaderboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getLeaderboard(query: LeaderboardQueryInput, viewerId?: string | null) {
    const scope = query.scope;
    const period = query.period;
    let roomId: string | null = null;
    let allowedUserIds: Set<string> | null = null;
    let teamFilterCode: string | null = null;

    if (scope === 'ROOM') {
      if (!query.scopeId) throw new BadRequestException('scopeId (roomId or slug) is required for ROOM leaderboard');
      const room = await this.prisma.room.findFirst({
        where: { OR: [{ id: query.scopeId }, { slug: query.scopeId }], deletedAt: null },
        include: { members: { where: { isBanned: false }, select: { userId: true } } },
      });
      if (!room) throw new NotFoundException('Room not found');
      if (room.visibility === RoomVisibility.PRIVATE) {
        if (!viewerId || !room.members.some((m) => m.userId === viewerId)) {
          throw new ForbiddenException('Private room leaderboard requires membership');
        }
      }
      roomId = room.id;
      allowedUserIds = new Set(room.members.map((m) => m.userId));
    } else if (scope === 'FRIENDS') {
      if (!viewerId) throw new ForbiddenException('Sign in to view your Friends leaderboard');
      const follows = await this.prisma.userFollow.findMany({
        where: { followerId: viewerId },
        select: { followingId: true },
      });
      allowedUserIds = new Set([viewerId, ...follows.map((f) => f.followingId)]);
    } else if (scope === 'TEAM_FAN') {
      teamFilterCode = query.scopeId?.toUpperCase() ?? null;
    }

    // Time period cutoff (UTC)
    let sinceDate: Date | null = null;
    const now = new Date();
    if (period === 'WEEKLY') sinceDate = new Date(now.getTime() - 7 * 86400 * 1000);
    else if (period === 'MONTHLY') sinceDate = new Date(now.getTime() - 30 * 86400 * 1000);

    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(allowedUserIds ? { id: { in: Array.from(allowedUserIds) } } : {}),
        ...(teamFilterCode ? { profile: { favouriteTeam: { code: teamFilterCode } } } : {}),
      },
      include: {
        profile: { include: { favouriteTeam: true } },
        achievements: {
          include: { achievement: true },
          orderBy: { unlockedAt: 'desc' },
          take: 3,
        },
      },
    });

    const ledgerRows = await this.prisma.pointsLedger.findMany({
      where: {
        roomId: scope === 'ROOM' ? roomId : null,
        userId: { in: users.map((u) => u.id) },
        ...(sinceDate ? { createdAt: { gte: sinceDate } } : {}),
      },
    });

    const predRows = await this.prisma.prediction.findMany({
      where: {
        userId: { in: users.map((u) => u.id) },
        scope: scope === 'ROOM' ? PredictionScope.ROOM : PredictionScope.GLOBAL,
        roomId: scope === 'ROOM' ? roomId : null,
        status: PredictionStatus.SETTLED,
        deletedAt: null,
        ...(sinceDate ? { submittedAt: { gte: sinceDate } } : {}),
      },
      include: {
        category: true,
        settlements: { orderBy: { revision: 'desc' }, take: 1 },
      },
      orderBy: { submittedAt: 'asc' },
    });

    const ptsMap = new Map<string, number>();
    for (const l of ledgerRows) {
      ptsMap.set(l.userId, (ptsMap.get(l.userId) ?? 0) + l.deltaPoints);
    }

    const statsMap = new Map<
      string,
      { total: number; correct: number; mvpCorrect: number; earliestLockMs: number; streak: number }
    >();
    for (const p of predRows) {
      const s = statsMap.get(p.userId) ?? {
        total: 0,
        correct: 0,
        mvpCorrect: 0,
        earliestLockMs: Number.MAX_SAFE_INTEGER,
        streak: 0,
      };
      s.total++;
      const ok = p.settlements[0]?.outcome === SettlementOutcome.CORRECT;
      if (ok) {
        s.correct++;
        if (p.category.code === 'PLAYER_OF_THE_MATCH') s.mvpCorrect++;
      }
      if (p.category.code === 'MATCH_WINNER') {
        s.streak = ok ? s.streak + 1 : 0;
      }
      const lockMs = (p.lockedAt ?? p.submittedAt).getTime();
      if (lockMs < s.earliestLockMs) s.earliestLockMs = lockMs;
      statsMap.set(p.userId, s);
    }

    const weekKey = getIsoWeekKey(now);
    const snapshots = await this.prisma.leaderboardSnapshot.findMany({
      where: {
        scope: scope === 'ROOM' ? 'ROOM' : 'GLOBAL',
        scopeId: scope === 'ROOM' && roomId ? roomId : 'global',
        periodType: 'WEEKLY',
        periodKey: weekKey,
      },
    });
    const prevRankMap = new Map(snapshots.map((s) => [s.userId, s.previousRank]));

    const computed = users.map((u) => {
      const st = statsMap.get(u.id) ?? { total: 0, correct: 0, mvpCorrect: 0, earliestLockMs: Number.MAX_SAFE_INTEGER, streak: 0 };
      const totalPoints = ptsMap.get(u.id) ?? 0;
      const accuracyPct = st.total > 0 ? Math.round((st.correct / st.total) * 1000) / 10 : 0;
      const topAch = u.achievements[0]?.achievement ?? null;
      return {
        userId: u.id,
        username: u.username,
        displayName: u.profile?.displayName ?? u.username,
        avatarUrl: u.profile?.avatarUrl ?? null,
        favouriteTeam: u.profile?.favouriteTeam
          ? { code: u.profile.favouriteTeam.code, primaryColor: u.profile.favouriteTeam.primaryColor }
          : null,
        topBadge: topAch ? { name: topAch.name, rarity: topAch.rarity } : null,
        totalPoints,
        accuracyPct,
        correctPredictions: st.correct,
        totalPredictions: st.total,
        winningStreak: st.streak,
        correctMvpCount: st.mvpCorrect,
        earliestLockAtMs: st.earliestLockMs,
      };
    });

    computed.sort(compareLeaderboardEntries);

    const items: LeaderboardEntryDto[] = computed.slice(0, query.limit).map((row, idx) => {
      const rank = idx + 1;
      const previousRank = scope === 'GLOBAL' ? (prevRankMap.get(row.userId) ?? null) : null;
      const rankDelta = previousRank !== null ? previousRank - rank : null;
      return {
        rank,
        previousRank,
        rankDelta,
        userId: row.userId,
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        favouriteTeam: row.favouriteTeam,
        topBadge: row.topBadge,
        totalPoints: row.totalPoints,
        accuracyPct: row.accuracyPct,
        correctPredictions: row.correctPredictions,
        totalPredictions: row.totalPredictions,
        winningStreak: row.winningStreak,
        correctMvpCount: row.correctMvpCount,
      };
    });

    return {
      scope,
      scopeId: roomId ?? teamFilterCode ?? 'global',
      period,
      items,
      generatedAt: now.toISOString(),
    };
  }

  async getSnapshots(scope = 'GLOBAL', scopeId = 'global', periodKey?: string) {
    const items = await this.prisma.leaderboardSnapshot.findMany({
      where: {
        scope,
        scopeId,
        ...(periodKey ? { periodKey } : {}),
      },
      include: {
        user: { include: { profile: { include: { favouriteTeam: true } } } },
      },
      orderBy: [{ periodKey: 'desc' }, { rank: 'asc' }],
      take: 50,
    });
    return { items };
  }
}
