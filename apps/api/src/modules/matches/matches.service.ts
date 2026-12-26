import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MatchStatus } from '@pakkaxi/database';
import { POLLING_INTERVALS_SECONDS, type SimulateMatchStageInput } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import {
  CRICKET_DATA_PROVIDER,
  type CricketDataProvider,
} from '../data-ingestion/cricket-data-provider.interface';
import { PredictionsService } from '../predictions/predictions.service';
import { ScoringService } from '../scoring/scoring.service';

@Injectable()
export class MatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly predictionsService: PredictionsService,
    private readonly scoringService: ScoringService,
    @Inject(CRICKET_DATA_PROVIDER) private readonly provider: CricketDataProvider,
  ) {}

  isSimulatorEnabled(): boolean {
    return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_AUTH === 'true';
  }

  getRecommendedPollSeconds(match: { status: string; startTimeUtc: Date; tossTimeUtc: Date }): number {
    if (match.status === 'LIVE' || match.status === 'INTERRUPTED' || match.status === 'DELAYED') {
      return POLLING_INTERVALS_SECONDS.LIVE_MATCH;
    }
    if (match.status === 'COMPLETED') {
      return POLLING_INTERVALS_SECONDS.COMPLETED_PENDING_OFFICIAL;
    }
    const minsToToss = (match.tossTimeUtc.getTime() - Date.now()) / 60000;
    if (minsToToss <= 45 && minsToToss >= -60) return POLLING_INTERVALS_SECONDS.NEAR_TOSS;
    const hoursToStart = (match.startTimeUtc.getTime() - Date.now()) / 3600000;
    if (hoursToStart <= 24) return POLLING_INTERVALS_SECONDS.UPCOMING_MATCH;
    return POLLING_INTERVALS_SECONDS.FUTURE_FIXTURES;
  }

  async syncMatch(matchId: string) {
    const start = Date.now();
    const match = await this.prisma.match.findUnique({ where: { id: matchId } });
    if (!match) throw new NotFoundException('Match not found');

    try {
      const [live, xi, res] = await Promise.all([
        this.provider.getLiveScore(matchId),
        this.provider.getPlayingXI(matchId),
        this.provider.getMatchResult(matchId),
      ]);

      await this.prisma.match.update({
        where: { id: matchId },
        data: {
          homeScoreText: live.homeScoreText ?? match.homeScoreText,
          awayScoreText: live.awayScoreText ?? match.awayScoreText,
          lastSyncedAt: new Date(),
        },
      });

      let ineligibleMarked = 0;
      if (xi.confirmed) {
        const dbXi = await this.prisma.matchPlayingXI.findMany({
          where: { matchId, isConfirmed: true },
          select: { playerId: true },
        });
        ineligibleMarked = await this.predictionsService.markIneligibleAfterPlayingXI(
          matchId,
          new Set(dbXi.map((x) => x.playerId)),
        );
      }

      await this.prisma.dataSyncLog.create({
        data: {
          provider: this.provider.providerName,
          matchId,
          jobType: 'MATCH_SYNC',
          status: 'SUCCESS',
          latencyMs: Date.now() - start,
        },
      });

      return {
        synced: true,
        provider: this.provider.providerName,
        isSimulated: this.provider.isSimulated,
        lastSyncedAt: new Date().toISOString(),
        recommendedPollSeconds: this.getRecommendedPollSeconds(match),
        ineligibleMarked,
        officialConfirmed: Boolean(res?.officialConfirmed),
      };
    } catch (err) {
      await this.prisma.dataSyncLog.create({
        data: {
          provider: this.provider.providerName,
          matchId,
          jobType: 'MATCH_SYNC',
          status: 'FAILED',
          latencyMs: Date.now() - start,
          errorMessage: err instanceof Error ? err.message : 'Sync failed',
        },
      });
      throw err;
    }
  }

  async getMatchFull(matchId: string) {
    const m = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        season: true,
        homeTeam: true,
        awayTeam: true,
        venue: true,
        tossWinner: true,
        result: { include: { winnerTeam: true } },
        playingXI: { include: { player: true, team: true }, orderBy: { battingOrder: 'asc' } },
        scorecard: true,
        playerStats: { include: { player: true }, orderBy: [{ runs: 'desc' }, { wickets: 'desc' }] },
        syncLogs: { orderBy: { syncedAt: 'desc' }, take: 5 },
      },
    });
    if (!m) throw new NotFoundException('Match not found');

    const [homeSquad, awaySquad] = await Promise.all([
      this.prisma.teamSquad.findMany({
        where: { seasonId: m.seasonId, teamId: m.homeTeamId },
        include: { player: true },
        orderBy: [{ isCaptain: 'desc' }, { player: { fullName: 'asc' } }],
      }),
      this.prisma.teamSquad.findMany({
        where: { seasonId: m.seasonId, teamId: m.awayTeamId },
        include: { player: true },
        orderBy: [{ isCaptain: 'desc' }, { player: { fullName: 'asc' } }],
      }),
    ]);

    let potmPlayer: { id: string; fullName: string } | null = null;
    if (m.result?.playerOfMatchId) {
      potmPlayer = await this.prisma.player.findUnique({
        where: { id: m.result.playerOfMatchId },
        select: { id: true, fullName: true },
      });
    }

    return {
      match: {
        id: m.id,
        seasonName: m.season.name,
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
        playingXiConfirmed: m.playingXiConfirmed,
        dataSource: m.dataSource,
        lastSyncedAt: m.lastSyncedAt?.toISOString() ?? null,
        recommendedPollSeconds: this.getRecommendedPollSeconds(m),
        resultRevision: m.resultRevision,
        result: m.result
          ? {
              winnerTeamCode: m.result.winnerTeam?.code ?? null,
              summary: m.result.summary,
              isSuperOver: m.result.isSuperOver,
              isAbandoned: m.result.isAbandoned,
              isNoResult: m.result.isNoResult,
              officialConfirmed: m.result.officialConfirmed,
              revision: m.result.revision,
              playerOfMatch: potmPlayer,
              topScorerIds: m.result.topScorerIds,
              topWicketTakerIds: m.result.topWicketTakerIds,
            }
          : null,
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
      playerStats: m.playerStats,
      syncLogs: m.syncLogs,
      simulatorEnabled: this.isSimulatorEnabled(),
    };
  }

  /**
   * Dev-only simulator for demonstrating the full IPL lifecycle without manual DB edits.
   */
  async simulateStage(matchId: string, input: SimulateMatchStageInput) {
    if (!this.isSimulatorEnabled()) {
      throw new NotFoundException('Match simulator is disabled in production');
    }

    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { homeTeam: true, awayTeam: true, result: true },
    });
    if (!match) throw new NotFoundException('Match not found');

    const now = new Date();

    if (input.action === 'TOSS') {
      const winner =
        input.tossWinnerCode?.toUpperCase() === match.awayTeam.code
          ? match.awayTeam
          : match.homeTeam;
      await this.prisma.match.update({
        where: { id: matchId },
        data: {
          status: MatchStatus.TOSS_COMPLETED,
          tossWinnerTeamId: winner.id,
          tossDecision: input.tossDecision ?? 'BAT',
          tossTimeUtc: now,
          lastSyncedAt: now,
        },
      });
      return { ok: true, status: 'TOSS_COMPLETED', tossWinner: winner.code };
    }

    if (input.action === 'PLAYING_XI') {
      const [homeSquad, awaySquad] = await Promise.all([
        this.prisma.teamSquad.findMany({ where: { seasonId: match.seasonId, teamId: match.homeTeamId } }),
        this.prisma.teamSquad.findMany({ where: { seasonId: match.seasonId, teamId: match.awayTeamId } }),
      ]);
      const confirmedIds = new Set<string>();
      for (const [teamId, squad] of [
        [match.homeTeamId, homeSquad],
        [match.awayTeamId, awaySquad],
      ] as const) {
        // Confirm first 10 players as XI + 11th as Impact Player; leave 12th out so ineligible swaps can be tested!
        const eligible = squad.slice(0, Math.min(squad.length, 11));
        for (let i = 0; i < eligible.length; i++) {
          const sp = eligible[i]!;
          confirmedIds.add(sp.playerId);
          await this.prisma.matchPlayingXI.upsert({
            where: { matchId_playerId: { matchId, playerId: sp.playerId } },
            update: { isConfirmed: true, isImpactPlayer: i === 10 },
            create: {
              matchId,
              teamId,
              playerId: sp.playerId,
              isConfirmed: true,
              isImpactPlayer: i === 10,
              battingOrder: i + 1,
            },
          });
        }
      }
      await this.prisma.match.update({
        where: { id: matchId },
        data: { status: MatchStatus.PLAYING_XI_ANNOUNCED, playingXiConfirmed: true, lastSyncedAt: now },
      });
      const ineligibleMarked = await this.predictionsService.markIneligibleAfterPlayingXI(matchId, confirmedIds);
      return { ok: true, status: 'PLAYING_XI_ANNOUNCED', ineligibleMarked };
    }

    if (input.action === 'START_LIVE') {
      await this.prisma.match.update({
        where: { id: matchId },
        data: {
          status: MatchStatus.LIVE,
          lockAtUtc: now,
          tossTimeUtc: match.tossTimeUtc > now ? now : match.tossTimeUtc,
          homeScoreText: match.homeScoreText || '88/2 (10.0)',
          awayScoreText: match.awayScoreText || 'Yet to bat',
          lastSyncedAt: now,
        },
      });
      return { ok: true, status: 'LIVE' };
    }

    if (input.action === 'ABANDON') {
      const nextRev = (match.result?.revision ?? match.resultRevision ?? 0) + 1;
      await this.prisma.match.update({
        where: { id: matchId },
        data: { status: MatchStatus.ABANDONED, resultRevision: nextRev, lastSyncedAt: now },
      });
      await this.prisma.matchResult.upsert({
        where: { matchId },
        update: { winnerTeamId: null, isAbandoned: true, isNoResult: true, officialConfirmed: true, summary: 'Match abandoned due to rain (Simulated)', revision: nextRev, confirmedAt: now },
        create: { matchId, winnerTeamId: null, isAbandoned: true, isNoResult: true, officialConfirmed: true, summary: 'Match abandoned due to rain (Simulated)', revision: nextRev, confirmedAt: now },
      });
      const settlement = await this.scoringService.settleMatch(matchId);
      return { ok: true, status: 'ABANDONED', settlement };
    }

    if (input.action === 'COMPLETE_AND_SETTLE' || input.action === 'CORRECT_RESULT') {
      const winner =
        input.winnerTeamCode?.toUpperCase() === match.awayTeam.code
          ? match.awayTeam
          : input.winnerTeamCode?.toUpperCase() === match.homeTeam.code
            ? match.homeTeam
            : input.action === 'CORRECT_RESULT' && match.result?.winnerTeamId === match.homeTeamId
              ? match.awayTeam
              : match.homeTeam;

      const nextRev = (match.result?.revision ?? match.resultRevision ?? 0) + 1;
      const topBatter = await this.prisma.teamSquad.findFirst({
        where: { seasonId: match.seasonId, teamId: winner.id },
        include: { player: true },
      });
      const potmId =
        input.playerOfMatchId ??
        (input.action === 'COMPLETE_AND_SETTLE' ? match.result?.playerOfMatchId : null) ??
        topBatter?.playerId ??
        null;
      const topScorerIds =
        input.action === 'COMPLETE_AND_SETTLE' && match.result?.topScorerIds?.length
          ? match.result.topScorerIds
          : potmId
            ? [potmId]
            : [];
      const topWicketTakerIds =
        input.action === 'COMPLETE_AND_SETTLE' && match.result?.topWicketTakerIds?.length
          ? match.result.topWicketTakerIds
          : potmId
            ? [potmId]
            : [];

      await this.prisma.match.update({
        where: { id: matchId },
        data: {
          status: MatchStatus.COMPLETED,
          lockAtUtc: match.lockAtUtc > now ? now : match.lockAtUtc,
          tossTimeUtc: match.tossTimeUtc > now ? now : match.tossTimeUtc,
          homeScoreText: match.homeScoreText || '192/6 (20.0)',
          awayScoreText: match.awayScoreText || '185/8 (20.0)',
          resultRevision: nextRev,
          lastSyncedAt: now,
        },
      });

      const summary = input.isSuperOver
        ? `${winner.shortName} won via Super Over (Simulated rev${nextRev})`
        : `${winner.shortName} won (Simulated rev${nextRev})`;

      await this.prisma.matchResult.upsert({
        where: { matchId },
        update: {
          winnerTeamId: winner.id,
          isSuperOver: Boolean(input.isSuperOver),
          isAbandoned: false,
          isNoResult: false,
          playerOfMatchId: potmId,
          topScorerIds,
          topWicketTakerIds,
          summary,
          officialConfirmed: true,
          revision: nextRev,
          confirmedAt: now,
        },
        create: {
          matchId,
          winnerTeamId: winner.id,
          isSuperOver: Boolean(input.isSuperOver),
          isAbandoned: false,
          isNoResult: false,
          playerOfMatchId: potmId,
          topScorerIds,
          topWicketTakerIds,
          summary,
          officialConfirmed: true,
          revision: nextRev,
          confirmedAt: now,
        },
      });

      const settlement = await this.scoringService.settleMatch(matchId);
      return { ok: true, status: 'COMPLETED', winner: winner.code, revision: nextRev, settlement };
    }

    throw new BadRequestException('Unknown simulation action');
  }
}
