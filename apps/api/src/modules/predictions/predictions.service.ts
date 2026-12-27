import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PredictionScope, PredictionStatus, RoomVisibility } from '@pakkaxi/database';
import type {
  CopyGlobalPredictionsInput,
  MyPredictionDto,
  PredictionCategoryCode,
  RevealCategoryDto,
  RevealDistributionOption,
  SubmitPredictionsInput,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class PredictionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  async listCategories() {
    const cats = await this.prisma.predictionCategory.findMany({
      where: { isActive: true },
      include: { scoringRules: { orderBy: { version: 'desc' }, take: 1 } },
      orderBy: { defaultPoints: 'desc' },
    });
    return {
      items: cats.map((c) => ({
        id: c.id,
        code: c.code as PredictionCategoryCode,
        label: c.label,
        targetType: c.targetType as 'TEAM' | 'PLAYER',
        defaultPoints: c.scoringRules[0]?.points ?? c.defaultPoints,
        lockRule: c.lockRule as 'PRE_TOSS' | 'PRE_MATCH',
        version: c.scoringRules[0]?.version ?? 1,
      })),
    };
  }

  getCategoryLockTime(match: { tossTimeUtc: Date; lockAtUtc: Date }, lockRule: string): Date {
    return lockRule === 'PRE_TOSS' ? match.tossTimeUtc : match.lockAtUtc;
  }

  async getMyPredictions(
    userId: string,
    matchId: string,
    scope: 'GLOBAL' | 'ROOM' = 'GLOBAL',
    roomId?: string | null,
  ): Promise<{ items: MyPredictionDto[] }> {
    const match = await this.prisma.match.findUnique({ where: { id: matchId } });
    if (!match) throw new NotFoundException('Match not found');

    const resolvedRoomId = scope === 'ROOM' ? roomId ?? null : null;
    if (scope === 'ROOM') {
      if (!resolvedRoomId) throw new BadRequestException('roomId is required when scope=ROOM');
      await this.assertRoomMember(resolvedRoomId, userId);
    }

    const preds = await this.prisma.prediction.findMany({
      where: {
        userId,
        matchId,
        scope: scope as PredictionScope,
        roomId: resolvedRoomId,
        deletedAt: null,
      },
      include: {
        category: true,
        selectedTeam: true,
        selectedPlayer: true,
        settlements: { orderBy: { revision: 'desc' }, take: 1 },
      },
    });

    const now = Date.now();
    return {
      items: preds.map((p) => {
        const lockAt = this.getCategoryLockTime(match, p.category.lockRule);
        const latest = p.settlements[0];
        return {
          id: p.id,
          categoryCode: p.category.code as PredictionCategoryCode,
          categoryLabel: p.category.label,
          scope: p.scope as 'GLOBAL' | 'ROOM',
          roomId: p.roomId,
          selectedTeamId: p.selectedTeamId,
          selectedTeamCode: p.selectedTeam?.code ?? null,
          selectedPlayerId: p.selectedPlayerId,
          selectedPlayerName: p.selectedPlayer?.fullName ?? null,
          status: p.status as MyPredictionDto['status'],
          isLocked: now >= lockAt.getTime() || p.status === PredictionStatus.LOCKED || p.status === PredictionStatus.SETTLED || p.status === PredictionStatus.VOID,
          isPakkaChallenge: p.isPakkaChallenge,
          submittedAt: p.submittedAt.toISOString(),
          lockedAt: p.lockedAt?.toISOString() ?? null,
          settlement: latest
            ? {
                outcome: latest.outcome as 'CORRECT' | 'INCORRECT' | 'VOID',
                awardedPoints: latest.awardedPoints,
                revision: latest.revision,
              }
            : null,
        };
      }),
    };
  }

  async submitPredictions(userId: string, matchId: string, input: SubmitPredictionsInput) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { playingXI: true },
    });
    if (!match) throw new NotFoundException('Match not found');

    const resolvedRoomId = input.scope === 'ROOM' ? input.roomId ?? null : null;
    if (input.scope === 'ROOM') {
      if (!resolvedRoomId) throw new BadRequestException('roomId is required when scope=ROOM');
      await this.assertRoomMember(resolvedRoomId, userId);
    }

    const categories = await this.prisma.predictionCategory.findMany({ where: { isActive: true } });
    const catByCode = new Map(categories.map((c) => [c.code, c]));

    const squads = await this.prisma.teamSquad.findMany({
      where: { seasonId: match.seasonId, teamId: { in: [match.homeTeamId, match.awayTeamId] } },
      select: { playerId: true },
    });
    const validPlayerIds = new Set(squads.map((s) => s.playerId));
    const confirmedXiIds = match.playingXiConfirmed
      ? new Set(match.playingXI.filter((x) => x.isConfirmed).map((x) => x.playerId))
      : null;

    const now = new Date();
    const saved: string[] = [];
    const warnings: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const pick of input.picks) {
        const cat = catByCode.get(pick.categoryCode);
        if (!cat) throw new BadRequestException(`Unknown category: ${pick.categoryCode}`);

        // Authoritative backend UTC lock check — never trust frontend countdown timers
        const lockAt = this.getCategoryLockTime(match, cat.lockRule);
        if (now.getTime() >= lockAt.getTime() || ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(match.status)) {
          throw new ConflictException(`LOCKED: ${cat.label} predictions closed at ${lockAt.toISOString()}`);
        }

        let selectedTeamId: string | null = null;
        let selectedPlayerId: string | null = null;
        let nextStatus: PredictionStatus = PredictionStatus.OPEN;

        if (cat.targetType === 'TEAM') {
          if (!pick.selectedTeamId || (pick.selectedTeamId !== match.homeTeamId && pick.selectedTeamId !== match.awayTeamId)) {
            throw new BadRequestException(`${cat.label} must be one of the two playing teams`);
          }
          selectedTeamId = pick.selectedTeamId;
        } else {
          if (!pick.selectedPlayerId || !validPlayerIds.has(pick.selectedPlayerId)) {
            throw new BadRequestException(`${cat.label} player must belong to either team squad`);
          }
          selectedPlayerId = pick.selectedPlayerId;
          if (confirmedXiIds && !confirmedXiIds.has(selectedPlayerId)) {
            nextStatus = PredictionStatus.INELIGIBLE;
            warnings.push(`${cat.label}: selected player is not in the confirmed Playing XI / Impact Player list.`);
          }
        }

        const existing = await tx.prediction.findFirst({
          where: {
            userId,
            matchId,
            scope: input.scope as PredictionScope,
            roomId: resolvedRoomId,
            categoryId: cat.id,
            deletedAt: null,
          },
        });

        if (existing) {
          const updated = await tx.prediction.update({
            where: { id: existing.id },
            data: {
              selectedTeamId,
              selectedPlayerId,
              status: nextStatus,
              submittedAt: now,
            },
          });
          saved.push(updated.id);
        } else {
          const created = await tx.prediction.create({
            data: {
              userId,
              matchId,
              roomId: resolvedRoomId,
              scope: input.scope as PredictionScope,
              categoryId: cat.id,
              selectedTeamId,
              selectedPlayerId,
              status: nextStatus,
              submittedAt: now,
            },
          });
          saved.push(created.id);
        }
      }
    });

    const latest = await this.getMyPredictions(userId, matchId, input.scope, resolvedRoomId);
    return { savedCount: saved.length, warnings, items: latest.items };
  }

  async copyGlobalToRooms(userId: string, matchId: string, input: CopyGlobalPredictionsInput) {
    const match = await this.prisma.match.findUnique({ where: { id: matchId } });
    if (!match) throw new NotFoundException('Match not found');

    const globalPicks = await this.prisma.prediction.findMany({
      where: { userId, matchId, scope: PredictionScope.GLOBAL, roomId: null, deletedAt: null },
      include: { category: true },
    });
    if (globalPicks.length === 0) {
      throw new BadRequestException('No global predictions found for this match to copy');
    }

    const now = Date.now();
    const openGlobalPicks = globalPicks.filter(
      (p) => now < this.getCategoryLockTime(match, p.category.lockRule).getTime(),
    );
    if (openGlobalPicks.length === 0) {
      throw new ConflictException('All prediction categories for this match are already locked');
    }

    const copiedRooms: string[] = [];
    const skippedRooms: string[] = [];

    for (const roomId of input.roomIds) {
      const member = await this.prisma.roomMember.findUnique({
        where: { roomId_userId: { roomId, userId } },
      });
      if (!member || member.isBanned) {
        skippedRooms.push(roomId);
        continue;
      }
      await this.submitPredictions(userId, matchId, {
        scope: 'ROOM',
        roomId,
        picks: openGlobalPicks.map((p) => ({
          categoryCode: p.category.code as PredictionCategoryCode,
          selectedTeamId: p.selectedTeamId,
          selectedPlayerId: p.selectedPlayerId,
        })),
      });
      copiedRooms.push(roomId);
    }

    return {
      copiedRooms,
      skippedRooms,
      copiedCategories: openGlobalPicks.map((p) => p.category.code),
    };
  }

  /**
   * STRICT hidden-before-lock reveal endpoint.
   * Zero individual picks AND zero aggregate percentages are returned while now() < lockAtUtc.
   */
  async getReveal(
    matchId: string,
    scope: 'GLOBAL' | 'ROOM' = 'GLOBAL',
    roomId?: string | null,
    viewerId?: string | null,
  ): Promise<{ categories: RevealCategoryDto[] }> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { homeTeam: true, awayTeam: true },
    });
    if (!match) throw new NotFoundException('Match not found');

    const resolvedRoomId = scope === 'ROOM' ? roomId ?? null : null;
    if (scope === 'ROOM') {
      if (!resolvedRoomId) throw new BadRequestException('roomId is required for ROOM reveal');
      const room = await this.prisma.room.findUnique({ where: { id: resolvedRoomId } });
      if (!room || room.deletedAt) throw new NotFoundException('Room not found');
      if (room.visibility === RoomVisibility.PRIVATE) {
        if (!viewerId) throw new ForbiddenException('Private room requires authentication');
        await this.assertRoomMember(resolvedRoomId, viewerId);
      }
    }

    const friendIds = viewerId
      ? new Set(
          (
            await this.prisma.userFollow.findMany({
              where: { followerId: viewerId },
              select: { followingId: true },
            })
          ).map((f) => f.followingId),
        )
      : new Set<string>();

    const categories = await this.prisma.predictionCategory.findMany({
      where: { isActive: true },
      orderBy: { defaultPoints: 'desc' },
    });

    const now = Date.now();
    const results: RevealCategoryDto[] = [];

    for (const cat of categories) {
      const lockAt = this.getCategoryLockTime(match, cat.lockRule);
      const isLocked =
        now >= lockAt.getTime() ||
        ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(match.status);

      if (!isLocked) {
        // NEVER reveal picks or aggregate percentages before lock!
        results.push({
          categoryCode: cat.code as PredictionCategoryCode,
          categoryLabel: cat.label,
          lockAtUtc: lockAt.toISOString(),
          isLocked: false,
          hidden: true,
          totalPicks: 0,
          distribution: [],
          picks: [],
        });
        continue;
      }

      const preds = await this.prisma.prediction.findMany({
        where: {
          matchId,
          scope: scope as PredictionScope,
          roomId: resolvedRoomId,
          categoryId: cat.id,
          deletedAt: null,
        },
        include: {
          user: { include: { profile: { include: { favouriteTeam: true } } } },
          selectedTeam: true,
          selectedPlayer: true,
          settlements: { orderBy: { revision: 'desc' }, take: 1 },
        },
        orderBy: { submittedAt: 'asc' },
      });

      const counts = new Map<string, { label: string; subLabel?: string; color?: string; count: number }>();
      const picks = preds.map((p) => {
        const selectionId = p.selectedTeamId ?? p.selectedPlayerId ?? 'unknown';
        const selectionLabel = p.selectedTeam?.shortName ?? p.selectedPlayer?.fullName ?? 'Unknown';
        const color = p.selectedTeam?.primaryColor;
        const curr = counts.get(selectionId) ?? { label: selectionLabel, color, count: 0 };
        curr.count++;
        counts.set(selectionId, curr);

        const latest = p.settlements[0];
        return {
          userId: p.userId,
          username: p.user.username,
          displayName: p.user.profile?.displayName ?? p.user.username,
          favouriteTeamCode: p.user.profile?.favouriteTeam?.code ?? null,
          selectionLabel,
          selectionId,
          isFriend: friendIds.has(p.userId),
          status: p.status,
          isPakkaChallenge: Boolean(p.isPakkaChallenge),
          outcome: latest?.outcome ?? null,
          awardedPoints: latest?.awardedPoints ?? null,
        };
      });

      const totalPicks = picks.length;
      const distribution: RevealDistributionOption[] = Array.from(counts.entries())
        .map(([optionId, v]) => ({
          optionId,
          label: v.label,
          subLabel: v.subLabel,
          color: v.color,
          count: v.count,
          percentage: totalPicks > 0 ? Math.round((v.count / totalPicks) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.count - a.count);

      results.push({
        categoryCode: cat.code as PredictionCategoryCode,
        categoryLabel: cat.label,
        lockAtUtc: lockAt.toISOString(),
        isLocked: true,
        hidden: false,
        totalPicks,
        distribution,
        picks,
      });
    }

    return { categories: results };
  }

  /**
   * Marks open player picks as INELIGIBLE when confirmed Playing XI excludes the picked player,
   * and creates an in-app notification so the user can swap before lockAt.
   */
  async markIneligibleAfterPlayingXI(matchId: string, confirmedPlayerIds: Set<string>): Promise<number> {
    const match = await this.prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return 0;

    const openPlayerPicks = await this.prisma.prediction.findMany({
      where: {
        matchId,
        deletedAt: null,
        selectedPlayerId: { not: null },
        status: { in: [PredictionStatus.OPEN, PredictionStatus.INELIGIBLE] },
      },
      include: { category: true, selectedPlayer: true },
    });

    let markedCount = 0;
    for (const p of openPlayerPicks) {
      if (!p.selectedPlayerId) continue;
      const eligible = confirmedPlayerIds.has(p.selectedPlayerId);
      if (!eligible && p.status !== PredictionStatus.INELIGIBLE) {
        await this.prisma.prediction.update({
          where: { id: p.id },
          data: { status: PredictionStatus.INELIGIBLE },
        });
        await this.prisma.notification.create({
          data: {
            userId: p.userId,
            type: 'INELIGIBLE_PLAYER',
            title: `Swap needed for ${match.title}`,
            body: `${p.selectedPlayer?.fullName ?? 'Your pick'} (${p.category.label}) is not in the confirmed Playing XI. Swap before lock!`,
            linkUrl: `/matches/${match.id}`,
            metaJson: { matchId: match.id, predictionId: p.id, categoryCode: p.category.code },
          },
        });
        markedCount++;
      } else if (eligible && p.status === PredictionStatus.INELIGIBLE) {
        await this.prisma.prediction.update({
          where: { id: p.id },
          data: { status: PredictionStatus.OPEN },
        });
      }
    }

    if (markedCount > 0) {
      this.events.emit('PlayingXIAnnounced', { matchId, ineligibleCount: markedCount });
    }
    return markedCount;
  }

  private async assertRoomMember(roomId: string, userId: string) {
    const member = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (!member || member.isBanned) {
      throw new ForbiddenException('You must be an active member of this room');
    }
  }
}
