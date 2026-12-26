'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Lock, Radio, Trophy, Users } from 'lucide-react';
import { formatISTDateOnly, formatISTTimeOnly, type MatchSummaryDto, type RoomSummaryDto } from '@pakkaxi/shared';
import { FeaturedMatchParallax } from '@/components/home/featured-match-parallax';
import { apiFetch } from '@/lib/api';

interface LeaderboardRow {
  rank: number;
  username: string;
  displayName: string;
  totalPoints: number;
  accuracyPct: number;
  winningStreak: number;
  favouriteTeam: { code: string; primaryColor: string } | null;
}

export default function HomePage() {
  const { data: matchesData, isLoading: loadingMatches } = useQuery<{
    season: { name: string; dataSource: string } | null;
    items: MatchSummaryDto[];
  }>({
    queryKey: ['matches'],
    queryFn: () => apiFetch('/cricket/matches'),
  });

  const { data: roomsData } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'public'],
    queryFn: () => apiFetch('/rooms'),
  });

  const { data: boardData } = useQuery<{ items: LeaderboardRow[] }>({
    queryKey: ['leaderboard-preview'],
    queryFn: () => apiFetch('/cricket/leaderboard-preview'),
  });

  const matches = matchesData?.items ?? [];
  const featured =
    matches.find((m) => m.status === 'LIVE') ??
    matches.find((m) => m.status === 'SCHEDULED') ??
    matches[0] ??
    null;

  const upcomingAndLive = matches.filter((m) => m.status === 'LIVE' || m.status === 'SCHEDULED').slice(0, 4);
  const rooms = (roomsData?.items ?? []).slice(0, 4);
  const topUsers = (boardData?.items ?? []).slice(0, 5);

  return (
    <div className="space-y-8">
      {/* The SINGLE parallax section on the homepage */}
      <FeaturedMatchParallax
        match={featured}
        isSimulated={matchesData?.season?.dataSource === 'MOCK'}
      />

      {/* Upcoming & Live Matches (Super clean flat cards) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Match Slate</h2>
            <p className="text-xs text-muted">All kickoff times shown in IST</p>
          </div>
          <Link href="/matches" className="text-xs font-medium text-accent inline-flex items-center gap-1 hover:underline">
            View all <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loadingMatches ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl border border-border bg-surface animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {upcomingAndLive.map((m) => (
              <Link
                key={m.id}
                href={`/matches/${m.id}`}
                className="rounded-xl border border-border bg-surface p-4 hover:border-accent/40 transition-colors space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">Match {m.matchNumber} · {m.venue.city}</span>
                  {m.status === 'LIVE' ? (
                    <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                      <Radio className="h-3 w-3 animate-pulse" /> LIVE
                    </span>
                  ) : (
                    <span className="text-muted">{formatISTDateOnly(m.startTimeUtc)} · {formatISTTimeOnly(m.startTimeUtc)}</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: m.homeTeam.primaryColor }}
                    />
                    <span className="font-display font-semibold text-base">{m.homeTeam.shortName}</span>
                    {m.homeScoreText && <span className="text-xs text-muted">{m.homeScoreText}</span>}
                  </div>
                  <span className="text-[11px] font-medium text-muted">vs</span>
                  <div className="flex items-center gap-2.5">
                    {m.awayScoreText && <span className="text-xs text-muted">{m.awayScoreText}</span>}
                    <span className="font-display font-semibold text-base">{m.awayTeam.shortName}</span>
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: m.awayTeam.primaryColor }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted border-t border-border/60 pt-2">
                  <span>{m.playingXiConfirmed ? 'Playing XI confirmed' : 'Playing XI pending'}</span>
                  <span className="text-accent font-medium">
                    {m.status === 'LIVE' ? 'View reveals →' : 'Make prediction →'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Clean Grid: Active Rooms & Leaderboard Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold">Community Rooms</h2>
            </div>
            <Link href="/rooms" className="text-xs font-medium text-accent hover:underline">
              Explore
            </Link>
          </div>

          <div className="divide-y divide-border/70">
            {rooms.map((room) => (
              <Link
                key={room.id}
                href={`/rooms/${room.slug}`}
                className="flex items-center justify-between py-3 hover:opacity-85 transition-opacity"
              >
                <div className="min-w-0 pr-3">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium truncate">{room.name}</p>
                    {room.visibility === 'PRIVATE' && <Lock className="h-3 w-3 text-muted shrink-0" />}
                  </div>
                  <p className="text-xs text-muted truncate">{room.description || 'IPL prediction group'}</p>
                </div>
                <span className="text-xs text-muted shrink-0">{room.memberCount} members</span>
              </Link>
            ))}
            {rooms.length === 0 && (
              <p className="py-4 text-sm text-muted">No public rooms yet. Create the first one!</p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold">Top Predictors</h2>
            </div>
            <Link href="/leaderboards" className="text-xs font-medium text-accent hover:underline">
              Full board
            </Link>
          </div>

          <div className="divide-y divide-border/70">
            {topUsers.map((row) => (
              <Link
                key={row.username}
                href={`/profile/${row.username}`}
                className="flex items-center justify-between py-3 hover:opacity-85 transition-opacity"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 text-xs font-bold text-muted">#{row.rank}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{row.displayName}</p>
                    <p className="text-xs text-muted">
                      @{row.username} · {row.accuracyPct}% acc
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-accent">{row.totalPoints} pts</p>
                  <p className="text-[11px] text-muted">{row.winningStreak}W streak</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
