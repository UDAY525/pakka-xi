import { evaluatePrediction } from './strategies';

describe('Prediction evaluation strategies', () => {
  it('awards CORRECT for matching Match Winner including Super Over result', () => {
    const outcome = evaluatePrediction({
      categoryCode: 'MATCH_WINNER',
      selectedTeamId: 'team-csk',
      selectedPlayerId: null,
      status: 'LOCKED',
      tossWinnerTeamId: 'team-mi',
      matchStatus: 'COMPLETED',
      result: {
        winnerTeamId: 'team-csk',
        isNoResult: false,
        isAbandoned: false,
        playerOfMatchId: 'p1',
        topScorerIds: ['p1'],
        topWicketTakerIds: ['p2'],
      },
    });
    expect(outcome).toBe('CORRECT');
  });

  it('voids MATCH_WINNER and player picks on abandoned / no-result matches', () => {
    const base = {
      selectedTeamId: 'team-csk',
      selectedPlayerId: 'p1',
      status: 'LOCKED',
      tossWinnerTeamId: null,
      matchStatus: 'ABANDONED',
      result: {
        winnerTeamId: null,
        isNoResult: true,
        isAbandoned: true,
        playerOfMatchId: null,
        topScorerIds: [],
        topWicketTakerIds: [],
      },
    };
    expect(evaluatePrediction({ ...base, categoryCode: 'MATCH_WINNER' })).toBe('VOID');
    expect(evaluatePrediction({ ...base, categoryCode: 'PLAYER_OF_THE_MATCH' })).toBe('VOID');
    expect(evaluatePrediction({ ...base, categoryCode: 'HIGHEST_RUN_SCORER' })).toBe('VOID');
  });

  it('voids ineligible player predictions that were not replaced before lock', () => {
    const outcome = evaluatePrediction({
      categoryCode: 'PLAYER_OF_THE_MATCH',
      selectedTeamId: null,
      selectedPlayerId: 'benched-player',
      status: 'INELIGIBLE',
      tossWinnerTeamId: 'team-csk',
      matchStatus: 'COMPLETED',
      result: {
        winnerTeamId: 'team-csk',
        isNoResult: false,
        isAbandoned: false,
        playerOfMatchId: 'p1',
        topScorerIds: ['p1'],
        topWicketTakerIds: ['p2'],
      },
    });
    expect(outcome).toBe('VOID');
  });

  it('awards CORRECT to all players tied for highest run scorer and highest wicket-taker', () => {
    const tiedResult = {
      winnerTeamId: 'team-srh',
      isNoResult: false,
      isAbandoned: false,
      playerOfMatchId: 'p1',
      topScorerIds: ['p1', 'p2'],
      topWicketTakerIds: ['b1', 'b2'],
    };
    expect(
      evaluatePrediction({
        categoryCode: 'HIGHEST_RUN_SCORER',
        selectedTeamId: null,
        selectedPlayerId: 'p2',
        status: 'LOCKED',
        tossWinnerTeamId: 'team-srh',
        matchStatus: 'COMPLETED',
        result: tiedResult,
      }),
    ).toBe('CORRECT');
    expect(
      evaluatePrediction({
        categoryCode: 'HIGHEST_WICKET_TAKER',
        selectedTeamId: null,
        selectedPlayerId: 'b1',
        status: 'LOCKED',
        tossWinnerTeamId: 'team-srh',
        matchStatus: 'COMPLETED',
        result: tiedResult,
      }),
    ).toBe('CORRECT');
  });
});
