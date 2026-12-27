'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Share2, Swords } from 'lucide-react';
import type { RivalryComparisonDto, RoomSummaryDto } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

interface LeaderboardOption {
  userId: string;
  username: string;
  displayName: string;
}

export default function RivalriesPage() {
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [opponentId, setOpponentId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const { data: lbData } = useQuery<{ items: LeaderboardOption[] }>({
    queryKey: ['leaderboard-opponents'],
    queryFn: () => apiFetch('/leaderboards?scope=GLOBAL&limit=25'),
    enabled: Boolean(user),
  });

  const { data: myRoomsData } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'me'],
    queryFn: () => apiFetch('/rooms/me'),
    enabled: Boolean(user),
  });

  const opponents = (lbData?.items ?? []).filter((o) => o.userId !== user?.id);
  const myRooms = myRoomsData?.items ?? [];

  useEffect(() => {
    if (!opponentId && opponents.length > 0) {
      setOpponentId(opponents[0]!.username);
    }
  }, [opponentId, opponents]);

  const { data: rivalry, isLoading, error } = useQuery<RivalryComparisonDto>({
    queryKey: ['rivalry', opponentId, roomId],
    queryFn: () =>
      apiFetch(
        `/rivalries/compare?opponentId=${encodeURIComponent(opponentId)}${roomId ? `&roomId=${roomId}` : ''}`,
      ),
    enabled: Boolean(user && opponentId),
  });

  async function handleShare() {
    if (!rivalry) return;
    setShareMsg(null);
    try {
      await apiFetch(`/rivalries/${rivalry.opponent.id}/share`, {
        method: 'POST',
        body: JSON.stringify({ roomId: roomId || null }),
      });
      setShareMsg(roomId ? 'Shared rivalry card to room feed!' : 'Shared rivalry card to community feed!');
      setTimeout(() => setShareMsg(null), 2500);
    } catch (e) {
      setShareMsg(e instanceof Error ? e.message : 'Share failed');
    }
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <Swords className="h-8 w-8 text-muted mx-auto" />
        <h1 className="font-display text-2xl font-bold">Rivalries</h1>
        <p className="text-sm text-muted">Sign in to compare head-to-head prediction records with friends.</p>
        <Link href="/login" className="inline-block rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-fg">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Swords className="h-6 w-6 text-accent" />
            Rivalries
          </h1>
          <p className="text-sm text-muted">Head-to-head prediction battles, streaks, and rivalry titles.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={opponentId}
            onChange={(e) => setOpponentId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-xs"
          >
            {opponents.map((o) => (
              <option key={o.userId} value={o.username}>
                vs {o.displayName} (@{o.username})
              </option>
            ))}
          </select>
          <select
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-xs"
          >
            <option value="">Global Scope</option>
            {myRooms.map((r) => (
              <option key={r.id} value={r.id}>
                Room: {r.name}
              </option>
            ))}
          </select>
          <button
            onClick={handleShare}
            disabled={!rivalry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg disabled:opacity-40"
          >
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
        </div>
      </div>

      {shareMsg && <p className="text-xs text-accent">{shareMsg}</p>}

      {isLoading ? (
        <div className="h-56 rounded-2xl border border-border bg-surface animate-pulse" />
      ) : error ? (
        <div className="rounded-xl border border-border p-6 text-sm text-red-400">{error.message}</div>
      ) : rivalry ? (
        <>
          <section className="rounded-2xl border border-border bg-surface p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-accent/15 px-3 py-1 text-xs font-bold text-accent">
                {rivalry.title}
              </span>
              <span className="text-xs text-muted">
                {rivalry.matchesTogether} matches together · {rivalry.disagreements} disagreed
              </span>
            </div>

            <div className="grid grid-cols-3 items-center gap-4 text-center">
              <div className="space-y-1">
                <p className="font-display font-bold text-lg">{user.displayName}</p>
                <p className="font-display text-3xl font-bold text-accent">{rivalry.myWins}</p>
                <p className="text-xs text-muted">{rivalry.myPoints} pts · {rivalry.myAccuracyPct}%</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wider text-muted font-semibold">H2H</p>
                <p className="text-sm font-semibold">
                  {rivalry.pointsDiff >= 0 ? `+${rivalry.pointsDiff}` : rivalry.pointsDiff} pts
                </p>
                <p className="text-[11px] text-muted">{rivalry.ties} tie(s)</p>
              </div>
              <div className="space-y-1">
                <p className="font-display font-bold text-lg">{rivalry.opponent.displayName}</p>
                <p className="font-display text-3xl font-bold">{rivalry.opponentWins}</p>
                <p className="text-xs text-muted">{rivalry.opponentPoints} pts · {rivalry.opponentAccuracyPct}%</p>
              </div>
            </div>

            {rivalry.streakLeaderUsername && rivalry.currentStreak > 0 && (
              <p className="text-center text-xs text-muted border-t border-border/60 pt-3">
                Current rivalry streak: <strong className="text-accent">@{rivalry.streakLeaderUsername}</strong> ({rivalry.currentStreak} match{rivalry.currentStreak > 1 ? 'es' : ''})
              </p>
            )}
          </section>

          <section className="rounded-xl border border-border bg-surface overflow-x-auto">
            <div className="px-5 py-3 border-b border-border text-sm font-semibold font-display">
              Match-by-Match History
            </div>
            {rivalry.recentMatches.length === 0 ? (
              <p className="p-6 text-xs text-muted">No settled matches together in this scope yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted">
                    <th className="px-4 py-2.5">Match</th>
                    <th className="px-4 py-2.5">Your Pick</th>
                    <th className="px-4 py-2.5">Opponent</th>
                    <th className="px-4 py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {rivalry.recentMatches.map((rm) => (
                    <tr key={rm.matchId}>
                      <td className="px-4 py-2.5 font-medium">
                        <Link href={`/matches/${rm.matchId}`} className="hover:text-accent">
                          #{rm.matchNumber} {rm.title}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">{rm.myPick ?? '—'}</td>
                      <td className="px-4 py-2.5">{rm.opponentPick ?? '—'}</td>
                      <td className={cn('px-4 py-2.5 text-right font-semibold', rm.winner === 'ME' ? 'text-accent' : rm.winner === 'OPPONENT' ? 'text-red-400' : 'text-muted')}>
                        {rm.myPoints} vs {rm.opponentPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
