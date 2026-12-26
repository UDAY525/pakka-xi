'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Calendar, MapPin, Radio } from 'lucide-react';
import { formatISTDateOnly, formatISTTimeOnly, type MatchSummaryDto } from '@pakkaxi/shared';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

type Tab = 'ALL' | 'LIVE' | 'SCHEDULED' | 'COMPLETED' | 'STANDINGS';

interface StandingRow {
  team: { id: string; code: string; name: string; primaryColor: string };
  played: number;
  won: number;
  lost: number;
  noResult: number;
  points: number;
}

export default function MatchesPage() {
  const [tab, setTab] = useState<Tab>('ALL');

  const { data: matchesData, isLoading } = useQuery<{
    season: { name: string; dataSource: string } | null;
    items: MatchSummaryDto[];
  }>({
    queryKey: ['matches'],
    queryFn: () => apiFetch('/cricket/matches'),
  });

  const { data: standingsData } = useQuery<{ season: string | null; items: StandingRow[] }>({
    queryKey: ['standings'],
    queryFn: () => apiFetch('/cricket/standings'),
    enabled: tab === 'STANDINGS',
  });

  const matches = matchesData?.items ?? [];
  const filtered =
    tab === 'ALL' ? matches : matches.filter((m) => m.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Match Centre</h1>
          <p className="text-sm text-muted">
            {matchesData?.season?.name ?? 'Season schedule'} · Open any match to predict, check Playing XI, and view reveals
          </p>
        </div>
        {matchesData?.season?.dataSource === 'MOCK' && (
          <span className="self-start rounded-full border border-border bg-surface-muted px-3 py-1 text-xs text-muted">
            Provider: Mock Data (Simulated)
          </span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['ALL', 'LIVE', 'SCHEDULED', 'COMPLETED', 'STANDINGS'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors',
              tab === t
                ? 'bg-accent text-accent-fg'
                : 'border border-border bg-surface text-muted hover:text-fg',
            )}
          >
            {t === 'SCHEDULED' ? 'Upcoming' : t === 'ALL' ? 'All Matches' : t.charAt(0) + t.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {tab === 'STANDINGS' ? (
        <div className="rounded-xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Team</th>
                <th className="px-4 py-3 text-right">P</th>
                <th className="px-4 py-3 text-right">W</th>
                <th className="px-4 py-3 text-right">L</th>
                <th className="px-4 py-3 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {(standingsData?.items ?? []).map((row, idx) => (
                <tr key={row.team.id}>
                  <td className="px-4 py-3 text-xs text-muted">{idx + 1}</td>
                  <td className="px-4 py-3 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: row.team.primaryColor }}
                      />
                      <span>{row.team.name}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">{row.played}</td>
                  <td className="px-4 py-3 text-right">{row.won}</td>
                  <td className="px-4 py-3 text-right">{row.lost}</td>
                  <td className="px-4 py-3 text-right font-semibold text-accent">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-border bg-surface animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <Link
              key={m.id}
              href={`/matches/${m.id}`}
              className="block rounded-xl border border-border bg-surface p-5 space-y-3 hover:border-accent/40 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-muted">
                  Match #{m.matchNumber} · {m.playingXiConfirmed ? 'Playing XI Confirmed' : 'Playing XI Pending'}
                </span>
                {m.status === 'LIVE' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 text-red-400 font-semibold">
                    <Radio className="h-3 w-3 animate-pulse" /> LIVE
                  </span>
                ) : (
                  <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-muted font-medium">
                    {m.status}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: m.homeTeam.primaryColor }} />
                    <span className="font-display font-semibold">{m.homeTeam.name}</span>
                  </div>
                  {m.homeScoreText && <span className="text-sm font-semibold">{m.homeScoreText}</span>}
                </div>
                <div className="flex items-center justify-between sm:justify-end sm:gap-3">
                  {m.awayScoreText && <span className="text-sm font-semibold">{m.awayScoreText}</span>}
                  <div className="flex items-center gap-2">
                    <span className="font-display font-semibold">{m.awayTeam.name}</span>
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: m.awayTeam.primaryColor }} />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted border-t border-border/60 pt-3">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> {m.venue.name}, {m.venue.city}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  {m.resultSummary ?? `${formatISTDateOnly(m.startTimeUtc)} · ${formatISTTimeOnly(m.startTimeUtc)}`}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  {m.status === 'SCHEDULED' || m.status === 'TOSS_COMPLETED' || m.status === 'PLAYING_XI_ANNOUNCED'
                    ? 'Predict now'
                    : 'View reveals & scorecard'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
              No matches in this filter yet.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
