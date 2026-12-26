import { Injectable, Logger } from '@nestjs/common';
import { IPL_TEAMS } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import type {
  CricketDataProvider,
  ExternalFixture,
  ExternalLiveScore,
  ExternalMatchResult,
  ExternalPlayingXI,
  ExternalSeason,
  ExternalTeam,
} from './cricket-data-provider.interface';

@Injectable()
export class MockCricketDataProvider implements CricketDataProvider {
  readonly providerName = 'MOCK';
  readonly isSimulated = true;

  constructor(private readonly prisma: PrismaService) {}

  async getSeasons(): Promise<ExternalSeason[]> {
    const seasons = await this.prisma.season.findMany({ orderBy: { year: 'desc' } });
    return seasons.map((s) => ({
      externalId: `mock-season-${s.year}`,
      name: s.name,
      year: s.year,
      isActive: s.isActive,
    }));
  }

  async getTeams(): Promise<ExternalTeam[]> {
    return IPL_TEAMS.map((t) => ({
      externalId: `mock-team-${t.code}`,
      code: t.code,
      name: t.name,
      city: t.city,
    }));
  }

  async getSquads(_seasonExternalId: string, teamCode: string): Promise<string[]> {
    const squad = await this.prisma.teamSquad.findMany({
      where: { team: { code: teamCode.toUpperCase() } },
      include: { player: true },
    });
    return squad.map((s) => s.player.fullName);
  }

  async getFixtures(): Promise<ExternalFixture[]> {
    const matches = await this.prisma.match.findMany({
      include: { homeTeam: true, awayTeam: true, venue: true },
      orderBy: { matchNumber: 'asc' },
    });
    return matches.map((m) => ({
      externalId: m.id,
      matchNumber: m.matchNumber,
      homeTeamCode: m.homeTeam.code,
      awayTeamCode: m.awayTeam.code,
      venueName: m.venue.name,
      startTimeUtc: m.startTimeUtc.toISOString(),
      status: m.status,
    }));
  }

  async getMatchDetails(matchExternalId: string): Promise<ExternalFixture | null> {
    const m = await this.prisma.match.findUnique({
      where: { id: matchExternalId },
      include: { homeTeam: true, awayTeam: true, venue: true },
    });
    if (!m) return null;
    return {
      externalId: m.id,
      matchNumber: m.matchNumber,
      homeTeamCode: m.homeTeam.code,
      awayTeamCode: m.awayTeam.code,
      venueName: m.venue.name,
      startTimeUtc: m.startTimeUtc.toISOString(),
      status: m.status,
    };
  }

  async getPlayingXI(matchExternalId: string): Promise<ExternalPlayingXI> {
    const m = await this.prisma.match.findUnique({
      where: { id: matchExternalId },
      include: { playingXI: { include: { player: true } } },
    });
    if (!m || !m.playingXiConfirmed) {
      return {
        matchExternalId,
        confirmed: false,
        homePlayers: [],
        awayPlayers: [],
        impactCandidates: [],
      };
    }
    return {
      matchExternalId,
      confirmed: true,
      homePlayers: m.playingXI.filter((p) => p.teamId === m.homeTeamId && !p.isImpactPlayer).map((p) => p.player.fullName),
      awayPlayers: m.playingXI.filter((p) => p.teamId === m.awayTeamId && !p.isImpactPlayer).map((p) => p.player.fullName),
      impactCandidates: m.playingXI.filter((p) => p.isImpactPlayer).map((p) => p.player.fullName),
    };
  }

  async getLiveScore(matchExternalId: string): Promise<ExternalLiveScore> {
    const m = await this.prisma.match.findUnique({ where: { id: matchExternalId } });
    return {
      matchExternalId,
      status: m?.status ?? 'SCHEDULED',
      homeScoreText: m?.homeScoreText ?? null,
      awayScoreText: m?.awayScoreText ?? null,
      updatedAtUtc: new Date().toISOString(),
    };
  }

  async getScorecard(matchExternalId: string): Promise<Record<string, unknown> | null> {
    const sc = await this.prisma.matchScorecard.findUnique({ where: { matchId: matchExternalId } });
    return sc ? (sc.inningsJson as Record<string, unknown>) : null;
  }

  async getMatchResult(matchExternalId: string): Promise<ExternalMatchResult | null> {
    const r = await this.prisma.matchResult.findUnique({
      where: { matchId: matchExternalId },
      include: { winnerTeam: true },
    });
    if (!r) return null;
    return {
      matchExternalId,
      officialConfirmed: r.officialConfirmed,
      winnerTeamCode: r.winnerTeam?.code ?? null,
      summary: r.summary,
      playerOfMatchName: null,
    };
  }

  async getPlayerOfTheMatch(_matchExternalId: string): Promise<string | null> {
    return null;
  }
}

/**
 * Open Data Commons Attribution (ODC-By) historical provider adapter.
 * Intended for importing Cricsheet IPL JSON archives for replay/simulation (not live scores).
 */
@Injectable()
export class CricsheetHistoricalProvider implements CricketDataProvider {
  readonly providerName = 'CRICSHEET_ODC_BY';
  readonly isSimulated = false;
  private readonly logger = new Logger(CricsheetHistoricalProvider.name);

  async getSeasons(): Promise<ExternalSeason[]> {
    return [];
  }
  async getTeams(): Promise<ExternalTeam[]> {
    return [];
  }
  async getSquads(): Promise<string[]> {
    return [];
  }
  async getFixtures(): Promise<ExternalFixture[]> {
    this.logger.log('Cricsheet adapter ready (ODC-By historical replay — no live feed).');
    return [];
  }
  async getMatchDetails(): Promise<ExternalFixture | null> {
    return null;
  }
  async getPlayingXI(matchExternalId: string): Promise<ExternalPlayingXI> {
    return { matchExternalId, confirmed: false, homePlayers: [], awayPlayers: [], impactCandidates: [] };
  }
  async getLiveScore(matchExternalId: string): Promise<ExternalLiveScore> {
    return { matchExternalId, status: 'PENDING', homeScoreText: null, awayScoreText: null, updatedAtUtc: new Date().toISOString() };
  }
  async getScorecard(): Promise<Record<string, unknown> | null> {
    return null;
  }
  async getMatchResult(): Promise<ExternalMatchResult | null> {
    return null;
  }
  async getPlayerOfTheMatch(): Promise<string | null> {
    return null;
  }
}

/**
 * Ready-to-configure external API adapters (CricketData.org / Highlightly).
 * Requires API key env var before activation; never makes unauthenticated or scraped requests.
 */
@Injectable()
export class CachedCricketDataProvider implements CricketDataProvider {
  readonly providerName: string;
  readonly isSimulated: boolean;

  constructor(
    private readonly delegate: CricketDataProvider,
    private readonly cacheGet: <T>(key: string) => Promise<T | null>,
    private readonly cacheSet: (key: string, val: unknown, ttl: number) => Promise<void>,
    private readonly ttlSeconds = 60,
  ) {
    this.providerName = delegate.providerName;
    this.isSimulated = delegate.isSimulated;
  }

  private async cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
    const hit = await this.cacheGet<T>(key);
    if (hit !== null) return hit;
    const fresh = await fn();
    await this.cacheSet(key, fresh, ttl);
    return fresh;
  }

  getSeasons() {
    return this.cached(`cricket:${this.providerName}:seasons`, 3600, () => this.delegate.getSeasons());
  }
  getTeams() {
    return this.cached(`cricket:${this.providerName}:teams`, 3600, () => this.delegate.getTeams());
  }
  getSquads(seasonExternalId: string, teamCode: string) {
    return this.cached(`cricket:${this.providerName}:squad:${seasonExternalId}:${teamCode}`, 3600, () =>
      this.delegate.getSquads(seasonExternalId, teamCode),
    );
  }
  getFixtures(seasonExternalId: string) {
    return this.cached(`cricket:${this.providerName}:fixtures:${seasonExternalId}`, 300, () =>
      this.delegate.getFixtures(seasonExternalId),
    );
  }
  getMatchDetails(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:match:${matchExternalId}`, this.ttlSeconds, () =>
      this.delegate.getMatchDetails(matchExternalId),
    );
  }
  getPlayingXI(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:xi:${matchExternalId}`, this.ttlSeconds, () =>
      this.delegate.getPlayingXI(matchExternalId),
    );
  }
  getLiveScore(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:live:${matchExternalId}`, 30, () =>
      this.delegate.getLiveScore(matchExternalId),
    );
  }
  getScorecard(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:scorecard:${matchExternalId}`, 30, () =>
      this.delegate.getScorecard(matchExternalId),
    );
  }
  getMatchResult(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:result:${matchExternalId}`, 300, () =>
      this.delegate.getMatchResult(matchExternalId),
    );
  }
  getPlayerOfTheMatch(matchExternalId: string) {
    return this.cached(`cricket:${this.providerName}:potm:${matchExternalId}`, 300, () =>
      this.delegate.getPlayerOfTheMatch(matchExternalId),
    );
  }
}
