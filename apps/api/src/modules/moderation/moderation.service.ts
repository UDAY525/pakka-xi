import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ReportStatus, ReportTargetType, RoomMemberRole, UserRole } from '@pakkaxi/database';
import type {
  ModerateRoomMemberInput,
  ReportInput,
  ResolveReportInput,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';

@Injectable()
export class ModerationService {
  constructor(private readonly prisma: PrismaService) {}

  async fileReport(reporterId: string, input: ReportInput) {
    const report = await this.prisma.report.create({
      data: {
        reporterId,
        targetType: input.targetType as ReportTargetType,
        targetId: input.targetId,
        reason: input.reason,
        status: ReportStatus.OPEN,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: reporterId,
        action: 'REPORT_CREATED',
        entityType: input.targetType,
        entityId: input.targetId,
        metaJson: { reportId: report.id },
      },
    });
    return { report };
  }

  async listReports(actorId: string, actorRole: string) {
    const isGlobalMod = actorRole === UserRole.ADMIN || actorRole === UserRole.MODERATOR;
    if (!isGlobalMod) {
      throw new ForbiddenException('Moderator or admin access required');
    }
    const items = await this.prisma.report.findMany({
      include: {
        reporter: { select: { id: true, username: true, profile: { select: { displayName: true } } } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
    return {
      items: items.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason,
        status: r.status,
        reporterUsername: r.reporter.username,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async resolveReport(reportId: string, actorId: string, actorRole: string, input: ResolveReportInput) {
    const isGlobalMod = actorRole === UserRole.ADMIN || actorRole === UserRole.MODERATOR;
    if (!isGlobalMod) {
      throw new ForbiddenException('Moderator or admin access required');
    }
    const existing = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!existing) throw new NotFoundException('Report not found');

    const updated = await this.prisma.report.update({
      where: { id: reportId },
      data: { status: input.status as ReportStatus, resolvedBy: actorId },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `REPORT_${input.status}`,
        entityType: 'REPORT',
        entityId: reportId,
        metaJson: { note: input.note ?? null },
      },
    });
    return { report: updated };
  }

  async moderateRoomMember(
    slug: string,
    actorId: string,
    targetUserId: string,
    input: ModerateRoomMemberInput,
  ) {
    const room = await this.prisma.room.findUnique({ where: { slug } });
    if (!room || room.deletedAt) throw new NotFoundException('Room not found');
    if (targetUserId === room.ownerId) {
      throw new BadRequestException('Cannot moderate the room owner');
    }

    const actor = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: actorId } },
    });
    if (
      !actor ||
      actor.isBanned ||
      !(
        actor.role === RoomMemberRole.OWNER ||
        actor.role === RoomMemberRole.ADMIN ||
        actor.role === RoomMemberRole.MODERATOR
      )
    ) {
      throw new ForbiddenException('Room moderator permissions required');
    }

    const target = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: targetUserId } },
    });
    if (!target) throw new NotFoundException('Member not found in room');

    const now = Date.now();
    const data =
      input.action === 'MUTE_1H'
        ? { mutedUntil: new Date(now + 3600 * 1000) }
        : input.action === 'MUTE_24H'
          ? { mutedUntil: new Date(now + 24 * 3600 * 1000) }
          : input.action === 'UNMUTE'
            ? { mutedUntil: null }
            : input.action === 'BAN'
              ? { isBanned: true }
              : { isBanned: false };

    await this.prisma.roomMember.update({
      where: { roomId_userId: { roomId: room.id, userId: targetUserId } },
      data,
    });
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action: `ROOM_MEMBER_${input.action}`,
        entityType: 'ROOM',
        entityId: room.id,
        metaJson: { targetUserId },
      },
    });
    return { ok: true, action: input.action };
  }
}
