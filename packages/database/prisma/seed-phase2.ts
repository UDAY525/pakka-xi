import {
  PrismaClient,
  PredictionScope,
  PredictionStatus,
  SettlementOutcome,
  LedgerEntryType,
} from '@prisma/client';
import { DEFAULT_SCORING_RULES, getIsoWeekKey } from '@pakkaxi/shared';

export async function seedPhase2Data(prisma: PrismaClient, seasonId: string) {
  console.log('Seeding Phase 2 predictions, Playing XIs, scorecards, ledger & snapshots...');

  const teams = await prisma.team.findMany();
  const teamByCode = new Map(teams.map((t) => [t.code, t]));

  const players = await prisma.player.findMany();
  const playerByName = new Map(players.map((p) => [p.fullName, p]));

  const categories = await prisma.predictionCategory.findMany();
  const catByCode = new Map(categories.map((c) => [c.code, c]));

  const users = await prisma.user.findMany();
  const userByUsername = new Map(users.map((u) => [u.username, u]));

  const matches = await prisma.match.findMany({
    where: { seasonId },
    orderBy: { matchNumber: 'asc' },
  });
  const matchByNum = new Map(matches.map((m) => [m.matchNumber, m]));

  const squads = await prisma.teamSquad.findMany({
    where: { seasonId },
    include: { player: true, team: true },
  });
  const squadByTeam = new Map<string, typeof squads>();
  for (const s of squads) {
    const arr = squadByTeam.get(s.team.code) ?? [];
    arr.push(s);
    squadByTeam.set(s.team.code, arr);
  }

  // 1. Seed Playing XI (11 + 1 Impact Player) for Matches #1-#4
  for (const num of [1, 2, 3, 4]) {
    const match = matchByNum.get(num);
    if (!match) continue;
    const homeTeam = teams.find((t) => t.id === match.homeTeamId)!;
    const awayTeam = teams.find((t) => t.id === match.awayTeamId)!;

    for (const tc of [homeTeam.code, awayTeam.code]) {
      const tSquad = squadByTeam.get(tc) ?? [];
      const teamId = teamByCode.get(tc)!.id;
      for (let i = 0; i < tSquad.length; i++) {
        const sp = tSquad[i]!;
        await prisma.matchPlayingXI.upsert({
          where: { matchId_playerId: { matchId: match.id, playerId: sp.playerId } },
          update: { isConfirmed: true, isImpactPlayer: i === 11, battingOrder: i + 1 },
          create: {
            matchId: match.id,
            teamId,
            playerId: sp.playerId,
            isConfirmed: true,
            isImpactPlayer: i === 11,
            battingOrder: i + 1,
          },
        });
      }
    }
  }

  // 2. Seed rich PlayerMatchStatistics, MatchScorecard, and MatchResult details for Matches #1-#3
  const completedDetails: Array<{
    num: number;
    potm: string;
    topScorer: string;
    topWicket: string;
    stats: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; wkts: number; overs: string; conceded: number }>;
    innings: Array<{ teamCode: string; scoreText: string; batting: Array<{ player: string; runs: number; balls: number; fours: number; sixes: number }>; bowling: Array<{ player: string; overs: string; runs: number; wickets: number }> }>;
  }> = [
    {
      num: 1,
      potm: 'Ruturaj Gaikwad',
      topScorer: 'Ruturaj Gaikwad',
      topWicket: 'Matheesha Pathirana',
      stats: [
        { name: 'Ruturaj Gaikwad', runs: 78, balls: 51, fours: 8, sixes: 3, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Shivam Dube', runs: 44, balls: 26, fours: 2, sixes: 4, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Suryakumar Yadav', runs: 69, balls: 42, fours: 7, sixes: 3, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Rohit Sharma', runs: 41, balls: 29, fours: 5, sixes: 1, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Matheesha Pathirana', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 3, overs: '4.0', conceded: 29 },
        { name: 'Jasprit Bumrah', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 2, overs: '4.0', conceded: 26 },
        { name: 'Ravindra Jadeja', runs: 22, balls: 15, fours: 2, sixes: 0, wkts: 2, overs: '4.0', conceded: 31 },
      ],
      innings: [
        {
          teamCode: 'CSK',
          scoreText: '198/5 (20.0)',
          batting: [
            { player: 'Ruturaj Gaikwad', runs: 78, balls: 51, fours: 8, sixes: 3 },
            { player: 'Devon Conway', runs: 32, balls: 24, fours: 4, sixes: 0 },
            { player: 'Shivam Dube', runs: 44, balls: 26, fours: 2, sixes: 4 },
            { player: 'Ravindra Jadeja', runs: 22, balls: 15, fours: 2, sixes: 0 },
          ],
          bowling: [
            { player: 'Jasprit Bumrah', overs: '4.0', runs: 26, wickets: 2 },
            { player: 'Trent Boult', overs: '4.0', runs: 39, wickets: 1 },
            { player: 'Hardik Pandya', overs: '3.0', runs: 34, wickets: 1 },
          ],
        },
        {
          teamCode: 'MI',
          scoreText: '189/7 (20.0)',
          batting: [
            { player: 'Rohit Sharma', runs: 41, balls: 29, fours: 5, sixes: 1 },
            { player: 'Suryakumar Yadav', runs: 69, balls: 42, fours: 7, sixes: 3 },
            { player: 'Tilak Varma', runs: 36, balls: 24, fours: 3, sixes: 1 },
          ],
          bowling: [
            { player: 'Matheesha Pathirana', overs: '4.0', runs: 29, wickets: 3 },
            { player: 'Ravindra Jadeja', overs: '4.0', runs: 31, wickets: 2 },
            { player: 'Noor Ahmad', overs: '4.0', runs: 34, wickets: 1 },
          ],
        },
      ],
    },
    {
      num: 2,
      potm: 'Sunil Narine',
      topScorer: 'Virat Kohli',
      topWicket: 'Varun Chakravarthy',
      stats: [
        { name: 'Virat Kohli', runs: 84, balls: 55, fours: 9, sixes: 2, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Phil Salt', runs: 48, balls: 25, fours: 5, sixes: 3, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Sunil Narine', runs: 67, balls: 33, fours: 7, sixes: 4, wkts: 2, overs: '4.0', conceded: 28 },
        { name: 'Andre Russell', runs: 46, balls: 21, fours: 2, sixes: 5, wkts: 1, overs: '2.0', conceded: 24 },
        { name: 'Varun Chakravarthy', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 3, overs: '4.0', conceded: 32 },
        { name: 'Josh Hazlewood', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 2, overs: '4.0', conceded: 35 },
      ],
      innings: [
        {
          teamCode: 'RCB',
          scoreText: '211/6 (20.0)',
          batting: [
            { player: 'Virat Kohli', runs: 84, balls: 55, fours: 9, sixes: 2 },
            { player: 'Phil Salt', runs: 48, balls: 25, fours: 5, sixes: 3 },
            { player: 'Rajat Patidar', runs: 39, balls: 22, fours: 3, sixes: 2 },
          ],
          bowling: [
            { player: 'Varun Chakravarthy', overs: '4.0', runs: 32, wickets: 3 },
            { player: 'Sunil Narine', overs: '4.0', runs: 28, wickets: 2 },
          ],
        },
        {
          teamCode: 'KKR',
          scoreText: '214/4 (19.2)',
          batting: [
            { player: 'Sunil Narine', runs: 67, balls: 33, fours: 7, sixes: 4 },
            { player: 'Venkatesh Iyer', runs: 51, balls: 34, fours: 5, sixes: 2 },
            { player: 'Andre Russell', runs: 46, balls: 21, fours: 2, sixes: 5 },
          ],
          bowling: [
            { player: 'Josh Hazlewood', overs: '4.0', runs: 35, wickets: 2 },
            { player: 'Bhuvneshwar Kumar', overs: '3.2', runs: 38, wickets: 1 },
          ],
        },
      ],
    },
    {
      num: 3,
      potm: 'Travis Head',
      topScorer: 'Travis Head',
      topWicket: 'Pat Cummins',
      stats: [
        { name: 'Travis Head', runs: 92, balls: 46, fours: 10, sixes: 5, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Heinrich Klaasen', runs: 58, balls: 27, fours: 3, sixes: 5, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Yashasvi Jaiswal', runs: 64, balls: 39, fours: 7, sixes: 2, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Sanju Samson', runs: 51, balls: 31, fours: 4, sixes: 3, wkts: 0, overs: '0.0', conceded: 0 },
        { name: 'Pat Cummins', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 3, overs: '4.0', conceded: 30 },
        { name: 'Mohammed Shami', runs: 0, balls: 0, fours: 0, sixes: 0, wkts: 2, overs: '4.0', conceded: 33 },
      ],
      innings: [
        {
          teamCode: 'SRH',
          scoreText: '224/4 (20.0)',
          batting: [
            { player: 'Travis Head', runs: 92, balls: 46, fours: 10, sixes: 5 },
            { player: 'Abhishek Sharma', runs: 42, balls: 21, fours: 4, sixes: 3 },
            { player: 'Heinrich Klaasen', runs: 58, balls: 27, fours: 3, sixes: 5 },
          ],
          bowling: [
            { player: 'Jofra Archer', overs: '4.0', runs: 42, wickets: 2 },
            { player: 'Wanindu Hasaranga', overs: '4.0', runs: 37, wickets: 1 },
          ],
        },
        {
          teamCode: 'RR',
          scoreText: '201/8 (20.0)',
          batting: [
            { player: 'Yashasvi Jaiswal', runs: 64, balls: 39, fours: 7, sixes: 2 },
            { player: 'Sanju Samson', runs: 51, balls: 31, fours: 4, sixes: 3 },
          ],
          bowling: [
            { player: 'Pat Cummins', overs: '4.0', runs: 30, wickets: 3 },
            { player: 'Mohammed Shami', overs: '4.0', runs: 33, wickets: 2 },
          ],
        },
      ],
    },
  ];

  for (const cd of completedDetails) {
    const match = matchByNum.get(cd.num);
    if (!match) continue;
    for (const s of cd.stats) {
      const p = playerByName.get(s.name);
      if (!p) continue;
      await prisma.playerMatchStatistics.upsert({
        where: { matchId_playerId: { matchId: match.id, playerId: p.id } },
        update: { runs: s.runs, ballsFaced: s.balls, fours: s.fours, sixes: s.sixes, wickets: s.wkts, oversBowled: s.overs, runsConceded: s.conceded },
        create: { matchId: match.id, playerId: p.id, runs: s.runs, ballsFaced: s.balls, fours: s.fours, sixes: s.sixes, wickets: s.wkts, oversBowled: s.overs, runsConceded: s.conceded },
      });
    }
    await prisma.matchScorecard.upsert({
      where: { matchId: match.id },
      update: { inningsJson: { innings: cd.innings }, summaryText: 'Official scorecard synced (Simulated)' },
      create: { matchId: match.id, inningsJson: { innings: cd.innings }, summaryText: 'Official scorecard synced (Simulated)' },
    });

    const potm = playerByName.get(cd.potm);
    const ts = playerByName.get(cd.topScorer);
    const tw = playerByName.get(cd.topWicket);
    await prisma.matchResult.update({
      where: { matchId: match.id },
      data: {
        playerOfMatchId: potm?.id ?? null,
        topScorerIds: ts ? [ts.id] : [],
        topWicketTakerIds: tw ? [tw.id] : [],
      },
    });
  }

  // Live Match #4 partial scorecard
  const liveMatch = matchByNum.get(4);
  if (liveMatch) {
    await prisma.matchScorecard.upsert({
      where: { matchId: liveMatch.id },
      update: {},
      create: {
        matchId: liveMatch.id,
        summaryText: 'MI 164/4 in 16.2 overs (Live simulated)',
        inningsJson: {
          innings: [
            {
              teamCode: 'MI',
              scoreText: '164/4 (16.2)',
              batting: [
                { player: 'Rohit Sharma', runs: 38, balls: 24, fours: 4, sixes: 2 },
                { player: 'Suryakumar Yadav', runs: 62, balls: 34, fours: 6, sixes: 3 },
                { player: 'Tilak Varma', runs: 29, balls: 21, fours: 2, sixes: 1 },
                { player: 'Hardik Pandya', runs: 21, balls: 13, fours: 1, sixes: 2 },
              ],
              bowling: [
                { player: 'Josh Hazlewood', overs: '3.0', runs: 26, wickets: 2 },
                { player: 'Bhuvneshwar Kumar', overs: '3.2', runs: 31, wickets: 1 },
                { player: 'Krunal Pandya', overs: '4.0', runs: 29, wickets: 1 },
              ],
            },
          ],
        },
      },
    });
  }

  // 3. Seed GLOBAL & ROOM Predictions + Settlements + PointsLedger idempotently
  const chaiRoom = await prisma.room.findUnique({ where: { slug: 'chai-and-cricket-club' } });
  const hostelRoom = await prisma.room.findUnique({ where: { slug: 'hostel-block-b-xi' } });

  const winnerCat = catByCode.get('MATCH_WINNER')!;
  const tossCat = catByCode.get('TOSS_WINNER')!;
  const mvpCat = catByCode.get('PLAYER_OF_THE_MATCH')!;

  async function upsertPredictionAndLedger(params: {
    username: string;
    matchNum: number;
    scope: PredictionScope;
    roomId: string | null;
    catCode: string;
    teamCode?: string;
    playerName?: string;
    outcome?: SettlementOutcome;
    points?: number;
    lockOffsetMins?: number;
  }) {
    const user = userByUsername.get(params.username);
    const match = matchByNum.get(params.matchNum);
    const cat = catByCode.get(params.catCode);
    if (!user || !match || !cat) return;

    const existing = await prisma.prediction.findFirst({
      where: {
        userId: user.id,
        matchId: match.id,
        scope: params.scope,
        roomId: params.roomId,
        categoryId: cat.id,
        deletedAt: null,
      },
    });

    const lockedAt = new Date(match.lockAtUtc.getTime() - (params.lockOffsetMins ?? 15) * 60 * 1000);
    const pred =
      existing ??
      (await prisma.prediction.create({
        data: {
          userId: user.id,
          matchId: match.id,
          roomId: params.roomId,
          scope: params.scope,
          categoryId: cat.id,
          selectedTeamId: params.teamCode ? teamByCode.get(params.teamCode)?.id ?? null : null,
          selectedPlayerId: params.playerName ? playerByName.get(params.playerName)?.id ?? null : null,
          status: params.outcome ? PredictionStatus.SETTLED : PredictionStatus.LOCKED,
          submittedAt: lockedAt,
          lockedAt,
        },
      }));

    if (params.outcome && typeof params.points === 'number') {
      const settlement = await prisma.predictionSettlement.upsert({
        where: { predictionId_revision: { predictionId: pred.id, revision: 1 } },
        update: {},
        create: {
          predictionId: pred.id,
          revision: 1,
          outcome: params.outcome,
          basePoints: cat.defaultPoints,
          multiplier: 1,
          awardedPoints: params.points,
          settledAt: match.startTimeUtc,
        },
      });

      if (params.points !== 0) {
        const key = `${pred.id}:rev1:AWARD`;
        await prisma.pointsLedger.upsert({
          where: { idempotencyKey: key },
          update: {},
          create: {
            userId: user.id,
            roomId: params.roomId,
            matchId: match.id,
            settlementId: settlement.id,
            idempotencyKey: key,
            entryType: LedgerEntryType.AWARD,
            deltaPoints: params.points,
            note: `Seeded Match #${params.matchNum} ${params.catCode}`,
            createdAt: match.startTimeUtc,
          },
        });
      }
    }
  }

  // Matches 1-3 GLOBAL picks & settlements
  const globalPicks: Array<[string, number, string, string, SettlementOutcome, number, number]> = [
    // Match 1 (CSK won, toss CSK, POTM Ruturaj)
    ['priya_mi', 1, 'MATCH_WINNER', 'CSK', 'CORRECT', 10, 45],
    ['priya_mi', 1, 'TOSS_WINNER', 'CSK', 'CORRECT', 5, 50],
    ['arjun_csk', 1, 'MATCH_WINNER', 'CSK', 'CORRECT', 10, 60],
    ['arjun_csk', 1, 'TOSS_WINNER', 'MI', 'INCORRECT', 0, 55],
    ['meera_kkr', 1, 'MATCH_WINNER', 'CSK', 'CORRECT', 10, 30],
    ['kabir_rcb', 1, 'MATCH_WINNER', 'MI', 'INCORRECT', 0, 20],
    ['rohan_srh', 1, 'MATCH_WINNER', 'CSK', 'CORRECT', 10, 25],
    // Match 2 (KKR won, toss KKR, POTM Sunil Narine)
    ['priya_mi', 2, 'MATCH_WINNER', 'KKR', 'CORRECT', 10, 40],
    ['arjun_csk', 2, 'MATCH_WINNER', 'KKR', 'CORRECT', 10, 35],
    ['meera_kkr', 2, 'MATCH_WINNER', 'KKR', 'CORRECT', 10, 55],
    ['kabir_rcb', 2, 'MATCH_WINNER', 'RCB', 'INCORRECT', 0, 50],
    ['rohan_srh', 2, 'MATCH_WINNER', 'RCB', 'INCORRECT', 0, 15],
    // Match 3 (SRH won, toss SRH, POTM Travis Head)
    ['priya_mi', 3, 'MATCH_WINNER', 'SRH', 'CORRECT', 10, 40],
    ['arjun_csk', 3, 'MATCH_WINNER', 'SRH', 'CORRECT', 10, 35],
    ['meera_kkr', 3, 'MATCH_WINNER', 'RR', 'INCORRECT', 0, 30],
    ['kabir_rcb', 3, 'MATCH_WINNER', 'SRH', 'CORRECT', 10, 25],
    ['rohan_srh', 3, 'MATCH_WINNER', 'SRH', 'CORRECT', 10, 65],
  ];

  for (const [username, num, catCode, teamCode, outcome, points, mins] of globalPicks) {
    await upsertPredictionAndLedger({ username, matchNum: num, scope: PredictionScope.GLOBAL, roomId: null, catCode, teamCode, outcome, points, lockOffsetMins: mins });
  }

  // POTM picks (with Winner+MVP combo bonus seeded on Priya & Arjun)
  await upsertPredictionAndLedger({ username: 'priya_mi', matchNum: 1, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName: 'Ruturaj Gaikwad', outcome: 'CORRECT', points: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH });
  await upsertPredictionAndLedger({ username: 'arjun_csk', matchNum: 1, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName: 'Ruturaj Gaikwad', outcome: 'CORRECT', points: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH });
  await upsertPredictionAndLedger({ username: 'meera_kkr', matchNum: 2, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName: 'Sunil Narine', outcome: 'CORRECT', points: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH });
  await upsertPredictionAndLedger({ username: 'priya_mi', matchNum: 3, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName: 'Travis Head', outcome: 'CORRECT', points: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH });
  await upsertPredictionAndLedger({ username: 'rohan_srh', matchNum: 3, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName: 'Travis Head', outcome: 'CORRECT', points: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH });

  // Match 4 (LIVE) LOCKED picks so the Reveals tab shows real community distribution!
  const livePicks: Array<[string, string, string]> = [
    ['priya_mi', 'MI', 'Suryakumar Yadav'],
    ['arjun_csk', 'MI', 'Jasprit Bumrah'],
    ['meera_kkr', 'RCB', 'Virat Kohli'],
    ['kabir_rcb', 'RCB', 'Virat Kohli'],
    ['rohan_srh', 'MI', 'Rohit Sharma'],
  ];
  for (const [username, tc, playerName] of livePicks) {
    await upsertPredictionAndLedger({ username, matchNum: 4, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'MATCH_WINNER', teamCode: tc });
    await upsertPredictionAndLedger({ username, matchNum: 4, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'TOSS_WINNER', teamCode: tc });
    await upsertPredictionAndLedger({ username, matchNum: 4, scope: PredictionScope.GLOBAL, roomId: null, catCode: 'PLAYER_OF_THE_MATCH', playerName });
  }

  // Room-scoped predictions (isolated from GLOBAL scores!)
  if (chaiRoom) {
    await upsertPredictionAndLedger({ username: 'arjun_csk', matchNum: 1, scope: PredictionScope.ROOM, roomId: chaiRoom.id, catCode: 'MATCH_WINNER', teamCode: 'CSK', outcome: 'CORRECT', points: 10 });
    await upsertPredictionAndLedger({ username: 'priya_mi', matchNum: 1, scope: PredictionScope.ROOM, roomId: chaiRoom.id, catCode: 'MATCH_WINNER', teamCode: 'MI', outcome: 'INCORRECT', points: 0 });
    await upsertPredictionAndLedger({ username: 'kabir_rcb', matchNum: 2, scope: PredictionScope.ROOM, roomId: chaiRoom.id, catCode: 'MATCH_WINNER', teamCode: 'KKR', outcome: 'CORRECT', points: 10 });
    await upsertPredictionAndLedger({ username: 'meera_kkr', matchNum: 2, scope: PredictionScope.ROOM, roomId: chaiRoom.id, catCode: 'MATCH_WINNER', teamCode: 'KKR', outcome: 'CORRECT', points: 10 });
    await upsertPredictionAndLedger({ username: 'arjun_csk', matchNum: 4, scope: PredictionScope.ROOM, roomId: chaiRoom.id, catCode: 'MATCH_WINNER', teamCode: 'MI' });
  }
  if (hostelRoom) {
    await upsertPredictionAndLedger({ username: 'kabir_rcb', matchNum: 3, scope: PredictionScope.ROOM, roomId: hostelRoom.id, catCode: 'MATCH_WINNER', teamCode: 'SRH', outcome: 'CORRECT', points: 10 });
    await upsertPredictionAndLedger({ username: 'arjun_csk', matchNum: 3, scope: PredictionScope.ROOM, roomId: hostelRoom.id, catCode: 'MATCH_WINNER', teamCode: 'RR', outcome: 'INCORRECT', points: 0 });
    await upsertPredictionAndLedger({ username: 'rohan_srh', matchNum: 3, scope: PredictionScope.ROOM, roomId: hostelRoom.id, catCode: 'MATCH_WINNER', teamCode: 'SRH', outcome: 'CORRECT', points: 10 });
  }

  // Recompute GLOBAL leaderboard snapshots for movement delta baselines
  const weekKey = getIsoWeekKey(new Date());
  const prevRanks: Record<string, number> = {
    priya_mi: 2,
    arjun_csk: 1,
    meera_kkr: 3,
    kabir_rcb: 5,
    rohan_srh: 4,
  };
  const globalTotals: Array<{ username: string; pts: number; correct: number; total: number; streak: number }> = [];
  for (const u of users) {
    const agg = await prisma.pointsLedger.aggregate({
      where: { userId: u.id, roomId: null },
      _sum: { deltaPoints: true },
    });
    const preds = await prisma.prediction.findMany({
      where: { userId: u.id, scope: PredictionScope.GLOBAL, status: PredictionStatus.SETTLED },
      include: { settlements: { orderBy: { revision: 'desc' }, take: 1 } },
    });
    const correct = preds.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT).length;
    const total = preds.length;
    const pts = agg._sum.deltaPoints ?? 0;

    // Preserve friendly seeded profile numbers only if user has >= 1 settled ledger entry
    if (total > 0) {
      await prisma.userProfile.update({
        where: { userId: u.id },
        data: {
          totalPoints: pts,
          totalPredictions: total,
          correctPicks: correct,
        },
      });
    }
    globalTotals.push({ username: u.username, pts, correct, total, streak: u.username === 'priya_mi' ? 3 : u.username === 'arjun_csk' ? 2 : 1 });
  }

  globalTotals.sort((a, b) => b.pts - a.pts || b.correct - a.correct);
  for (let i = 0; i < globalTotals.length; i++) {
    const row = globalTotals[i]!;
    const u = userByUsername.get(row.username)!;
    const acc = row.total > 0 ? Math.round((row.correct / row.total) * 1000) / 10 : 0;
    await prisma.leaderboardSnapshot.upsert({
      where: {
        scope_scopeId_periodType_periodKey_userId: {
          scope: 'GLOBAL',
          scopeId: 'global',
          periodType: 'WEEKLY',
          periodKey: weekKey,
          userId: u.id,
        },
      },
      update: { rank: i + 1, previousRank: prevRanks[row.username] ?? null, totalPoints: row.pts, accuracyPct: acc, correctPredictions: row.correct, totalPredictions: row.total, winningStreak: row.streak },
      create: {
        scope: 'GLOBAL',
        scopeId: 'global',
        periodType: 'WEEKLY',
        periodKey: weekKey,
        userId: u.id,
        rank: i + 1,
        previousRank: prevRanks[row.username] ?? null,
        totalPoints: row.pts,
        accuracyPct: acc,
        correctPredictions: row.correct,
        totalPredictions: row.total,
        winningStreak: row.streak,
      },
    });
  }

  // Silence unused lint refs
  void winnerCat;
  void tossCat;
  void mvpCat;

  console.log('Phase 2 seed completed cleanly.');
}
