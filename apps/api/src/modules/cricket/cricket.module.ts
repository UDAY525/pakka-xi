import { Controller, Get, Inject, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.module';
import {
  CRICKET_DATA_PROVIDER,
  type CricketDataProvider,
} from '../data-ingestion/cricket-data-provider.interface';
import { DataIngestionModule } from '../data-ingestion/data-ingestion.module';

@ApiTags('Cricket')
@Controller('cricket')
export class CricketController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CRICKET_DATA_PROVIDER) private readonly provider: CricketDataProvider,
  ) {}

  @Public()
  @Get('provider-status')
  providerStatus() {
    return {
      activeProvider: this.provider.providerName,
      isSimulated: this.provider.isSimulated,
      availableAdapters: ['MOCK', 'CRICSHEET_ODC_BY', 'CRICKETDATA_ORG (key required)', 'HIGHLIGHTLY (key required)'],
    };
  }

  @Public()
  @Get('seasons')
  async seasons() {
    const items = await this.prisma.season.findMany({
      include: { tournament: true },
      orderBy: { year: 'desc' },
    });
    return { items };
  }

  @Public()
  @Get('teams')
  async teams() {
    const items = await this.prisma.team.findMany({ orderBy: { code: 'asc' } });
    return { items };
  }

  @Public()
  @Get('teams/:code/squad')
  async squad(@Param('code') code: string) {
    const team = await this.prisma.team.findUnique({ where: { code: code.toUpperCase() } });
    if (!team) throw new NotFoundException('Team not found');
    const season = await this.prisma.season.findFirst({ where: { isActive: true } });
    const members = season
      ? await this.prisma.teamSquad.findMany({
          where: { seasonId: season.id, teamId: team.id },
          include: { player: true },
          orderBy: [{ isCaptain: 'desc' }, { player: { fullName: 'asc' } }],
        })
      : [];
    return {
      team,
      players: members.map((m) => ({
        id: m.player.id,
        fullName: m.player.fullName,
        shortName: m.player.shortName,
        role: m.player.role,
        isCaptain: m.isCaptain,
        isKeeper: m.isKeeper,
      })),
    };
  }

  @Public()
  @Get('standings')
  async standings() {
    const season = await this.prisma.season.findFirst({ where: { isActive: true } });
    const teams = await this.prisma.team.findMany({ orderBy: { code: 'asc' } });
    const matches = season
      ? await this.prisma.match.findMany({
          where: { seasonId: season.id, status: 'COMPLETED' },
          include: { result: true },
        })
      : [];

    const table = new Map(
      teams.map((t) => [
        t.id,
        { team: t, played: 0, won: 0, lost: 0, noResult: 0, points: 0 },
      ]),
    );

    for (const m of matches) {
      const home = table.get(m.homeTeamId);
      const away = table.get(m.awayTeamId);
      if (!home || !away) continue;
      home.played++;
      away.played++;
      if (!m.result || m.result.isNoResult || m.result.isAbandoned) {
        home.noResult++;
        away.noResult++;
        home.points += 1;
        away.points += 1;
      } else if (m.result.winnerTeamId === m.homeTeamId) {
        home.won++;
        home.points += 2;
        away.lost++;
      } else if (m.result.winnerTeamId === m.awayTeamId) {
        away.won++;
        away.points += 2;
        home.lost++;
      }
    }

    const items = Array.from(table.values()).sort((a, b) => b.points - a.points || b.won - a.won || a.team.code.localeCompare(b.team.code));
    return { season: season?.name ?? null, items };
  }

  @Public()
  @Get('matches')
  async matches(@Query('status') status?: string) {
    const season = await this.prisma.season.findFirst({ where: { isActive: true } });
    if (!season) return { items: [], dataSource: this.provider.providerName };

    const items = await this.prisma.match.findMany({
      where: {
        seasonId: season.id,
        ...(status ? { status: status.toUpperCase() as never } : {}),
      },
      include: {
        homeTeam: true,
        awayTeam: true,
        venue: true,
        tossWinner: true,
        result: { include: { winnerTeam: true } },
      },
      orderBy: { matchNumber: 'asc' },
    });

    return {
      season: { id: season.id, name: season.name, dataSource: season.dataSource },
      items: items.map((m) => ({
        id: m.id,
        matchNumber: m.matchNumber,
        title: m.title,
        status: m.status,
        startTimeUtc: m.startTimeUtc.toISOString(),
        tossTimeUtc: m.tossTimeUtc.toISOString(),
        lockAtUtc: m.lockAtUtc.toISOString(),
        venue: { name: m.venue.name, city: m.venue.city },
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        tossWinnerCode: m.tossWinner?.code ?? null,
        tossDecision: m.tossDecision,
        homeScoreText: m.homeScoreText,
        awayScoreText: m.awayScoreText,
        resultSummary: m.result?.summary ?? null,
        winnerTeamCode: m.result?.winnerTeam?.code ?? null,
        dataSource: m.dataSource,
        lastSyncedAt: m.lastSyncedAt?.toISOString() ?? null,
        playingXiConfirmed: m.playingXiConfirmed,
      })),
    };
  }

  @Public()
  @Get('matches/:id')
  async matchDetail(@Param('id') id: string) {
    const m = await this.prisma.match.findUnique({
      where: { id },
      include: {
        homeTeam: true,
        awayTeam: true,
        venue: true,
        tossWinner: true,
        result: { include: { winnerTeam: true } },
        playingXI: { include: { player: true, team: true } },
        scorecard: true,
      },
    });
    if (!m) throw new NotFoundException('Match not found');

    const [homeSquad, awaySquad] = await Promise.all([
      this.prisma.teamSquad.findMany({
        where: { seasonId: m.seasonId, teamId: m.homeTeamId },
        include: { player: true },
      }),
      this.prisma.teamSquad.findMany({
        where: { seasonId: m.seasonId, teamId: m.awayTeamId },
        include: { player: true },
      }),
    ]);

    return {
      match: {
        id: m.id,
        matchNumber: m.matchNumber,
        title: m.title,
        status: m.status,
        startTimeUtc: m.startTimeUtc.toISOString(),
        tossTimeUtc: m.tossTimeUtc.toISOString(),
        lockAtUtc: m.lockAtUtc.toISOString(),
        venue: m.venue,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        tossWinnerCode: m.tossWinner?.code ?? null,
        tossDecision: m.tossDecision,
        homeScoreText: m.homeScoreText,
        awayScoreText: m.awayScoreText,
        resultSummary: m.result?.summary ?? null,
        winnerTeamCode: m.result?.winnerTeam?.code ?? null,
        playingXiConfirmed: m.playingXiConfirmed,
        dataSource: m.dataSource,
        lastSyncedAt: m.lastSyncedAt?.toISOString() ?? null,
      },
      squads: {
        home: homeSquad.map((s) => ({ ...s.player, isCaptain: s.isCaptain, isKeeper: s.isKeeper })),
        away: awaySquad.map((s) => ({ ...s.player, isCaptain: s.isCaptain, isKeeper: s.isKeeper })),
      },
      playingXI: m.playingXiConfirmed
        ? m.playingXI.map((x) => ({
            player: x.player,
            teamCode: x.team.code,
            isImpactPlayer: x.isImpactPlayer,
          }))
        : [],
      scorecard: m.scorecard?.inningsJson ?? null,
    };
  }

  @Public()
  @Get('achievements')
  async achievements() {
    const items = await this.prisma.achievement.findMany({
      where: { isActive: true },
      orderBy: [{ rarity: 'asc' }, { name: 'asc' }],
    });
    return { items };
  }

  @Public()
  @Get('leaderboard-preview')
  async leaderboardPreview() {
    const profiles = await this.prisma.userProfile.findMany({
      include: {
        user: { select: { id: true, username: true, deletedAt: true } },
        favouriteTeam: true,
      },
      where: { user: { deletedAt: null } },
      orderBy: [{ totalPoints: 'desc' }, { correctPicks: 'desc' }, { currentStreak: 'desc' }],
      take: 25,
    });

    return {
      items: profiles.map((p, idx) => ({
        rank: idx + 1,
        userId: p.user.id,
        username: p.user.username,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        favouriteTeam: p.favouriteTeam,
        totalPoints: p.totalPoints,
        correctPredictions: p.correctPicks,
        totalPredictions: p.totalPredictions,
        accuracyPct: p.totalPredictions > 0 ? Math.round((p.correctPicks / p.totalPredictions) * 1000) / 10 : 0,
        winningStreak: p.currentStreak,
      })),
    };
  }
}

@Module({
  imports: [DataIngestionModule],
  controllers: [CricketController],
})
export class CricketModule {}
