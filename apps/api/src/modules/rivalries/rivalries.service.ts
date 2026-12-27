import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PredictionScope, PredictionStatus, RoomVisibility, SettlementOutcome } from '@pakkaxi/database';
import {
  computeRivalryTitle,
  type RivalryComparisonDto,
  type ShareRivalryInput,
} from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import { FeedService } from '../feed/feed.service';

@Injectable()
export class RivalriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly feedService: FeedService,
  ) {}

  async compare(
    viewerId: string,
    opponentIdentifier: string,
    roomId?: string | null,
  ): Promise<RivalryComparisonDto> {
    const opponent = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: opponentIdentifier }, { username: opponentIdentifier.toLowerCase() }],
      },
      include: { profile: { include: { favouriteTeam: true } } },
    });
    if (!opponent) throw new NotFoundException('Opponent not found');
    if (opponent.id === viewerId) {
      throw new BadRequestException('Cannot compare rivalry with yourself');
    }

    if (roomId) {
      const room = await this.prisma.room.findUnique({ where: { id: roomId } });
      if (!room || room.deletedAt) throw new NotFoundException('Room not found');
      if (room.visibility === RoomVisibility.PRIVATE) {
        const mem = await this.prisma.roomMember.findUnique({
          where: { roomId_userId: { roomId, userId: viewerId } },
        });
        if (!mem || mem.isBanned) throw new ForbiddenException('Active room membership required');
      }
    }

    const viewer = await this.prisma.user.findUniqueOrThrow({ where: { id: viewerId } });

    const scopeFilter = roomId
      ? { scope: PredictionScope.ROOM, roomId }
      : { scope: PredictionScope.GLOBAL, roomId: null };

    const preds = await this.prisma.prediction.findMany({
      where: {
        userId: { in: [viewerId, opponent.id] },
        status: PredictionStatus.SETTLED,
        deletedAt: null,
        ...scopeFilter,
      },
      include: {
        match: true,
        category: true,
        selectedTeam: true,
        selectedPlayer: true,
        settlements: { orderBy: { revision: 'desc' }, take: 1 },
      },
      orderBy: { match: { startTimeUtc: 'asc' } },
    });

    // Aggregate per match
    const byMatch = new Map<
      string,
      {
        matchNumber: number;
        title: string;
        myPts: number;
        oppPts: number;
        myTotal: number;
        myCorrect: number;
        oppTotal: number;
        oppCorrect: number;
        myWinnerPick: string | null;
        oppWinnerPick: string | null;
        myWinnerSelId: string | null;
        oppWinnerSelId: string | null;
      }
    >();

    for (const p of preds) {
      const m = byMatch.get(p.matchId) ?? {
        matchNumber: p.match.matchNumber,
        title: p.match.title,
        myPts: 0,
        oppPts: 0,
        myTotal: 0,
        myCorrect: 0,
        oppTotal: 0,
        oppCorrect: 0,
        myWinnerPick: null,
        oppWinnerPick: null,
        myWinnerSelId: null,
        oppWinnerSelId: null,
      };
      const latest = p.settlements[0];
      const ok = latest?.outcome === SettlementOutcome.CORRECT;
      const pts = latest?.awardedPoints ?? 0;
      const label = p.selectedTeam?.shortName ?? p.selectedPlayer?.shortName ?? null;
      const selId = p.selectedTeamId ?? p.selectedPlayerId ?? null;

      if (p.userId === viewerId) {
        m.myPts += pts;
        m.myTotal++;
        if (ok) m.myCorrect++;
        if (p.category.code === 'MATCH_WINNER') {
          m.myWinnerPick = label;
          m.myWinnerSelId = selId;
        }
      } else {
        m.oppPts += pts;
        m.oppTotal++;
        if (ok) m.oppCorrect++;
        if (p.category.code === 'MATCH_WINNER') {
          m.oppWinnerPick = label;
          m.oppWinnerSelId = selId;
        }
      }
      byMatch.set(p.matchId, m);
    }

    let matchesTogether = 0;
    let disagreements = 0;
    let myWins = 0;
    let opponentWins = 0;
    let ties = 0;
    let myPoints = 0;
    let opponentPoints = 0;
    let myTotalPicks = 0;
    let myCorrectPicks = 0;
    let oppTotalPicks = 0;
    let oppCorrectPicks = 0;
    let currentStreak = 0;
    let streakLeader: 'ME' | 'OPPONENT' | null = null;
    const recentMatches: RivalryComparisonDto['recentMatches'] = [];

    for (const [matchId, m] of byMatch.entries()) {
      myPoints += m.myPts;
      opponentPoints += m.oppPts;
      myTotalPicks += m.myTotal;
      myCorrectPicks += m.myCorrect;
      oppTotalPicks += m.oppTotal;
      oppCorrectPicks += m.oppCorrect;

      if (m.myTotal > 0 && m.oppTotal > 0) {
        matchesTogether++;
        if (m.myWinnerSelId && m.oppWinnerSelId && m.myWinnerSelId !== m.oppWinnerSelId) {
          disagreements++;
        }
        let winner: 'ME' | 'OPPONENT' | 'TIE' = 'TIE';
        if (m.myPts > m.oppPts) {
          winner = 'ME';
          myWins++;
          if (streakLeader === 'ME') currentStreak++;
          else {
            streakLeader = 'ME';
            currentStreak = 1;
          }
        } else if (m.oppPts > m.myPts) {
          winner = 'OPPONENT';
          opponentWins++;
          if (streakLeader === 'OPPONENT') currentStreak++;
          else {
            streakLeader = 'OPPONENT';
            currentStreak = 1;
          }
        } else {
          ties++;
        }

        recentMatches.push({
          matchId,
          matchNumber: m.matchNumber,
          title: m.title,
          myPick: m.myWinnerPick,
          opponentPick: m.oppWinnerPick,
          myPoints: m.myPts,
          opponentPoints: m.oppPts,
          winner,
        });
      }
    }

    const pointsDiff = myPoints - opponentPoints;
    const myAccuracyPct = myTotalPicks > 0 ? Math.round((myCorrectPicks / myTotalPicks) * 1000) / 10 : 0;
    const opponentAccuracyPct = oppTotalPicks > 0 ? Math.round((oppCorrectPicks / oppTotalPicks) * 1000) / 10 : 0;
    const title = computeRivalryTitle({
      matchesTogether,
      myWins,
      opponentWins,
      pointsDiff,
      currentStreak,
      streakIsMine: streakLeader === 'ME',
    });

    // Persist rivalry snapshot canonically (sorted user IDs)
    if (matchesTogether > 0) {
      const [userAId, userBId] = [viewerId, opponent.id].sort();
      const userAWins = userAId === viewerId ? myWins : opponentWins;
      const userBWins = userAId === viewerId ? opponentWins : myWins;
      const canonicalDiff = userAId === viewerId ? pointsDiff : -pointsDiff;
      const leaderId = streakLeader === 'ME' ? viewerId : streakLeader === 'OPPONENT' ? opponent.id : null;
      const existing = await this.prisma.rivalry.findFirst({
        where: { roomId: roomId ?? null, userAId, userBId },
      });
      if (existing) {
        await this.prisma.rivalry.update({
          where: { id: existing.id },
          data: { matchesTogether, disagreements, userAWins, userBWins, pointsDiff: canonicalDiff, currentStreak, streakLeaderId: leaderId, title },
        });
      } else {
        await this.prisma.rivalry.create({
          data: { roomId: roomId ?? null, userAId, userBId, matchesTogether, disagreements, userAWins, userBWins, pointsDiff: canonicalDiff, currentStreak, streakLeaderId: leaderId, title },
        });
      }
    }

    return {
      opponent: {
        id: opponent.id,
        username: opponent.username,
        displayName: opponent.profile?.displayName ?? opponent.username,
        favouriteTeamCode: opponent.profile?.favouriteTeam?.code ?? null,
        favouriteTeamColor: opponent.profile?.favouriteTeam?.primaryColor ?? null,
      },
      roomId: roomId ?? null,
      title,
      matchesTogether,
      disagreements,
      myWins,
      opponentWins,
      ties,
      myPoints,
      opponentPoints,
      pointsDiff,
      myAccuracyPct,
      opponentAccuracyPct,
      currentStreak,
      streakLeaderUsername:
        streakLeader === 'ME' ? viewer.username : streakLeader === 'OPPONENT' ? opponent.username : null,
      recentMatches: recentMatches.reverse().slice(0, 10),
    };
  }

  async shareToRoom(viewerId: string, opponentIdentifier: string, input: ShareRivalryInput) {
    const comp = await this.compare(viewerId, opponentIdentifier, input.roomId);
    const content =
      input.message?.trim() ||
      `Rivalry check vs @${comp.opponent.username}: ${comp.myWins}-${comp.opponentWins} (${comp.ties} ties), ${comp.pointsDiff >= 0 ? '+' : ''}${comp.pointsDiff} pts diff · Title: ${comp.title} #PakkaRivalry`;
    return this.feedService.createPost(viewerId, {
      content,
      roomId: input.roomId ?? null,
    });
  }
}
