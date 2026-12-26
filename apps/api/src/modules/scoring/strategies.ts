export interface EvaluationContext {
  categoryCode: string;
  selectedTeamId: string | null;
  selectedPlayerId: string | null;
  status: string;
  tossWinnerTeamId: string | null;
  matchStatus: string;
  result: {
    winnerTeamId: string | null;
    isNoResult: boolean;
    isAbandoned: boolean;
    playerOfMatchId: string | null;
    topScorerIds: string[];
    topWicketTakerIds: string[];
  } | null;
}

export type EvalOutcome = 'CORRECT' | 'INCORRECT' | 'VOID';

export interface PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome;
}

const VOID_MATCH_STATUSES = new Set(['ABANDONED', 'CANCELLED', 'NO_RESULT']);

export class MatchWinnerStrategy implements PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome {
    if (VOID_MATCH_STATUSES.has(ctx.matchStatus) || ctx.result?.isAbandoned || ctx.result?.isNoResult) {
      return 'VOID';
    }
    if (!ctx.result?.winnerTeamId || !ctx.selectedTeamId) return 'VOID';
    return ctx.selectedTeamId === ctx.result.winnerTeamId ? 'CORRECT' : 'INCORRECT';
  }
}

export class TossWinnerStrategy implements PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome {
    if (VOID_MATCH_STATUSES.has(ctx.matchStatus) && !ctx.tossWinnerTeamId) return 'VOID';
    if (!ctx.tossWinnerTeamId || !ctx.selectedTeamId) return 'VOID';
    return ctx.selectedTeamId === ctx.tossWinnerTeamId ? 'CORRECT' : 'INCORRECT';
  }
}

export class PlayerOfMatchStrategy implements PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome {
    if (VOID_MATCH_STATUSES.has(ctx.matchStatus) || ctx.result?.isAbandoned || ctx.result?.isNoResult) {
      return 'VOID';
    }
    if (ctx.status === 'INELIGIBLE') return 'VOID';
    if (!ctx.result?.playerOfMatchId || !ctx.selectedPlayerId) return 'VOID';
    return ctx.selectedPlayerId === ctx.result.playerOfMatchId ? 'CORRECT' : 'INCORRECT';
  }
}

export class HighestRunScorerStrategy implements PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome {
    if (VOID_MATCH_STATUSES.has(ctx.matchStatus) || ctx.result?.isAbandoned || ctx.result?.isNoResult) {
      return 'VOID';
    }
    if (ctx.status === 'INELIGIBLE') return 'VOID';
    if (!ctx.result || ctx.result.topScorerIds.length === 0 || !ctx.selectedPlayerId) return 'VOID';
    // Tied highest run scorers all receive full points
    return ctx.result.topScorerIds.includes(ctx.selectedPlayerId) ? 'CORRECT' : 'INCORRECT';
  }
}

export class HighestWicketTakerStrategy implements PredictionEvaluationStrategy {
  evaluate(ctx: EvaluationContext): EvalOutcome {
    if (VOID_MATCH_STATUSES.has(ctx.matchStatus) || ctx.result?.isAbandoned || ctx.result?.isNoResult) {
      return 'VOID';
    }
    if (ctx.status === 'INELIGIBLE') return 'VOID';
    if (!ctx.result || ctx.result.topWicketTakerIds.length === 0 || !ctx.selectedPlayerId) return 'VOID';
    // Tied highest wicket takers all receive full points
    return ctx.result.topWicketTakerIds.includes(ctx.selectedPlayerId) ? 'CORRECT' : 'INCORRECT';
  }
}

const STRATEGIES: Record<string, PredictionEvaluationStrategy> = {
  MATCH_WINNER: new MatchWinnerStrategy(),
  TOSS_WINNER: new TossWinnerStrategy(),
  PLAYER_OF_THE_MATCH: new PlayerOfMatchStrategy(),
  HIGHEST_RUN_SCORER: new HighestRunScorerStrategy(),
  HIGHEST_WICKET_TAKER: new HighestWicketTakerStrategy(),
};

export function evaluatePrediction(ctx: EvaluationContext): EvalOutcome {
  const strategy = STRATEGIES[ctx.categoryCode];
  if (!strategy) return 'VOID';
  return strategy.evaluate(ctx);
}
