import { chooseFunSeasonTitle } from './season-summary.service';

describe('SeasonSummaryService fun title logic', () => {
  it('assigns fitting fun titles across user profiles', () => {
    expect(chooseFunSeasonTitle({ totalPredictions: 0, accuracyPct: 0, bestStreak: 0, pakkaWon: 0, favWinRate: 0, favPicks: 0 })).toBe('Fresh Crease Rookie');
    expect(chooseFunSeasonTitle({ totalPredictions: 10, accuracyPct: 60, bestStreak: 2, pakkaWon: 3, favWinRate: 50, favPicks: 2 })).toBe('Bold Pakka Challenger');
    expect(chooseFunSeasonTitle({ totalPredictions: 12, accuracyPct: 70, bestStreak: 6, pakkaWon: 0, favWinRate: 60, favPicks: 4 })).toBe('Unstoppable Streak Machine');
    expect(chooseFunSeasonTitle({ totalPredictions: 15, accuracyPct: 80, bestStreak: 3, pakkaWon: 0, favWinRate: 80, favPicks: 5 })).toBe('Pakka Cricket Prophet');
    expect(chooseFunSeasonTitle({ totalPredictions: 8, accuracyPct: 45, bestStreak: 1, pakkaWon: 0, favWinRate: 25, favPicks: 4 })).toBe('Heart-Over-Head Superfan');
  });
});
