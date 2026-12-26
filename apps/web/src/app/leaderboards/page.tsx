'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Flame, Minus, Trophy } from 'lucide-react';
import {
  IPL_TEAMS,
  type LeaderboardEntryDto,
  type LeaderboardPeriodType,
  type LeaderboardScopeType,
  type RoomSummaryDto,
} from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function LeaderboardsPage() {
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [scope, setScope] = useState<LeaderboardScopeType>('GLOBAL');
  const [period, setPeriod] = useState<LeaderboardPeriodType>('ALL_TIME');
  const [roomId, setRoomId] = useState('');
  const [teamCode, setTeamCode] = useState('CSK');

  const { data: myRoomsData } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'me'],
    queryFn: () => apiFetch('/rooms/me'),
    enabled: Boolean(user),
  });
  const myRooms = myRoomsData?.items ?? [];

  const scopeId =
    scope === 'ROOM'
      ? roomId || myRooms[0]?.id || ''
      : scope === 'TEAM_FAN'
        ? teamCode
        : '';

  const canFetch = scope !== 'ROOM' || Boolean(scopeId);

  const { data, isLoading, error } = useQuery<{ items: LeaderboardEntryDto[] }>({
    queryKey: ['leaderboards', scope, scopeId, period],
    queryFn: () =>
      apiFetch(
        `/leaderboards?scope=${scope}&period=${period}${scopeId ? `&scopeId=${encodeURIComponent(scopeId)}` : ''}`,
      ),
    enabled: canFetch,
  });

  const rows = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Trophy className="h-6 w-6 text-accent" />
          Leaderboards
        </h1>
        <p className="text-sm text-muted">
          Deterministic tie-breakers: Points → Accuracy → Correct Picks → MVP Picks → Earliest Lock.
        </p>
      </div>

      {/* Scope & Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['GLOBAL', 'Global'],
              ['ROOM', 'Room'],
              ['FRIENDS', 'Friends'],
              ['TEAM_FAN', 'Fan Board'],
            ] as const
          ).map(([s, label]) => (
            <button
              key={s}
              onClick={() => setScope(s)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                scope === s
                  ? 'bg-accent text-accent-fg'
                  : 'border border-border bg-surface text-muted hover:text-fg',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {scope === 'ROOM' && myRooms.length > 0 && (
            <select
              value={scopeId}
              onChange={(e) => setRoomId(e.target.value)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
            >
              {myRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {scope === 'TEAM_FAN' && (
            <select
              value={teamCode}
              onChange={(e) => setTeamCode(e.target.value)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
            >
              {IPL_TEAMS.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.shortName} Fans
                </option>
              ))}
            </select>
          )}
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as LeaderboardPeriodType)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
          >
            <option value="ALL_TIME">All Time</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
            <option value="SEASON">Season</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface overflow-x-auto">
        {scope === 'ROOM' && !user ? (
          <div className="p-8 text-center text-sm text-muted">Sign in to view your room leaderboards.</div>
        ) : scope === 'FRIENDS' && !user ? (
          <div className="p-8 text-center text-sm text-muted">Sign in to compare against friends you follow.</div>
        ) : isLoading ? (
          <div className="p-8 text-sm text-muted">Loading leaderboard...</div>
        ) : error ? (
          <div className="p-8 text-sm text-red-400">{error.message}</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">No settled picks in this leaderboard view yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 text-right">Points</th>
                <th className="px-4 py-3 text-right">Accuracy</th>
                <th className="px-4 py-3 text-right">Record</th>
                <th className="px-4 py-3 text-right">MVP</th>
                <th className="px-4 py-3 text-right">Streak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((r) => (
                <tr key={r.userId} className="hover:bg-surface-muted/40 transition-colors">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-muted w-6">#{r.rank}</span>
                      {r.rankDelta !== null && r.rankDelta > 0 ? (
                        <span className="inline-flex items-center text-[10px] font-semibold text-accent">
                          <ArrowUp className="h-3 w-3" /> {r.rankDelta}
                        </span>
                      ) : r.rankDelta !== null && r.rankDelta < 0 ? (
                        <span className="inline-flex items-center text-[10px] font-semibold text-red-400">
                          <ArrowDown className="h-3 w-3" /> {Math.abs(r.rankDelta)}
                        </span>
                      ) : (
                        <Minus className="h-3 w-3 text-muted/60" />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <Link href={`/profile/${r.username}`} className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: r.favouriteTeam?.primaryColor || '#475569' }}
                      />
                      <div>
                        <p className="font-medium leading-tight flex items-center gap-2">
                          <span>{r.displayName}</span>
                          {r.topBadge && (
                            <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                              {r.topBadge.name}
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted">
                          @{r.username} {r.favouriteTeam ? `· ${r.favouriteTeam.code}` : ''}
                        </p>
                      </div>
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-accent">{r.totalPoints}</td>
                  <td className="px-4 py-3.5 text-right">{r.accuracyPct}%</td>
                  <td className="px-4 py-3.5 text-right text-muted">
                    {r.correctPredictions}/{r.totalPredictions}
                  </td>
                  <td className="px-4 py-3.5 text-right text-muted">{r.correctMvpCount}</td>
                  <td className="px-4 py-3.5 text-right">
                    <span className="inline-flex items-center gap-1 text-xs font-medium">
                      <Flame className="h-3.5 w-3.5 text-amber-400" /> {r.winningStreak}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
