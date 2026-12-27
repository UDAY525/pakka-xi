import { Injectable, NotFoundException } from '@nestjs/common';
import { PakkaStatus, PredictionScope, PredictionStatus, SettlementOutcome } from '@pakkaxi/database';
import type { AchievementRarity, RivalryTitle, SeasonWrappedDto } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

export function chooseFunSeasonTitle(params: {
  totalPredictions: number;
  accuracyPct: number;
  bestStreak: number;
  pakkaWon: number;
  favWinRate: number;
  favPicks: number;
}): string {
  if (params.totalPredictions === 0) return 'Fresh Crease Rookie';
  if (params.pakkaWon >= 2) return 'Bold Pakka Challenger';
  if (params.bestStreak >= 5) return 'Unstoppable Streak Machine';
  if (params.accuracyPct >= 75) return 'Pakka Cricket Prophet';
  if (params.favPicks >= 3 && params.favWinRate < 40) return 'Heart-Over-Head Superfan';
  if (params.accuracyPct >= 55) return 'Sharp Match Reader';
  return 'Chaos Enthusiast';
}

@Injectable()
export class SeasonSummaryService {
  constructor(private readonly prisma: PrismaService) {}

  async getWrapped(userId: string, seasonIdOrActive: string): Promise<SeasonWrappedDto> {
    const season =
      seasonIdOrActive === 'active'
        ? await this.prisma.season.findFirst({ where: { isActive: true } })
        : await this.prisma.season.findUnique({ where: { id: seasonIdOrActive } });
    if (!season) throw new NotFoundException('Season not found');

    const [profile, totalPlayers, globalLedger, globalPreds, pakkaRows, earnedCards, rivalries] =
      await Promise.all([
        this.prisma.userProfile.findUnique({
          where: { userId },
          include: { favouriteTeam: true },
        }),
        this.prisma.user.count({ where: { deletedAt: null } }),
        this.prisma.pointsLedger.aggregate({
          where: { userId, roomId: null },
          _sum: { deltaPoints: true },
        }),
        this.prisma.prediction.findMany({
          where: { userId, scope: PredictionScope.GLOBAL, deletedAt: null, match: { seasonId: season.id } },
          include: {
            category: true,
            settlements: { orderBy: { revision: 'desc' }, take: 1 },
          },
          orderBy: { submittedAt: 'asc' },
        }),
        this.prisma.pakkaChallenge.findMany({
          where: { userId, seasonId: season.id },
        }),
        this.prisma.userAchievement.findMany({
          where: { userId, seasonId: season.id },
          include: { achievement: true },
          orderBy: { unlockedAt: 'desc' },
        }),
        this.prisma.rivalry.findMany({
          where: { OR: [{ userAId: userId }, { userBId: userId }], roomId: null },
          include: {
            userA: { include: { profile: true } },
            userB: { include: { profile: true } },
          },
          orderBy: { matchesTogether: 'desc' },
          take: 1,
        }),
      ]);

    const settled = globalPreds.filter((p) => p.status === PredictionStatus.SETTLED);
    const correct = settled.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT);
    const accuracyPct = settled.length > 0 ? Math.round((correct.length / settled.length) * 1000) / 10 : 0;
    const totalPoints = globalLedger._sum.deltaPoints ?? 0;

    const higherCount = await this.prisma.userProfile.count({
      where: { totalPoints: { gt: profile?.totalPoints ?? totalPoints } },
    });

    // Best streak on MATCH_WINNER
    let run = 0;
    let bestStreak = 0;
    for (const p of settled.filter((x) => x.category.code === 'MATCH_WINNER')) {
      if (p.settlements[0]?.outcome === SettlementOutcome.CORRECT) {
        run++;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }

    // Favourite team performance
    const favId = profile?.favouriteTeamId ?? null;
    const favPicks = favId
      ? settled.filter((p) => p.category.code === 'MATCH_WINNER' && p.selectedTeamId === favId)
      : [];
    const favCorrect = favPicks.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT).length;
    const favWinRate = favPicks.length > 0 ? Math.round((favCorrect / favPicks.length) * 100) : 0;

    // Best category
    const catBuckets = new Map<string, { code: string; label: string; total: number; correct: number }>();
    for (const p of settled) {
      const b = catBuckets.get(p.category.code) ?? {
        code: p.category.code,
        label: p.category.label,
        total: 0,
        correct: 0,
      };
      b.total++;
      if (p.settlements[0]?.outcome === SettlementOutcome.CORRECT) b.correct++;
      catBuckets.set(p.category.code, b);
    }
    const bestCatRow = Array.from(catBuckets.values())
      .map((b) => ({ ...b, accuracyPct: Math.round((b.correct / b.total) * 1000) / 10 }))
      .sort((a, b) => b.accuracyPct - a.accuracyPct || b.correct - a.correct)[0] ?? null;

    const pakka = {
      used: pakkaRows.length,
      won: pakkaRows.filter((r) => r.status === PakkaStatus.WON).length,
      lost: pakkaRows.filter((r) => r.status === PakkaStatus.LOST).length,
      refunded: pakkaRows.filter((r) => r.status === PakkaStatus.REFUNDED).length,
    };

    const topRiv = rivalries[0];
    const opp = topRiv ? (topRiv.userAId === userId ? topRiv.userB : topRiv.userA) : null;

    const funTitle = chooseFunSeasonTitle({
      totalPredictions: settled.length,
      accuracyPct,
      bestStreak,
      pakkaWon: pakka.won,
      favWinRate,
      favPicks: favPicks.length,
    });

    const dto: SeasonWrappedDto = {
      seasonId: season.id,
      seasonName: season.name,
      year: season.year,
      funTitle,
      generatedAt: new Date().toISOString(),
      stats: {
        totalPredictions: settled.length,
        correctPredictions: correct.length,
        accuracyPct,
        totalPoints,
        globalRank: higherCount + 1,
        totalPlayers,
        bestStreak,
        favouriteTeamCode: profile?.favouriteTeam?.code ?? null,
        favouriteTeamName: profile?.favouriteTeam?.name ?? null,
        favouriteTeamPicks: favPicks.length,
        favouriteTeamWinRate: favWinRate,
        bestCategory: bestCatRow
          ? { code: bestCatRow.code, label: bestCatRow.label, accuracyPct: bestCatRow.accuracyPct, correct: bestCatRow.correct }
          : null,
        biggestRivalry:
          topRiv && opp
            ? {
                username: opp.username,
                displayName: opp.profile?.displayName ?? opp.username,
                matchesTogether: topRiv.matchesTogether,
                title: (topRiv.title as RivalryTitle) ?? 'Arch Rival',
              }
            : null,
        pakka,
      },
      earnedCards: earnedCards.map((e) => ({
        id: e.achievement.id,
        code: e.achievement.code,
        name: e.achievement.name,
        rarity: e.achievement.rarity as AchievementRarity,
        unlockedAt: e.unlockedAt.toISOString(),
      })),
      previousSeasonComparison: null,
    };

    await this.prisma.seasonSummary.upsert({
      where: { userId_seasonId: { userId, seasonId: season.id } },
      update: { summaryJson: dto as never, funTitle, generatedAt: new Date() },
      create: { userId, seasonId: season.id, summaryJson: dto as never, funTitle },
    });

    return dto;
  }
}
