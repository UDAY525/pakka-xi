import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PakkaStatus, PredictionStatus } from '@pakkaxi/database';
import {
  getIsoWeekKey,
  PAKKA_CHALLENGE_DEFAULTS,
  type PakkaChallengeStatusDto,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class ChallengesService {
  constructor(private readonly prisma: PrismaService) {}

  getWeeklyAllowance(): number {
    const envVal = Number(process.env.PAKKA_WEEKLY_ALLOWANCE || PAKKA_CHALLENGE_DEFAULTS.WEEKLY_ALLOWANCE);
    return Number.isFinite(envVal) && envVal >= 1 ? Math.floor(envVal) : 1;
  }

  async getMyStatus(userId: string): Promise<PakkaChallengeStatusDto> {
    const season = await this.prisma.season.findFirst({ where: { isActive: true } });
    const weekKey = getIsoWeekKey(new Date());
    const allowance = this.getWeeklyAllowance();

    if (!season) {
      return {
        seasonId: '',
        weekKey,
        weeklyAllowance: allowance,
        usedThisWeek: 0,
        remainingThisWeek: allowance,
        activeChallenge: null,
        history: [],
      };
    }

    const rows = await this.prisma.pakkaChallenge.findMany({
      where: { userId, seasonId: season.id },
      include: {
        prediction: {
          include: {
            match: true,
            selectedTeam: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const activeThisWeek = rows.filter(
      (r) => r.weekKey === weekKey && r.status !== PakkaStatus.REFUNDED,
    );
    const active = activeThisWeek[0] ?? null;

    return {
      seasonId: season.id,
      weekKey,
      weeklyAllowance: allowance,
      usedThisWeek: activeThisWeek.length,
      remainingThisWeek: Math.max(0, allowance - activeThisWeek.length),
      activeChallenge: active
        ? {
            id: active.id,
            predictionId: active.predictionId,
            matchId: active.prediction.matchId,
            matchTitle: active.prediction.match.title,
            selectedTeamCode: active.prediction.selectedTeam?.code ?? null,
            status: active.status as PakkaChallengeStatusDto['history'][number]['status'],
          }
        : null,
      history: rows.map((r) => ({
        id: r.id,
        weekKey: r.weekKey,
        matchId: r.prediction.matchId,
        matchTitle: r.prediction.match.title,
        selectedTeamCode: r.prediction.selectedTeam?.code ?? null,
        status: r.status as PakkaChallengeStatusDto['history'][number]['status'],
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async activate(userId: string, predictionId: string) {
    const allowance = this.getWeeklyAllowance();

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const pred = await tx.prediction.findUnique({
          where: { id: predictionId },
          include: {
            category: true,
            match: true,
            pakkaChallenge: true,
          },
        });
        if (!pred || pred.deletedAt) throw new NotFoundException('Prediction not found');
        if (pred.userId !== userId) throw new ForbiddenException('You can only boost your own prediction');
        if (pred.category.code !== 'MATCH_WINNER') {
          throw new BadRequestException('Pakka Challenge can only be activated on Match Winner predictions');
        }
        if (
          Date.now() >= pred.match.lockAtUtc.getTime() ||
          pred.status !== PredictionStatus.OPEN ||
          ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(pred.match.status)
        ) {
          throw new ConflictException('LOCKED: Match prediction is already locked');
        }
        if (pred.isPakkaChallenge || pred.pakkaChallenge) {
          return { alreadyActive: true, predictionId };
        }

        const weekKey = getIsoWeekKey(pred.match.startTimeUtc);
        const existingInWeek = await tx.pakkaChallenge.findMany({
          where: { userId, seasonId: pred.match.seasonId, weekKey },
        });
        const nonRefunded = existingInWeek.filter((c) => c.status !== PakkaStatus.REFUNDED);
        if (nonRefunded.length >= allowance) {
          throw new ConflictException(
            `Weekly Pakka Challenge limit reached (${allowance}/${allowance} used for ${weekKey})`,
          );
        }

        // Find first free positive slot (1..allowance)
        const takenSlots = new Set(nonRefunded.map((c) => c.slotNumber));
        let slotNumber = 1;
        while (takenSlots.has(slotNumber)) slotNumber++;

        // Ensure no refunded row occupies the target slotNumber
        const refundedBlocker = existingInWeek.find(
          (c) => c.status === PakkaStatus.REFUNDED && c.slotNumber === slotNumber,
        );
        if (refundedBlocker) {
          const maxSlot = existingInWeek.reduce((m, c) => Math.max(m, c.slotNumber), 100);
          await tx.pakkaChallenge.update({
            where: { id: refundedBlocker.id },
            data: { slotNumber: maxSlot + 1 },
          });
        }

        const challenge = await tx.pakkaChallenge.create({
          data: {
            userId,
            seasonId: pred.match.seasonId,
            weekKey,
            slotNumber,
            predictionId: pred.id,
            status: PakkaStatus.USED,
          },
        });

        await tx.prediction.update({
          where: { id: pred.id },
          data: { isPakkaChallenge: true },
        });

        return { alreadyActive: false, challenge };
      });

      return { ok: true, ...result };
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('Weekly Pakka Challenge slot already claimed concurrently');
      }
      throw err;
    }
  }

  async deactivate(userId: string, predictionId: string) {
    await this.prisma.$transaction(async (tx) => {
      const pred = await tx.prediction.findUnique({
        where: { id: predictionId },
        include: { match: true, pakkaChallenge: true },
      });
      if (!pred || pred.deletedAt) throw new NotFoundException('Prediction not found');
      if (pred.userId !== userId) throw new ForbiddenException('Not your prediction');
      if (
        Date.now() >= pred.match.lockAtUtc.getTime() ||
        pred.status !== PredictionStatus.OPEN ||
        ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(pred.match.status)
      ) {
        throw new ConflictException('LOCKED: Cannot deactivate Pakka Challenge after lock');
      }
      if (pred.pakkaChallenge) {
        await tx.pakkaChallenge.delete({ where: { id: pred.pakkaChallenge.id } });
      }
      await tx.prediction.update({
        where: { id: pred.id },
        data: { isPakkaChallenge: false },
      });
    });
    return { ok: true, deactivated: true };
  }
}
