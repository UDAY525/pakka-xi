import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  LedgerEntryType,
  PakkaStatus,
  PredictionScope,
  PredictionStatus,
  SettlementOutcome,
} from '@pakkaxi/database';
import { DEFAULT_SCORING_RULES, getIsoWeekKey } from '@pakkaxi/shared';
import { PrismaService } from '../../common/prisma.module';
import { evaluatePrediction } from './strategies';

export interface SettlementReport {
  matchId: string;
  revision: number;
  evaluatedCount: number;
  correctCount: number;
  incorrectCount: number;
  voidCount: number;
  newLedgerEntries: number;
  reversalEntries: number;
  bonusesAwarded: number;
  affectedUsers: number;
}

@Injectable()
export class ScoringService {
  private readonly logger = new Logger(ScoringService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Transactional, idempotent, reversible match settlement engine.
   * - Never awards duplicate points (enforced via PointsLedger.idempotencyKey unique index).
   * - If resultRevision increases (official correction), issues exact REVERSAL entries for prior revision first.
   * - STRICTLY isolates GLOBAL (roomId: null) vs ROOM scores: room picks never inflate UserProfile global totals.
   */
  async settleMatch(matchId: string): Promise<SettlementReport> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { result: true },
    });
    if (!match) throw new NotFoundException('Match not found');

    const isVoidMatch = ['ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(match.status);
    if (!match.result && !isVoidMatch) {
      throw new NotFoundException('Official match result is not available yet');
    }

    const revision = Math.max(match.result?.revision ?? match.resultRevision ?? 1, 1);

    const report = await this.prisma.$transaction(async (tx) => {
      const predictions = await tx.prediction.findMany({
        where: { matchId, deletedAt: null },
        include: {
          category: true,
          settlements: { orderBy: { revision: 'desc' } },
        },
      });

      let evaluatedCount = 0;
      let correctCount = 0;
      let incorrectCount = 0;
      let voidCount = 0;
      let newLedgerEntries = 0;
      let reversalEntries = 0;
      let bonusesAwarded = 0;
      const affectedUserIds = new Set<string>();

      // Track Winner & MVP correctness per (userId, scope, roomId) for Combo Bonus
      const comboBuckets = new Map<
        string,
        { userId: string; scope: PredictionScope; roomId: string | null; winnerOk: boolean; mvpOk: boolean; winnerPredId?: string }
      >();

      for (const pred of predictions) {
        // Idempotency guard: skip if this exact prediction was already settled for this revision
        const alreadySettledThisRev = pred.settlements.some((s) => s.revision === revision);
        if (alreadySettledThisRev) {
          continue;
        }

        // Reversible correction: reverse any previous net ledger entries for this prediction
        const priorRevEntries = await tx.pointsLedger.findMany({
          where: {
            matchId,
            userId: pred.userId,
            roomId: pred.roomId,
            idempotencyKey: { startsWith: `${pred.id}:rev` },
            entryType: { in: [LedgerEntryType.AWARD, LedgerEntryType.BONUS, LedgerEntryType.PAKKA_PENALTY] },
          },
        });
        for (const entry of priorRevEntries) {
          const revKey = `${entry.idempotencyKey}:REVERSAL_FOR_REV${revision}`;
          const existsRev = await tx.pointsLedger.findUnique({ where: { idempotencyKey: revKey } });
          if (!existsRev && entry.deltaPoints !== 0) {
            await tx.pointsLedger.create({
              data: {
                userId: pred.userId,
                roomId: pred.roomId,
                matchId,
                settlementId: entry.settlementId,
                idempotencyKey: revKey,
                entryType: LedgerEntryType.REVERSAL,
                deltaPoints: -entry.deltaPoints,
                note: `Result correction reversal before revision ${revision}`,
              },
            });
            reversalEntries++;
          }
        }

        const evalOutcome = evaluatePrediction({
          categoryCode: pred.category.code,
          selectedTeamId: pred.selectedTeamId,
          selectedPlayerId: pred.selectedPlayerId,
          status: pred.status,
          tossWinnerTeamId: match.tossWinnerTeamId,
          matchStatus: match.status,
          result: match.result
            ? {
                winnerTeamId: match.result.winnerTeamId,
                isNoResult: match.result.isNoResult,
                isAbandoned: match.result.isAbandoned,
                playerOfMatchId: match.result.playerOfMatchId,
                topScorerIds: match.result.topScorerIds,
                topWicketTakerIds: match.result.topWicketTakerIds,
              }
            : null,
        });

        const basePoints = pred.category.defaultPoints;
        const multiplier = pred.isPakkaChallenge && pred.category.code === 'MATCH_WINNER' ? 2 : 1;
        let awardedPoints = 0;
        let entryType: LedgerEntryType = LedgerEntryType.AWARD;

        if (evalOutcome === 'CORRECT') {
          awardedPoints = basePoints * multiplier;
          correctCount++;
        } else if (evalOutcome === 'INCORRECT') {
          if (pred.isPakkaChallenge && pred.category.code === 'MATCH_WINNER') {
            awardedPoints = -basePoints;
            entryType = LedgerEntryType.PAKKA_PENALTY;
          }
          incorrectCount++;
        } else {
          awardedPoints = 0;
          voidCount++;
        }

        const settlement = await tx.predictionSettlement.create({
          data: {
            predictionId: pred.id,
            revision,
            outcome: evalOutcome as SettlementOutcome,
            basePoints,
            multiplier,
            awardedPoints,
          },
        });

        await tx.prediction.update({
          where: { id: pred.id },
          data: {
            status: evalOutcome === 'VOID' ? PredictionStatus.VOID : PredictionStatus.SETTLED,
            lockedAt: pred.lockedAt ?? match.lockAtUtc,
          },
        });

        // Resolve attached Pakka Challenge atomically (refunds allowance on VOID/abandoned/cancelled)
        if (pred.isPakkaChallenge) {
          const pakkaStatus =
            evalOutcome === 'CORRECT'
              ? PakkaStatus.WON
              : evalOutcome === 'INCORRECT'
                ? PakkaStatus.LOST
                : PakkaStatus.REFUNDED;
          await tx.pakkaChallenge.updateMany({
            where: { predictionId: pred.id },
            data: { status: pakkaStatus, resolvedAt: new Date() },
          });
        }

        if (awardedPoints !== 0) {
          const idempotencyKey = `${pred.id}:rev${revision}:${entryType}`;
          await tx.pointsLedger.create({
            data: {
              userId: pred.userId,
              roomId: pred.roomId,
              matchId,
              settlementId: settlement.id,
              idempotencyKey,
              entryType,
              deltaPoints: awardedPoints,
              note: `Match #${match.matchNumber} ${pred.category.code} (${evalOutcome}) rev${revision}`,
            },
          });
          newLedgerEntries++;
        }

        // Track Winner + MVP combo bonus bucket
        if (pred.category.code === 'MATCH_WINNER' || pred.category.code === 'PLAYER_OF_THE_MATCH') {
          const bucketKey = `${pred.userId}:${pred.scope}:${pred.roomId ?? 'global'}`;
          const bucket = comboBuckets.get(bucketKey) ?? {
            userId: pred.userId,
            scope: pred.scope,
            roomId: pred.roomId,
            winnerOk: false,
            mvpOk: false,
          };
          if (pred.category.code === 'MATCH_WINNER' && evalOutcome === 'CORRECT') {
            bucket.winnerOk = true;
            bucket.winnerPredId = pred.id;
          }
          if (pred.category.code === 'PLAYER_OF_THE_MATCH' && evalOutcome === 'CORRECT') {
            bucket.mvpOk = true;
          }
          comboBuckets.set(bucketKey, bucket);
        }

        evaluatedCount++;
        affectedUserIds.add(pred.userId);
      }

      // Award Winner + MVP Combo Bonus (+5 pts) idempotently
      for (const bucket of comboBuckets.values()) {
        if (bucket.winnerOk && bucket.mvpOk && bucket.winnerPredId) {
          const bonusKey = `${bucket.winnerPredId}:rev${revision}:BONUS`;
          const existsBonus = await tx.pointsLedger.findUnique({ where: { idempotencyKey: bonusKey } });
          if (!existsBonus) {
            await tx.pointsLedger.create({
              data: {
                userId: bucket.userId,
                roomId: bucket.roomId,
                matchId,
                idempotencyKey: bonusKey,
                entryType: LedgerEntryType.BONUS,
                deltaPoints: DEFAULT_SCORING_RULES.WINNER_AND_MVP_BONUS,
                note: `Match #${match.matchNumber} Winner + MVP Combo Bonus rev${revision}`,
              },
            });
            bonusesAwarded++;
            newLedgerEntries++;
          }
        }
      }

      // Recompute GLOBAL UserProfile stats ONLY from GLOBAL scope & roomId=null ledger
      for (const userId of affectedUserIds) {
        const globalLedger = await tx.pointsLedger.aggregate({
          where: { userId, roomId: null },
          _sum: { deltaPoints: true },
        });
        const settledGlobal = await tx.prediction.findMany({
          where: { userId, scope: PredictionScope.GLOBAL, status: PredictionStatus.SETTLED, deletedAt: null },
          include: {
            category: true,
            settlements: { orderBy: { revision: 'desc' }, take: 1 },
          },
          orderBy: { submittedAt: 'asc' },
        });

        const totalPredictions = settledGlobal.length;
        const correctPicks = settledGlobal.filter((p) => p.settlements[0]?.outcome === SettlementOutcome.CORRECT).length;

        // Calculate winning streak from chronological MATCH_WINNER picks
        let currentStreak = 0;
        let longestStreak = 0;
        for (const p of settledGlobal.filter((x) => x.category.code === 'MATCH_WINNER')) {
          if (p.settlements[0]?.outcome === SettlementOutcome.CORRECT) {
            currentStreak++;
            if (currentStreak > longestStreak) longestStreak = currentStreak;
          } else {
            currentStreak = 0;
          }
        }

        await tx.userProfile.updateMany({
          where: { userId },
          data: {
            totalPoints: globalLedger._sum.deltaPoints ?? 0,
            totalPredictions,
            correctPicks,
            currentStreak,
            longestStreak,
          },
        });
      }

      return {
        matchId,
        revision,
        evaluatedCount,
        correctCount,
        incorrectCount,
        voidCount,
        newLedgerEntries,
        reversalEntries,
        bonusesAwarded,
        affectedUsers: affectedUserIds.size,
      };
    });

    if (report.evaluatedCount > 0) {
      await this.refreshGlobalSnapshot();
      this.events.emit('PredictionSettled', report);
      this.events.emit('PointsAwarded', { matchId, revision, newLedgerEntries: report.newLedgerEntries });
      this.events.emit('LeaderboardUpdated', { scope: 'GLOBAL', scopeId: 'global' });
      this.logger.log(`Settled match ${matchId} rev${revision}: ${report.evaluatedCount} preds, ${report.newLedgerEntries} ledger entries, ${report.reversalEntries} reversals`);
    }

    return report;
  }

  private async refreshGlobalSnapshot() {
    const weekKey = getIsoWeekKey(new Date());
    const profiles = await this.prisma.userProfile.findMany({
      include: { user: { select: { id: true, deletedAt: true } } },
      where: { user: { deletedAt: null } },
      orderBy: [{ totalPoints: 'desc' }, { correctPicks: 'desc' }],
    });

    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i]!;
      const existing = await this.prisma.leaderboardSnapshot.findUnique({
        where: {
          scope_scopeId_periodType_periodKey_userId: {
            scope: 'GLOBAL',
            scopeId: 'global',
            periodType: 'WEEKLY',
            periodKey: weekKey,
            userId: p.userId,
          },
        },
      });
      const acc = p.totalPredictions > 0 ? Math.round((p.correctPicks / p.totalPredictions) * 1000) / 10 : 0;
      await this.prisma.leaderboardSnapshot.upsert({
        where: {
          scope_scopeId_periodType_periodKey_userId: {
            scope: 'GLOBAL',
            scopeId: 'global',
            periodType: 'WEEKLY',
            periodKey: weekKey,
            userId: p.userId,
          },
        },
        update: {
          previousRank: existing && existing.rank !== i + 1 ? existing.rank : (existing?.previousRank ?? null),
          rank: i + 1,
          totalPoints: p.totalPoints,
          accuracyPct: acc,
          correctPredictions: p.correctPicks,
          totalPredictions: p.totalPredictions,
          winningStreak: p.currentStreak,
          computedAt: new Date(),
        },
        create: {
          scope: 'GLOBAL',
          scopeId: 'global',
          periodType: 'WEEKLY',
          periodKey: weekKey,
          userId: p.userId,
          rank: i + 1,
          previousRank: null,
          totalPoints: p.totalPoints,
          accuracyPct: acc,
          correctPredictions: p.correctPicks,
          totalPredictions: p.totalPredictions,
          winningStreak: p.currentStreak,
        },
      });
    }
  }
}
