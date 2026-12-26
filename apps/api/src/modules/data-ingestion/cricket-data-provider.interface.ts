export interface ExternalSeason {
  externalId: string;
  name: string;
  year: number;
  isActive: boolean;
}

export interface ExternalTeam {
  externalId: string;
  code: string;
  name: string;
  city: string;
}

export interface ExternalFixture {
  externalId: string;
  matchNumber: number;
  homeTeamCode: string;
  awayTeamCode: string;
  venueName: string;
  startTimeUtc: string;
  status: string;
}

export interface ExternalPlayingXI {
  matchExternalId: string;
  confirmed: boolean;
  homePlayers: string[];
  awayPlayers: string[];
  impactCandidates: string[];
}

export interface ExternalLiveScore {
  matchExternalId: string;
  status: string;
  homeScoreText: string | null;
  awayScoreText: string | null;
  updatedAtUtc: string;
}

export interface ExternalMatchResult {
  matchExternalId: string;
  officialConfirmed: boolean;
  winnerTeamCode: string | null;
  summary: string;
  playerOfMatchName: string | null;
}

/**
 * Interchangeable Cricket Data Provider contract.
 * Never bypasses auth, CAPTCHAs, paywalls, or rate limits.
 */
export interface CricketDataProvider {
  readonly providerName: string;
  readonly isSimulated: boolean;
  getSeasons(): Promise<ExternalSeason[]>;
  getTeams(): Promise<ExternalTeam[]>;
  getSquads(seasonExternalId: string, teamCode: string): Promise<string[]>;
  getFixtures(seasonExternalId: string): Promise<ExternalFixture[]>;
  getMatchDetails(matchExternalId: string): Promise<ExternalFixture | null>;
  getPlayingXI(matchExternalId: string): Promise<ExternalPlayingXI>;
  getLiveScore(matchExternalId: string): Promise<ExternalLiveScore>;
  getScorecard(matchExternalId: string): Promise<Record<string, unknown> | null>;
  getMatchResult(matchExternalId: string): Promise<ExternalMatchResult | null>;
  getPlayerOfTheMatch(matchExternalId: string): Promise<string | null>;
}

export const CRICKET_DATA_PROVIDER = Symbol('CRICKET_DATA_PROVIDER');
