'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Flame, Trophy } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface LeaderboardRow {
  rank: number;
  username: string;
  displayName: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracyPct: number;
  winningStreak: number;
  favouriteTeam: { code: string; primaryColor: string } | null;
}

export default function LeaderboardsPage() {
  const { data, isLoading } = useQuery<{ items: LeaderboardRow[] }>({
    queryKey: ['leaderboard-preview'],
    queryFn: () => apiFetch('/cricket/leaderboard-preview'),
  });

  const rows = data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Trophy className="h-6 w-6 text-accent" />
          Global Leaderboard
        </h1>
        <p className="text-sm text-muted">
          Deterministic tie-breakers: Points → Accuracy → Correct Picks → MVP Picks → Earliest Lock.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-surface overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-sm text-muted">Loading leaderboard...</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3 text-right">Points</th>
                <th className="px-4 py-3 text-right">Accuracy</th>
                <th className="px-4 py-3 text-right">Record</th>
                <th className="px-4 py-3 text-right">Streak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((r) => (
                <tr key={r.username} className="hover:bg-surface-muted/40 transition-colors">
                  <td className="px-4 py-3.5 font-display font-bold text-muted">#{r.rank}</td>
                  <td className="px-4 py-3.5">
                    <Link href={`/profile/${r.username}`} className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: r.favouriteTeam?.primaryColor || '#475569' }}
                      />
                      <div>
                        <p className="font-medium leading-tight">{r.displayName}</p>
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
