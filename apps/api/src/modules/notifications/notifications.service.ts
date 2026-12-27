import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { NotificationDto, NotificationPrefsDto, UpdateNotificationPrefsInput } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, cursor?: string, limit = 25) {
    const items = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const unreadCount = await this.prisma.notification.count({
      where: { userId, readAt: null },
    });

    const hasMore = items.length > limit;
    const page = hasMore ? items.slice(0, limit) : items;
    const nextCursor = hasMore ? page[page.length - 1]!.id : null;

    return {
      unreadCount,
      nextCursor,
      items: page.map((n): NotificationDto => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        linkUrl: n.linkUrl,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markRead(userId: string, notificationId?: string) {
    const now = new Date();
    if (notificationId) {
      await this.prisma.notification.updateMany({
        where: { id: notificationId, userId, readAt: null },
        data: { readAt: now },
      });
    } else {
      await this.prisma.notification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: now },
      });
    }
    const unreadCount = await this.prisma.notification.count({
      where: { userId, readAt: null },
    });
    return { ok: true, unreadCount };
  }

  async getPreferences(userId: string): Promise<NotificationPrefsDto> {
    const prefs = await this.prisma.userPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    return {
      notifyMatchStart: prefs.notifyMatchStart,
      notifyDeadlines: prefs.notifyDeadlines,
      notifyPlayingXI: prefs.notifyPlayingXI,
      notifyIneligible: prefs.notifyIneligible,
      notifySettlement: prefs.notifySettlement,
      notifyRankChange: prefs.notifyRankChange,
      notifyAchievements: prefs.notifyAchievements,
      notifySocial: prefs.notifySocial,
    };
  }

  async updatePreferences(userId: string, input: UpdateNotificationPrefsInput): Promise<NotificationPrefsDto> {
    const prefs = await this.prisma.userPreference.upsert({
      where: { userId },
      update: input,
      create: { userId, ...input },
    });
    return {
      notifyMatchStart: prefs.notifyMatchStart,
      notifyDeadlines: prefs.notifyDeadlines,
      notifyPlayingXI: prefs.notifyPlayingXI,
      notifyIneligible: prefs.notifyIneligible,
      notifySettlement: prefs.notifySettlement,
      notifyRankChange: prefs.notifyRankChange,
      notifyAchievements: prefs.notifyAchievements,
      notifySocial: prefs.notifySocial,
    };
  }

  /**
   * Respects granular user notification preferences before persisting in-app notification.
   */
  async createIfAllowed(params: {
    userId: string;
    type: string;
    prefKey: keyof NotificationPrefsDto;
    title: string;
    body: string;
    linkUrl?: string;
    metaJson?: Record<string, unknown>;
  }) {
    const prefs = await this.getPreferences(params.userId);
    if (!prefs[params.prefKey]) return null;

    return this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        linkUrl: params.linkUrl ?? null,
        metaJson: (params.metaJson ?? undefined) as never,
      },
    });
  }

  @OnEvent('PredictionSettled')
  async onPredictionSettled(report: { matchId: string; revision: number; evaluatedCount: number }) {
    if (!report.evaluatedCount) return;
    const match = await this.prisma.match.findUnique({ where: { id: report.matchId } });
    if (!match) return;

    const ledgerUsers = await this.prisma.pointsLedger.findMany({
      where: { matchId: report.matchId, roomId: null },
      select: { userId: true },
      distinct: ['userId'],
    });
    for (const row of ledgerUsers) {
      const agg = await this.prisma.pointsLedger.aggregate({
        where: { matchId: report.matchId, userId: row.userId, roomId: null },
        _sum: { deltaPoints: true },
      });
      const pts = agg._sum.deltaPoints ?? 0;
      await this.createIfAllowed({
        userId: row.userId,
        type: 'PREDICTION_SETTLED',
        prefKey: 'notifySettlement',
        title: `${match.title} settled (rev ${report.revision})`,
        body: `Your net global points update for Match #${match.matchNumber}: ${pts >= 0 ? '+' : ''}${pts} pts.`,
        linkUrl: `/matches/${match.id}`,
      });
    }
  }
}
