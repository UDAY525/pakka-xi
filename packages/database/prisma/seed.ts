import { PrismaClient, MatchStatus, RoomVisibility, RoomMemberRole, AchievementRarity, ChatChannelType } from '@prisma/client';
import { DEFAULT_SCORING_RULES, INITIAL_ACHIEVEMENTS, IPL_TEAMS } from '@pakkaxi/shared';
import { seedPhase2Data } from './seed-phase2';
import { seedPhase3Data } from './seed-phase3';

const prisma = new PrismaClient();

const VENUES = [
  { name: 'M. A. Chidambaram Stadium', city: 'Chennai', capacity: 38200 },
  { name: 'Wankhede Stadium', city: 'Mumbai', capacity: 33108 },
  { name: 'M. Chinnaswamy Stadium', city: 'Bengaluru', capacity: 40000 },
  { name: 'Eden Gardens', city: 'Kolkata', capacity: 68000 },
  { name: 'Rajiv Gandhi International Stadium', city: 'Hyderabad', capacity: 55000 },
  { name: 'Sawai Mansingh Stadium', city: 'Jaipur', capacity: 30000 },
  { name: 'Arun Jaitley Stadium', city: 'New Delhi', capacity: 41842 },
  { name: 'Narendra Modi Stadium', city: 'Ahmedabad', capacity: 132000 },
  { name: 'Ekana Cricket Stadium', city: 'Lucknow', capacity: 50000 },
  { name: 'Maharaja Yadavindra Singh Stadium', city: 'Mullanpur', capacity: 38000 },
];

const SQUAD_TEMPLATES: Record<string, Array<{ fullName: string; shortName: string; role: string; isCaptain?: boolean; isKeeper?: boolean }>> = {
  CSK: [
    { fullName: 'Ruturaj Gaikwad', shortName: 'R. Gaikwad', role: 'BATTER', isCaptain: true },
    { fullName: 'MS Dhoni', shortName: 'MS Dhoni', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Ravindra Jadeja', shortName: 'R. Jadeja', role: 'ALL_ROUNDER' },
    { fullName: 'Shivam Dube', shortName: 'S. Dube', role: 'ALL_ROUNDER' },
    { fullName: 'Matheesha Pathirana', shortName: 'M. Pathirana', role: 'BOWLER' },
    { fullName: 'Devon Conway', shortName: 'D. Conway', role: 'BATTER' },
    { fullName: 'Rachin Ravindra', shortName: 'R. Ravindra', role: 'ALL_ROUNDER' },
    { fullName: 'Khaleel Ahmed', shortName: 'K. Ahmed', role: 'BOWLER' },
    { fullName: 'Noor Ahmad', shortName: 'N. Ahmad', role: 'BOWLER' },
    { fullName: 'Rahul Tripathi', shortName: 'R. Tripathi', role: 'BATTER' },
    { fullName: 'Ravichandran Ashwin', shortName: 'R. Ashwin', role: 'ALL_ROUNDER' },
    { fullName: 'Sam Curran', shortName: 'S. Curran', role: 'ALL_ROUNDER' },
  ],
  MI: [
    { fullName: 'Hardik Pandya', shortName: 'H. Pandya', role: 'ALL_ROUNDER', isCaptain: true },
    { fullName: 'Rohit Sharma', shortName: 'R. Sharma', role: 'BATTER' },
    { fullName: 'Jasprit Bumrah', shortName: 'J. Bumrah', role: 'BOWLER' },
    { fullName: 'Suryakumar Yadav', shortName: 'S. Yadav', role: 'BATTER' },
    { fullName: 'Tilak Varma', shortName: 'T. Varma', role: 'BATTER' },
    { fullName: 'Trent Boult', shortName: 'T. Boult', role: 'BOWLER' },
    { fullName: 'Ryan Rickelton', shortName: 'R. Rickelton', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Deepak Chahar', shortName: 'D. Chahar', role: 'BOWLER' },
    { fullName: 'Naman Dhir', shortName: 'N. Dhir', role: 'ALL_ROUNDER' },
    { fullName: 'Mitchell Santner', shortName: 'M. Santner', role: 'ALL_ROUNDER' },
    { fullName: 'Will Jacks', shortName: 'W. Jacks', role: 'ALL_ROUNDER' },
    { fullName: 'Karn Sharma', shortName: 'K. Sharma', role: 'BOWLER' },
  ],
  RCB: [
    { fullName: 'Rajat Patidar', shortName: 'R. Patidar', role: 'BATTER', isCaptain: true },
    { fullName: 'Virat Kohli', shortName: 'V. Kohli', role: 'BATTER' },
    { fullName: 'Phil Salt', shortName: 'P. Salt', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Josh Hazlewood', shortName: 'J. Hazlewood', role: 'BOWLER' },
    { fullName: 'Bhuvneshwar Kumar', shortName: 'B. Kumar', role: 'BOWLER' },
    { fullName: 'Liam Livingstone', shortName: 'L. Livingstone', role: 'ALL_ROUNDER' },
    { fullName: 'Krunal Pandya', shortName: 'K. Pandya', role: 'ALL_ROUNDER' },
    { fullName: 'Yash Dayal', shortName: 'Y. Dayal', role: 'BOWLER' },
    { fullName: 'Jitesh Sharma', shortName: 'J. Sharma', role: 'WICKET_KEEPER' },
    { fullName: 'Tim David', shortName: 'T. David', role: 'BATTER' },
    { fullName: 'Suyash Sharma', shortName: 'S. Sharma', role: 'BOWLER' },
    { fullName: 'Devdutt Padikkal', shortName: 'D. Padikkal', role: 'BATTER' },
  ],
  KKR: [
    { fullName: 'Ajinkya Rahane', shortName: 'A. Rahane', role: 'BATTER', isCaptain: true },
    { fullName: 'Sunil Narine', shortName: 'S. Narine', role: 'ALL_ROUNDER' },
    { fullName: 'Andre Russell', shortName: 'A. Russell', role: 'ALL_ROUNDER' },
    { fullName: 'Rinku Singh', shortName: 'R. Singh', role: 'BATTER' },
    { fullName: 'Varun Chakravarthy', shortName: 'V. Chakravarthy', role: 'BOWLER' },
    { fullName: 'Venkatesh Iyer', shortName: 'V. Iyer', role: 'ALL_ROUNDER' },
    { fullName: 'Quinton de Kock', shortName: 'Q. de Kock', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Harshit Rana', shortName: 'H. Rana', role: 'BOWLER' },
    { fullName: 'Ramandeep Singh', shortName: 'R. Singh Jr', role: 'ALL_ROUNDER' },
    { fullName: 'Anrich Nortje', shortName: 'A. Nortje', role: 'BOWLER' },
    { fullName: 'Angkrish Raghuvanshi', shortName: 'A. Raghuvanshi', role: 'BATTER' },
    { fullName: 'Vaibhav Arora', shortName: 'V. Arora', role: 'BOWLER' },
  ],
  SRH: [
    { fullName: 'Pat Cummins', shortName: 'P. Cummins', role: 'BOWLER', isCaptain: true },
    { fullName: 'Travis Head', shortName: 'T. Head', role: 'BATTER' },
    { fullName: 'Abhishek Sharma', shortName: 'A. Sharma', role: 'ALL_ROUNDER' },
    { fullName: 'Heinrich Klaasen', shortName: 'H. Klaasen', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Nitish Kumar Reddy', shortName: 'N. Reddy', role: 'ALL_ROUNDER' },
    { fullName: 'Ishan Kishan', shortName: 'I. Kishan', role: 'WICKET_KEEPER' },
    { fullName: 'Mohammed Shami', shortName: 'M. Shami', role: 'BOWLER' },
    { fullName: 'Harshal Patel', shortName: 'H. Patel', role: 'BOWLER' },
    { fullName: 'Rahul Chahar', shortName: 'R. Chahar', role: 'BOWLER' },
    { fullName: 'Adam Zampa', shortName: 'A. Zampa', role: 'BOWLER' },
    { fullName: 'Abhinav Manohar', shortName: 'A. Manohar', role: 'BATTER' },
    { fullName: 'Simarjeet Singh', shortName: 'S. Singh', role: 'BOWLER' },
  ],
  RR: [
    { fullName: 'Sanju Samson', shortName: 'S. Samson', role: 'WICKET_KEEPER', isCaptain: true, isKeeper: true },
    { fullName: 'Yashasvi Jaiswal', shortName: 'Y. Jaiswal', role: 'BATTER' },
    { fullName: 'Riyan Parag', shortName: 'R. Parag', role: 'ALL_ROUNDER' },
    { fullName: 'Dhruv Jurel', shortName: 'D. Jurel', role: 'WICKET_KEEPER' },
    { fullName: 'Shimron Hetmyer', shortName: 'S. Hetmyer', role: 'BATTER' },
    { fullName: 'Jofra Archer', shortName: 'J. Archer', role: 'BOWLER' },
    { fullName: 'Sandeep Sharma', shortName: 'S. Sharma', role: 'BOWLER' },
    { fullName: 'Wanindu Hasaranga', shortName: 'W. Hasaranga', role: 'ALL_ROUNDER' },
    { fullName: 'Maheesh Theekshana', shortName: 'M. Theekshana', role: 'BOWLER' },
    { fullName: 'Tushar Deshpande', shortName: 'T. Deshpande', role: 'BOWLER' },
    { fullName: 'Nitish Rana', shortName: 'N. Rana', role: 'BATTER' },
    { fullName: 'Shubham Dubey', shortName: 'S. Dubey', role: 'BATTER' },
  ],
  DC: [
    { fullName: 'Axar Patel', shortName: 'A. Patel', role: 'ALL_ROUNDER', isCaptain: true },
    { fullName: 'KL Rahul', shortName: 'KL Rahul', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Kuldeep Yadav', shortName: 'K. Yadav', role: 'BOWLER' },
    { fullName: 'Mitchell Starc', shortName: 'M. Starc', role: 'BOWLER' },
    { fullName: 'Tristan Stubbs', shortName: 'T. Stubbs', role: 'BATTER' },
    { fullName: 'Jake Fraser-McGurk', shortName: 'J. Fraser-McGurk', role: 'BATTER' },
    { fullName: 'Faf du Plessis', shortName: 'F. du Plessis', role: 'BATTER' },
    { fullName: 'T Natarajan', shortName: 'T. Natarajan', role: 'BOWLER' },
    { fullName: 'Mukesh Kumar', shortName: 'M. Kumar', role: 'BOWLER' },
    { fullName: 'Abishek Porel', shortName: 'A. Porel', role: 'WICKET_KEEPER' },
    { fullName: 'Ashutosh Sharma', shortName: 'A. Sharma', role: 'ALL_ROUNDER' },
    { fullName: 'Mohit Sharma', shortName: 'M. Sharma', role: 'BOWLER' },
  ],
  PBKS: [
    { fullName: 'Shreyas Iyer', shortName: 'S. Iyer', role: 'BATTER', isCaptain: true },
    { fullName: 'Arshdeep Singh', shortName: 'A. Singh', role: 'BOWLER' },
    { fullName: 'Yuzvendra Chahal', shortName: 'Y. Chahal', role: 'BOWLER' },
    { fullName: 'Glenn Maxwell', shortName: 'G. Maxwell', role: 'ALL_ROUNDER' },
    { fullName: 'Marcus Stoinis', shortName: 'M. Stoinis', role: 'ALL_ROUNDER' },
    { fullName: 'Prabhsimran Singh', shortName: 'P. Singh', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Shashank Singh', shortName: 'S. Singh', role: 'ALL_ROUNDER' },
    { fullName: 'Marco Jansen', shortName: 'M. Jansen', role: 'ALL_ROUNDER' },
    { fullName: 'Nehal Wadhera', shortName: 'N. Wadhera', role: 'BATTER' },
    { fullName: 'Lockie Ferguson', shortName: 'L. Ferguson', role: 'BOWLER' },
    { fullName: 'Harpreet Brar', shortName: 'H. Brar', role: 'ALL_ROUNDER' },
    { fullName: 'Josh Inglis', shortName: 'J. Inglis', role: 'WICKET_KEEPER' },
  ],
  GT: [
    { fullName: 'Shubman Gill', shortName: 'S. Gill', role: 'BATTER', isCaptain: true },
    { fullName: 'Rashid Khan', shortName: 'R. Khan', role: 'ALL_ROUNDER' },
    { fullName: 'Jos Buttler', shortName: 'J. Buttler', role: 'WICKET_KEEPER', isKeeper: true },
    { fullName: 'Mohammed Siraj', shortName: 'M. Siraj', role: 'BOWLER' },
    { fullName: 'Kagiso Rabada', shortName: 'K. Rabada', role: 'BOWLER' },
    { fullName: 'Sai Sudharsan', shortName: 'S. Sudharsan', role: 'BATTER' },
    { fullName: 'Rahul Tewatia', shortName: 'R. Tewatia', role: 'ALL_ROUNDER' },
    { fullName: 'Washington Sundar', shortName: 'W. Sundar', role: 'ALL_ROUNDER' },
    { fullName: 'Prasidh Krishna', shortName: 'P. Krishna', role: 'BOWLER' },
    { fullName: 'Shahrukh Khan', shortName: 'S. Khan', role: 'BATTER' },
    { fullName: 'Gerald Coetzee', shortName: 'G. Coetzee', role: 'BOWLER' },
    { fullName: 'Mahipal Lomror', shortName: 'M. Lomror', role: 'ALL_ROUNDER' },
  ],
  LSG: [
    { fullName: 'Rishabh Pant', shortName: 'R. Pant', role: 'WICKET_KEEPER', isCaptain: true, isKeeper: true },
    { fullName: 'Nicholas Pooran', shortName: 'N. Pooran', role: 'WICKET_KEEPER' },
    { fullName: 'Mayank Yadav', shortName: 'M. Yadav', role: 'BOWLER' },
    { fullName: 'Ravi Bishnoi', shortName: 'R. Bishnoi', role: 'BOWLER' },
    { fullName: 'Mitchell Marsh', shortName: 'M. Marsh', role: 'ALL_ROUNDER' },
    { fullName: 'David Miller', shortName: 'D. Miller', role: 'BATTER' },
    { fullName: 'Aiden Markram', shortName: 'A. Markram', role: 'BATTER' },
    { fullName: 'Avesh Khan', shortName: 'A. Khan', role: 'BOWLER' },
    { fullName: 'Ayush Badoni', shortName: 'A. Badoni', role: 'BATTER' },
    { fullName: 'Abdul Samad', shortName: 'A. Samad', role: 'ALL_ROUNDER' },
    { fullName: 'Mohsin Khan', shortName: 'M. Khan', role: 'BOWLER' },
    { fullName: 'Shahbaz Ahmed', shortName: 'S. Ahmed', role: 'ALL_ROUNDER' },
  ],
};

function addHours(base: Date, hours: number): Date {
  return new Date(base.getTime() + hours * 3600 * 1000);
}

async function main() {
  console.log('Seeding PakkaXI database (simulated IPL 2027 dataset)...');

  // 1. Tournament & Season
  const tournament = await prisma.tournament.upsert({
    where: { code: 'IPL' },
    update: {},
    create: {
      code: 'IPL',
      name: 'Indian Premier League',
      shortName: 'IPL',
      sport: 'CRICKET',
      format: 'T20',
    },
  });

  const now = new Date();
  const season = await prisma.season.upsert({
    where: { tournamentId_year: { tournamentId: tournament.id, year: 2027 } },
    update: { isActive: true },
    create: {
      tournamentId: tournament.id,
      year: 2027,
      name: 'IPL 2027 (Simulated)',
      isActive: true,
      startsAt: addHours(now, -24 * 10),
      endsAt: addHours(now, 24 * 55),
      dataSource: 'MOCK',
    },
  });

  // 2. Teams
  const teamMap = new Map<string, string>();
  for (const t of IPL_TEAMS) {
    const team = await prisma.team.upsert({
      where: { code: t.code },
      update: {
        name: t.name,
        shortName: t.shortName,
        city: t.city,
        primaryColor: t.primaryColor,
        secondaryColor: t.secondaryColor,
      },
      create: {
        code: t.code,
        name: t.name,
        shortName: t.shortName,
        city: t.city,
        primaryColor: t.primaryColor,
        secondaryColor: t.secondaryColor,
      },
    });
    teamMap.set(t.code, team.id);
  }

  // 3. Venues
  const venueMap = new Map<string, string>();
  for (const v of VENUES) {
    const venue = await prisma.venue.upsert({
      where: { name: v.name },
      update: {},
      create: v,
    });
    venueMap.set(v.city, venue.id);
  }

  // 4. Players & Squads
  const playerMap = new Map<string, string>();
  for (const [teamCode, players] of Object.entries(SQUAD_TEMPLATES)) {
    const teamId = teamMap.get(teamCode)!;
    for (const p of players) {
      let existing = await prisma.player.findFirst({
        where: { fullName: p.fullName },
      });
      if (!existing) {
        existing = await prisma.player.create({
          data: {
            fullName: p.fullName,
            shortName: p.shortName,
            role: p.role,
          },
        });
      }
      playerMap.set(`${teamCode}:${p.fullName}`, existing.id);

      await prisma.teamSquad.upsert({
        where: {
          seasonId_teamId_playerId: {
            seasonId: season.id,
            teamId,
            playerId: existing.id,
          },
        },
        update: {
          isCaptain: Boolean(p.isCaptain),
          isKeeper: Boolean(p.isKeeper),
        },
        create: {
          seasonId: season.id,
          teamId,
          playerId: existing.id,
          isCaptain: Boolean(p.isCaptain),
          isKeeper: Boolean(p.isKeeper),
        },
      });
    }
  }

  // 5. Prediction Categories & Versioned Scoring Rules
  const categories = [
    { code: 'MATCH_WINNER', label: 'Match Winner', targetType: 'TEAM', defaultPoints: DEFAULT_SCORING_RULES.MATCH_WINNER, lockRule: 'PRE_MATCH' },
    { code: 'PLAYER_OF_THE_MATCH', label: 'Player of the Match', targetType: 'PLAYER', defaultPoints: DEFAULT_SCORING_RULES.PLAYER_OF_THE_MATCH, lockRule: 'PRE_MATCH' },
    { code: 'HIGHEST_RUN_SCORER', label: 'Highest Run Scorer', targetType: 'PLAYER', defaultPoints: DEFAULT_SCORING_RULES.HIGHEST_RUN_SCORER, lockRule: 'PRE_MATCH' },
    { code: 'HIGHEST_WICKET_TAKER', label: 'Highest Wicket-Taker', targetType: 'PLAYER', defaultPoints: DEFAULT_SCORING_RULES.HIGHEST_WICKET_TAKER, lockRule: 'PRE_MATCH' },
    { code: 'TOSS_WINNER', label: 'Toss Winner', targetType: 'TEAM', defaultPoints: DEFAULT_SCORING_RULES.TOSS_WINNER, lockRule: 'PRE_TOSS' },
  ];

  for (const cat of categories) {
    const record = await prisma.predictionCategory.upsert({
      where: { code: cat.code },
      update: { label: cat.label, defaultPoints: cat.defaultPoints },
      create: cat,
    });
    await prisma.scoringRule.upsert({
      where: { categoryId_version: { categoryId: record.id, version: 1 } },
      update: { points: cat.defaultPoints },
      create: {
        categoryId: record.id,
        version: 1,
        points: cat.defaultPoints,
        bonusMeta: cat.code === 'MATCH_WINNER' ? { winnerAndMvpBonus: DEFAULT_SCORING_RULES.WINNER_AND_MVP_BONUS } : undefined,
      },
    });
  }

  // 6. Achievements (14 cards)
  const achievementMap = new Map<string, string>();
  for (const a of INITIAL_ACHIEVEMENTS) {
    const ach = await prisma.achievement.upsert({
      where: { code: a.code },
      update: {
        name: a.name,
        description: a.description,
        rarity: a.rarity as AchievementRarity,
        targetValue: a.target,
      },
      create: {
        code: a.code,
        name: a.name,
        description: a.description,
        rarity: a.rarity as AchievementRarity,
        artworkKey: a.code.toLowerCase(),
        targetValue: a.target,
      },
    });
    achievementMap.set(a.code, ach.id);
  }

  // 7. Matches (Completed, Live, Playing XI Announced, Upcoming)
  const matchFixtures: Array<{
    num: number;
    home: string;
    away: string;
    city: string;
    offsetHours: number;
    status: MatchStatus;
    homeScore?: string;
    awayScore?: string;
    tossWinner?: string;
    tossDecision?: string;
    winner?: string;
    summary?: string;
    xiConfirmed?: boolean;
  }> = [
    { num: 1, home: 'CSK', away: 'MI', city: 'Chennai', offsetHours: -72, status: 'COMPLETED', homeScore: '198/5 (20.0)', awayScore: '189/7 (20.0)', tossWinner: 'CSK', tossDecision: 'BAT', winner: 'CSK', summary: 'CSK won by 9 runs', xiConfirmed: true },
    { num: 2, home: 'RCB', away: 'KKR', city: 'Bengaluru', offsetHours: -48, status: 'COMPLETED', homeScore: '211/6 (20.0)', awayScore: '214/4 (19.2)', tossWinner: 'KKR', tossDecision: 'BOWL', winner: 'KKR', summary: 'KKR won by 6 wickets', xiConfirmed: true },
    { num: 3, home: 'SRH', away: 'RR', city: 'Hyderabad', offsetHours: -24, status: 'COMPLETED', homeScore: '224/4 (20.0)', awayScore: '201/8 (20.0)', tossWinner: 'SRH', tossDecision: 'BAT', winner: 'SRH', summary: 'SRH won by 23 runs', xiConfirmed: true },
    { num: 4, home: 'MI', away: 'RCB', city: 'Mumbai', offsetHours: -1.5, status: 'LIVE', homeScore: '164/4 (16.2)', awayScore: 'Yet to bat', tossWinner: 'RCB', tossDecision: 'BOWL', xiConfirmed: true },
    { num: 5, home: 'CSK', away: 'RCB', city: 'Chennai', offsetHours: 4, status: 'SCHEDULED', xiConfirmed: false },
    { num: 6, home: 'GT', away: 'LSG', city: 'Ahmedabad', offsetHours: 22, status: 'SCHEDULED' },
    { num: 7, home: 'DC', away: 'PBKS', city: 'New Delhi', offsetHours: 28, status: 'SCHEDULED' },
    { num: 8, home: 'KKR', away: 'SRH', city: 'Kolkata', offsetHours: 46, status: 'SCHEDULED' },
    { num: 9, home: 'RR', away: 'CSK', city: 'Jaipur', offsetHours: 70, status: 'SCHEDULED' },
    { num: 10, home: 'LSG', away: 'MI', city: 'Lucknow', offsetHours: 94, status: 'SCHEDULED' },
    { num: 11, home: 'PBKS', away: 'GT', city: 'Mullanpur', offsetHours: 118, status: 'SCHEDULED' },
    { num: 12, home: 'RCB', away: 'SRH', city: 'Bengaluru', offsetHours: 142, status: 'SCHEDULED' },
  ];

  for (const fx of matchFixtures) {
    const startTimeUtc = addHours(now, fx.offsetHours);
    const tossTimeUtc = addHours(startTimeUtc, -0.5);
    const match = await prisma.match.upsert({
      where: { seasonId_matchNumber: { seasonId: season.id, matchNumber: fx.num } },
      update: {},
      create: {
        seasonId: season.id,
        matchNumber: fx.num,
        title: `${fx.home} vs ${fx.away}`,
        homeTeamId: teamMap.get(fx.home)!,
        awayTeamId: teamMap.get(fx.away)!,
        venueId: venueMap.get(fx.city)!,
        status: fx.status,
        startTimeUtc,
        tossTimeUtc,
        lockAtUtc: startTimeUtc,
        tossWinnerTeamId: fx.tossWinner ? teamMap.get(fx.tossWinner) : null,
        tossDecision: fx.tossDecision ?? null,
        homeScoreText: fx.homeScore ?? null,
        awayScoreText: fx.awayScore ?? null,
        playingXiConfirmed: Boolean(fx.xiConfirmed),
        dataSource: 'MOCK',
        lastSyncedAt: now,
        resultRevision: fx.winner ? 1 : 0,
      },
    });

    if (fx.winner && fx.summary) {
      await prisma.matchResult.upsert({
        where: { matchId: match.id },
        update: {},
        create: {
          matchId: match.id,
          winnerTeamId: teamMap.get(fx.winner)!,
          summary: fx.summary,
          officialConfirmed: true,
          confirmedAt: addHours(startTimeUtc, 3.5),
          revision: 1,
        },
      });
    }

    // Ensure a match chat channel exists
    const existingChannel = await prisma.chatChannel.findFirst({
      where: { type: ChatChannelType.MATCH, matchId: match.id },
    });
    if (!existingChannel) {
      await prisma.chatChannel.create({
        data: {
          type: ChatChannelType.MATCH,
          matchId: match.id,
          name: `${fx.home} vs ${fx.away} Live Thread`,
        },
      });
    }
  }

  // 8. Seed Users
  const seedUsers = [
    { email: 'arjun@pakkaxi.dev', username: 'arjun_csk', displayName: 'Arjun Nair', team: 'CSK', bio: 'Whistle Podu since 2008. Never bet against Chepauk spin.', pts: 145, total: 12, correct: 9, streak: 4, longest: 6 },
    { email: 'priya@pakkaxi.dev', username: 'priya_mi', displayName: 'Priya Sharma', team: 'MI', bio: 'Stats nerd, Boom believer, Pakka Challenge specialist.', pts: 160, total: 12, correct: 10, streak: 5, longest: 5 },
    { email: 'kabir@pakkaxi.dev', username: 'kabir_rcb', displayName: 'Kabir Menon', team: 'RCB', bio: 'Ee Sala Cup Namde — emotionally hedged with top-order picks.', pts: 115, total: 11, correct: 7, streak: 2, longest: 4 },
    { email: 'meera@pakkaxi.dev', username: 'meera_kkr', displayName: 'Meera Iyer', team: 'KKR', bio: 'Mystery spinners win championships. Korbo Lorbo Jeetbo.', pts: 130, total: 12, correct: 8, streak: 3, longest: 5 },
    { email: 'rohan@pakkaxi.dev', username: 'rohan_srh', displayName: 'Rohan Reddy', team: 'SRH', bio: '250+ or bust. Orange Army all season.', pts: 100, total: 10, correct: 6, streak: 1, longest: 3 },
  ];

  const userMap = new Map<string, string>();
  for (const u of seedUsers) {
    const user = await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: {
        email: u.email,
        username: u.username,
        onboardingComplete: true,
        profile: {
          create: {
            displayName: u.displayName,
            bio: u.bio,
            favouriteTeamId: teamMap.get(u.team),
            totalPoints: u.pts,
            totalPredictions: u.total,
            correctPicks: u.correct,
            currentStreak: u.streak,
            longestStreak: u.longest,
          },
        },
        preferences: {
          create: {},
        },
      },
    });
    userMap.set(u.username, user.id);

    // Seed starter achievement unlocks
    const rookieId = achievementMap.get('ROOKIE_PREDICTOR');
    const firstBloodId = achievementMap.get('FIRST_BLOOD');
    const hatTrickId = achievementMap.get('HAT_TRICK_HERO');
    if (rookieId) {
      await prisma.userAchievement.upsert({
        where: { userId_achievementId_seasonId: { userId: user.id, achievementId: rookieId, seasonId: season.id } },
        update: {},
        create: { userId: user.id, achievementId: rookieId, seasonId: season.id },
      });
    }
    if (firstBloodId) {
      await prisma.userAchievement.upsert({
        where: { userId_achievementId_seasonId: { userId: user.id, achievementId: firstBloodId, seasonId: season.id } },
        update: {},
        create: { userId: user.id, achievementId: firstBloodId, seasonId: season.id },
      });
    }
    if (hatTrickId && u.longest >= 3) {
      await prisma.userAchievement.upsert({
        where: { userId_achievementId_seasonId: { userId: user.id, achievementId: hatTrickId, seasonId: season.id } },
        update: {},
        create: { userId: user.id, achievementId: hatTrickId, seasonId: season.id },
      });
    }
  }

  // Follow links
  const pairs: Array<[string, string]> = [
    ['arjun_csk', 'priya_mi'],
    ['priya_mi', 'arjun_csk'],
    ['arjun_csk', 'kabir_rcb'],
    ['kabir_rcb', 'meera_kkr'],
    ['meera_kkr', 'priya_mi'],
  ];
  for (const [f, g] of pairs) {
    const followerId = userMap.get(f)!;
    const followingId = userMap.get(g)!;
    await prisma.userFollow.upsert({
      where: { followerId_followingId: { followerId, followingId } },
      update: {},
      create: { followerId, followingId },
    });
  }

  // 9. Rooms (2 Public, 2 Private)
  const rooms = [
    {
      slug: 'chai-and-cricket-club',
      inviteCode: 'CHAI2027',
      name: 'Chai & Cricket Club',
      description: 'Open IPL banter, toss debates, and bold match calls every evening at 7:30 PM IST.',
      visibility: RoomVisibility.PUBLIC,
      owner: 'arjun_csk',
      team: 'CSK',
      members: ['arjun_csk', 'priya_mi', 'kabir_rcb', 'meera_kkr', 'rohan_srh'],
    },
    {
      slug: 'last-over-thrillers',
      inviteCode: 'LASTOVER',
      name: 'Last Over Thrillers',
      description: 'For fans who live for yorkers, Super Overs, and impossible run chases.',
      visibility: RoomVisibility.PUBLIC,
      owner: 'priya_mi',
      team: 'MI',
      members: ['priya_mi', 'kabir_rcb', 'rohan_srh'],
    },
    {
      slug: 'hostel-block-b-xi',
      inviteCode: 'HOSTEL27',
      name: 'Hostel Block B XI',
      description: 'Invite-only corridor league. Loser buys cutting chai for the floor.',
      visibility: RoomVisibility.PRIVATE,
      owner: 'kabir_rcb',
      team: 'RCB',
      members: ['kabir_rcb', 'arjun_csk', 'rohan_srh'],
    },
    {
      slug: 'office-banter-league',
      inviteCode: 'OFFICE27',
      name: 'Office Banter League',
      description: 'Weekly Bragging Rights Cup — strict friendly trash talk only.',
      visibility: RoomVisibility.PRIVATE,
      owner: 'meera_kkr',
      team: 'KKR',
      members: ['meera_kkr', 'priya_mi', 'arjun_csk'],
    },
  ];

  for (const r of rooms) {
    const ownerId = userMap.get(r.owner)!;
    const room = await prisma.room.upsert({
      where: { slug: r.slug },
      update: {},
      create: {
        slug: r.slug,
        inviteCode: r.inviteCode,
        name: r.name,
        description: r.description,
        visibility: r.visibility,
        ownerId,
        favouriteTeamId: teamMap.get(r.team),
        settings: {
          create: {
            scoringRulesJson: DEFAULT_SCORING_RULES,
            allowPakkaChallenge: true,
          },
        },
      },
    });

    for (const username of r.members) {
      const uid = userMap.get(username)!;
      await prisma.roomMember.upsert({
        where: { roomId_userId: { roomId: room.id, userId: uid } },
        update: {},
        create: {
          roomId: room.id,
          userId: uid,
          role: username === r.owner ? RoomMemberRole.OWNER : RoomMemberRole.MEMBER,
        },
      });
    }

    const roomChannel = await prisma.chatChannel.findFirst({
      where: { type: ChatChannelType.ROOM, roomId: room.id },
    });
    if (!roomChannel) {
      const created = await prisma.chatChannel.create({
        data: {
          type: ChatChannelType.ROOM,
          roomId: room.id,
          name: `${r.name} Chat`,
        },
      });
      await prisma.chatMessage.create({
        data: {
          channelId: created.id,
          senderId: ownerId,
          body: `Welcome to ${r.name}! Drop your boldest call before toss locks.`,
          isPinned: true,
        },
      });
    }
  }

  await seedPhase2Data(prisma, season.id);
  await seedPhase3Data(prisma);
  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
