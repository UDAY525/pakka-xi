import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { PakkaStatus, PredictionScope, PredictionStatus, SettlementOutcome } from '@pakkaxi/database';
import type { AchievementCollectionItemDto, AchievementRarity } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class AchievementsService {
  private readonly logger = new Logger(AchievementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly notifications: NotificationsService,
  ) {}

  async listCatalog() {
    const items = await this.prisma.achievement.findMany({
      where: { isActive: true },
      orderBy: [{ rarity: 'asc' }, { name: 'asc' }],
    });
    return { items };
  }

  async getMyCollection(userId: string): Promise<{ items: AchievementCollectionItemDto[] }> {
    const [catalog, earned, progressRows, profile] = await Promise.all([
      this.prisma.achievement.findMany({
        where: { isActive: true },
        orderBy: [{ rarity: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.userAchievement.findMany({ where: { userId } }),
      this.prisma.achievementProgress.findMany({ where: { userId } }),
      this.prisma.userProfile.findUnique({ where: { userId } }),
    ]);

    const earnedMap = new Map(earned.map((e) => [e.achievementId, e]));
    const progMap = new Map(progressRows.map((p) => [p.achievementId, p.currentValue]));
    const showcased = new Set(profile?.showcasedCardIds ?? []);

    return {
      items: catalog.map((a) => {
        const ua = earnedMap.get(a.id);
        return {
          id: a.id,
          code: a.code,
          name: a.name,
          description: a.description,
          rarity: a.rarity as AchievementRarity,
          artworkKey: a.artworkKey,
          targetValue: a.targetValue,
          currentValue: ua ? a.targetValue : Math.min(progMap.get(a.id) ?? 0, a.targetValue),
          unlocked: Boolean(ua),
          unlockedAt: ua?.unlockedAt.toISOString() ?? null,
          isShowcased: showcased.has(a.id),
        };
      }),
    };
  }

  async updateShowcase(userId: string, achievementIds: string[]) {
    const uniqueIds = Array.from(new Set(achievementIds)).slice(0, 4);
    if (uniqueIds.length > 0) {
      const earned = await this.prisma.userAchievement.findMany({
        where: { userId, achievementId: { in: uniqueIds } },
        select: { achievementId: true },
      });
      if (earned.length !== uniqueIds.length) {
        throw new BadRequestException('You can only showcase cards you have unlocked');
      }
    }
    await this.prisma.userProfile.update({
      where: { userId },
      data: { showcasedCardIds: uniqueIds },
    });
    return { showcasedCardIds: uniqueIds };
  }

  /**
   * Event-driven, idempotent evaluator for all 14 PakkaXI achievements.
   */
  async evaluateUser(userId: string): Promise<string[]> {
    const season = await this.prisma.season.findFirst({ where: { isActive: true } });
    if (!season) return [];

    const [catalog, profile, allGlobalPreds, pakkaWins, existingEarned, weeklySnaps] = await Promise.all([
      this.prisma.achievement.findMany({ where: { isActive: true } }),
      this.prisma.userProfile.findUnique({ where: { userId } }),
      this.prisma.prediction.findMany({
        where: { userId, scope: PredictionScope.GLOBAL, deletedAt: null },
        include: {
          category: true,
          settlements: { orderBy: { revision: 'desc' }, take: 1 },
        },
        orderBy: { submittedAt: 'asc' },
      }),
      this.prisma.pakkaChallenge.count({ where: { userId, seasonId: season.id, status: PakkaStatus.WON } }),
      this.prisma.userAchievement.findMany({ where: { userId, seasonId: season.id } }),
      this.prisma.leaderboardSnapshot.findMany({ where: { userId, scope: 'GLOBAL' } }),
    ]);

    const alreadyUnlocked = new Set(existingEarned.map((e) => e.achievementId));
    const settled = allGlobalPreds.filter((p) => p.status === PredictionStatus.SETTLED);
    const settledWinners = settled.filter((p) => p.category.code === 'MATCH_WINNER');
    const correctWinners = settledWinners.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT);
    const correctAny = settled.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT);
    const correctMvps = settled.filter(
      (p) => p.category.code === 'PLAYER_OF_THE_MATCH' && p.settlements[0]?.outcome === SettlementOutcome.CORRECT,
    );

    // Streak & Jinx calculations
    let winRun = 0;
    let bestWinRun = 0;
    let lossRun = 0;
    let worstLossRun = 0;
    for (const p of settledWinners) {
      if (p.settlements[0]?.outcome === SettlementOutcome.CORRECT) {
        winRun++;
        lossRun = 0;
        if (winRun > bestWinRun) bestWinRun = winRun;
      } else {
        lossRun++;
        winRun = 0;
        if (lossRun > worstLossRun) worstLossRun = lossRun;
      }
    }

    // Loyal Fan & Delulu Fan (favourite team picks)
    const favTeamId = profile?.favouriteTeamId ?? null;
    const favPicks = favTeamId
      ? allGlobalPreds.filter((p) => p.category.code === 'MATCH_WINNER' && p.selectedTeamId === favTeamId)
      : [];
    const favLost = favPicks.filter(
      (p) => p.status === PredictionStatus.SETTLED && p.settlements[0]?.outcome === SettlementOutcome.INCORRECT,
    ).length;

    // Script Writer: Winner + MVP + Top Scorer + Top Wicket-Taker all correct in one match
    const byMatch = new Map<string, Set<string>>();
    for (const p of settled) {
      if (p.settlements[0]?.outcome === SettlementOutcome.CORRECT) {
        const set = byMatch.get(p.matchId) ?? new Set<string>();
        set.add(p.category.code);
        byMatch.set(p.matchId, set);
      }
    }
    const scriptWriterHit = Array.from(byMatch.values()).some(
      (s) =>
        s.has('MATCH_WINNER') &&
        s.has('PLAYER_OF_THE_MATCH') &&
        s.has('HIGHEST_RUN_SCORER') &&
        s.has('HIGHEST_WICKET_TAKER'),
    )
      ? 1
      : 0;

    // Comeback King: climbed >= 10 places in any weekly snapshot
    const maxClimb = weeklySnaps.reduce((mx, s) => {
      const climb = s.previousRank !== null ? s.previousRank - s.rank : 0;
      return Math.max(mx, climb);
    }, 0);

    // Accuracy >= 75% across >= 20 settled winner picks
    const winnerAccPct = settledWinners.length > 0 ? (correctWinners.length / settledWinners.length) * 100 : 0;
    const cricketGuruUnlocked = settledWinners.length >= 20 && winnerAccPct >= 75 ? 20 : Math.min(settledWinners.length, 19);

    const progressMap: Record<string, number> = {
      ROOKIE_PREDICTOR: allGlobalPreds.length,
      FIRST_BLOOD: correctAny.length,
      LOYAL_FAN: favPicks.length,
      CRICKET_GURU: cricketGuruUnlocked,
      MVP_HUNTER: correctMvps.length,
      HAT_TRICK_HERO: bestWinRun,
      UNSTOPPABLE: bestWinRun,
      JINX_MASTER: worstLossRun,
      DELULU_FAN: favLost,
      SCRIPT_WRITER: scriptWriterHit,
      PAKKA_LEGEND: pakkaWins,
      COMEBACK_KING: Math.max(0, maxClimb),
      ROOM_DOMINATOR: 0, // Awarded at season end / room close
      IPL_ORACLE: 0, // Awarded at season end
    };

    const newlyUnlocked: string[] = [];

    for (const ach of catalog) {
      const curr = progressMap[ach.code] ?? 0;
      await this.prisma.achievementProgress.upsert({
        where: { userId_achievementId: { userId, achievementId: ach.id } },
        update: { currentValue: curr, targetValue: ach.targetValue },
        create: { userId, achievementId: ach.id, currentValue: curr, targetValue: ach.targetValue },
      });

      if (curr >= ach.targetValue && !alreadyUnlocked.has(ach.id)) {
        await this.prisma.userAchievement.upsert({
          where: { userId_achievementId_seasonId: { userId, achievementId: ach.id, seasonId: season.id } },
          update: {},
          create: { userId, achievementId: ach.id, seasonId: season.id, statsJson: { value: curr } },
        });
        newlyUnlocked.push(ach.code);
        this.events.emit('AchievementUnlocked', { userId, achievementCode: ach.code, rarity: ach.rarity });
        await this.notifications.createIfAllowed({
          userId,
          type: 'ACHIEVEMENT_UNLOCKED',
          prefKey: 'notifyAchievements',
          title: `Card Unlocked: ${ach.name}`,
          body: `${ach.rarity} — ${ach.description}`,
          linkUrl: '/cards',
        });
      }
    }

    if (newlyUnlocked.length > 0) {
      this.logger.log(`User ${userId} unlocked achievements: ${newlyUnlocked.join(', ')}`);
    }
    return newlyUnlocked;
  }

  @OnEvent('PredictionSettled')
  async onPredictionSettled(report: { matchId: string }) {
    const users = await this.prisma.prediction.findMany({
      where: { matchId: report.matchId, scope: PredictionScope.GLOBAL, deletedAt: null },
      select: { userId: true },
      distinct: ['userId'],
    });
    for (const u of users) {
      await this.evaluateUser(u.userId);
    }
  }
}
