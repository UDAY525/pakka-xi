'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Lock, Settings, Users } from 'lucide-react';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { getInitials } from '@/lib/utils';

interface ProfileResponse {
  user: {
    id: string;
    username: string;
    displayName: string;
    bio: string | null;
    isPrivate: boolean;
    favouriteTeam: { code: string; name: string; primaryColor: string } | null;
  };
  stats: {
    totalPredictions: number;
    correctPredictions: number;
    accuracyPct: number;
    totalPoints: number;
    currentStreak: number;
    longestStreak: number;
    globalRank: number;
    followersCount: number;
    followingCount: number;
  };
  achievements: Array<{ id: string; name: string; rarity: string; description: string; isShowcased?: boolean }>;
  showcasedCardIds?: string[];
  rooms: Array<{ id: string; slug: string; name: string; visibility: string; role: string }>;
  viewerContext: { isOwner: boolean; isFollowing: boolean; isPrivateRestricted: boolean };
}

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const viewer = authData?.user ?? null;

  const { data, isLoading, error } = useQuery<ProfileResponse>({
    queryKey: ['profile', username],
    queryFn: () => apiFetch(`/users/${username}`),
  });

  async function toggleFollow() {
    if (!data || !viewer) return;
    await apiFetch(`/users/${data.user.id}/follow`, {
      method: data.viewerContext.isFollowing ? 'DELETE' : 'POST',
    });
    await queryClient.invalidateQueries({ queryKey: ['profile', username] });
  }

  if (isLoading) {
    return <div className="h-60 rounded-2xl border border-border bg-surface animate-pulse" />;
  }
  if (error || !data) {
    return (
      <div className="py-16 text-center space-y-2">
        <h1 className="font-display text-xl font-bold">Profile not found</h1>
        <p className="text-sm text-muted">This user does not exist or is unavailable.</p>
      </div>
    );
  }

  const { user, stats, achievements, rooms, viewerContext } = data;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <span
            className="h-16 w-16 rounded-2xl flex items-center justify-center font-display text-xl font-bold text-white shrink-0"
            style={{ backgroundColor: user.favouriteTeam?.primaryColor || '#334155' }}
          >
            {getInitials(user.displayName)}
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold">{user.displayName}</h1>
              {user.favouriteTeam && (
                <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-semibold">
                  {user.favouriteTeam.code}
                </span>
              )}
              {user.isPrivate && <Lock className="h-3.5 w-3.5 text-muted" />}
            </div>
            <p className="text-xs text-muted">
              @{user.username} · {stats.followersCount} followers · {stats.followingCount} following
            </p>
            {user.bio && <p className="text-sm text-muted max-w-lg pt-1">{user.bio}</p>}
          </div>
        </div>

        <div className="shrink-0">
          {viewerContext.isOwner ? (
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted px-4 py-2 text-xs font-semibold hover:border-accent/50"
            >
              <Settings className="h-3.5 w-3.5" /> Edit Profile
            </Link>
          ) : viewer ? (
            <button
              onClick={toggleFollow}
              className={
                viewerContext.isFollowing
                  ? 'rounded-lg border border-border px-4 py-2 text-xs font-semibold hover:border-red-400/50'
                  : 'rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-fg'
              }
            >
              {viewerContext.isFollowing ? 'Following' : 'Follow'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Global Rank', value: `#${stats.globalRank}` },
          { label: 'Total Points', value: stats.totalPoints },
          { label: 'Accuracy', value: `${stats.accuracyPct}%` },
          { label: 'Correct', value: `${stats.correctPredictions}/${stats.totalPredictions}` },
          { label: 'Current Streak', value: `${stats.currentStreak}W` },
          { label: 'Best Streak', value: `${stats.longestStreak}W` },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-surface p-4 space-y-1">
            <p className="text-[11px] text-muted">{s.label}</p>
            <p className="font-display text-xl font-bold">{s.value}</p>
          </div>
        ))}
      </div>

      {viewerContext.isPrivateRestricted ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-2">
          <Lock className="h-5 w-5 text-muted mx-auto" />
          <p className="text-sm font-medium">This profile is private</p>
          <p className="text-xs text-muted">Follow @{user.username} to view cards and rooms.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-accent" />
                <h2 className="font-display text-base font-semibold">Earned Achievement Cards</h2>
              </div>
              {viewerContext.isOwner && (
                <Link href="/cards" className="text-[11px] font-medium text-accent hover:underline">
                  Manage showcase →
                </Link>
              )}
            </div>
            <div className="space-y-2">
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className={
                    a.isShowcased
                      ? 'rounded-lg border border-accent/40 bg-accent/5 px-3.5 py-2.5 flex items-center justify-between'
                      : 'rounded-lg border border-border/70 bg-surface-muted/40 px-3.5 py-2.5 flex items-center justify-between'
                  }
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{a.name}</p>
                      {a.isShowcased && (
                        <span className="rounded bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-accent">
                          Showcased
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">{a.description}</p>
                  </div>
                  <span className="text-[10px] font-bold text-accent shrink-0 ml-2">{a.rarity}</span>
                </div>
              ))}
              {achievements.length === 0 && (
                <p className="text-xs text-muted">No cards unlocked yet.</p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold">Visible Rooms</h2>
            </div>
            <div className="space-y-2">
              {rooms.map((r) => (
                <Link
                  key={r.id}
                  href={`/rooms/${r.slug}`}
                  className="rounded-lg border border-border/70 px-3.5 py-2.5 flex items-center justify-between hover:border-accent/40"
                >
                  <span className="text-sm font-medium">{r.name}</span>
                  <span className="text-[11px] text-muted">{r.role}</span>
                </Link>
              ))}
              {rooms.length === 0 && (
                <p className="text-xs text-muted">No visible rooms yet.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
