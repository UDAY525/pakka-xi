'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Lock, Shield, Users } from 'lucide-react';
import { ChatPane } from '@/components/chat/chat-pane';
import { FeedSection } from '@/components/feed/feed-section';
import { useCurrentUser } from '@/components/providers';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

type RoomTab = 'CHAT' | 'LEADERBOARD' | 'FEED';

interface RoomDetail {
  room: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    visibility: 'PUBLIC' | 'PRIVATE';
    inviteCode?: string;
    memberCount: number;
    isMember: boolean;
    myRole: string | null;
    owner: { username: string; displayName: string };
    channels: Array<{ id: string; name: string; type: string }>;
    members: Array<{
      id: string;
      username: string;
      displayName: string;
      role: string;
      totalPoints: number;
      favouriteTeamCode: string | null;
    }>;
  };
}

export default function RoomDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [tab, setTab] = useState<RoomTab>('CHAT');
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery<RoomDetail>({
    queryKey: ['rooms', slug],
    queryFn: () => apiFetch(`/rooms/${slug}`),
    retry: false,
  });

  async function handleJoin() {
    if (!user) {
      router.push('/login');
      return;
    }
    setActionError(null);
    try {
      await apiFetch(`/rooms/${slug}/join`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Unable to join room');
    }
  }

  async function handleLeave() {
    setActionError(null);
    try {
      await apiFetch(`/rooms/${slug}/leave`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
      router.push('/rooms');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Unable to leave room');
    }
  }

  if (isLoading) {
    return <div className="h-48 rounded-2xl border border-border bg-surface animate-pulse" />;
  }

  if (error) {
    const isForbidden = error instanceof ApiError && error.status === 403;
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-muted">
          <Lock className="h-5 w-5" />
        </span>
        <h1 className="font-display text-xl font-bold">
          {isForbidden ? 'Private Room' : 'Room Unavailable'}
        </h1>
        <p className="text-sm text-muted">
          {isForbidden
            ? 'This room is invite-only. Use an invite code on the Rooms page to join.'
            : error.message}
        </p>
        <Link
          href="/rooms"
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg"
        >
          Back to Rooms
        </Link>
      </div>
    );
  }

  const room = data!.room;
  const mainChannel = room.channels?.[0];
  const canPin = room.myRole === 'OWNER' || room.myRole === 'ADMIN' || room.myRole === 'MODERATOR';

  return (
    <div className="space-y-6">
      <Link href="/rooms" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Rooms
      </Link>

      <div className="rounded-2xl border border-border bg-surface p-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold">{room.name}</h1>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
              {room.visibility === 'PRIVATE' ? <Lock className="h-3 w-3" /> : <Users className="h-3 w-3" />}
              {room.visibility}
            </span>
          </div>
          <p className="text-sm text-muted max-w-xl">{room.description || 'IPL prediction & banter room.'}</p>
          <p className="text-xs text-muted">
            {room.memberCount} members · Hosted by @{room.owner.username}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {room.inviteCode && (
            <button
              onClick={() => {
                navigator.clipboard?.writeText(room.inviteCode!);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs font-semibold hover:border-accent/50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Code: {room.inviteCode}</span>
            </button>
          )}
          {!room.isMember ? (
            <button
              onClick={handleJoin}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg"
            >
              Join Room
            </button>
          ) : (
            room.myRole !== 'OWNER' && (
              <button
                onClick={handleLeave}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-muted hover:text-red-400 hover:border-red-400/40"
              >
                Leave
              </button>
            )
          )}
        </div>
      </div>
      {actionError && <p className="text-xs text-red-400">{actionError}</p>}

      {/* Room Tabs */}
      <div className="flex items-center gap-1.5">
        {(
          [
            ['CHAT', 'Chat'],
            ['LEADERBOARD', 'Leaderboard'],
            ['FEED', 'Feed'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              'px-4 py-2 rounded-lg text-xs font-semibold transition-colors',
              tab === k
                ? 'bg-accent text-accent-fg'
                : 'border border-border bg-surface text-muted hover:text-fg',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'CHAT' && mainChannel && (
        <ChatPane channelId={mainChannel.id} canPin={canPin} title={`${room.name} Chat`} />
      )}

      {tab === 'FEED' && <FeedSection tab="room" roomId={room.id} />}

      {tab === 'LEADERBOARD' && <RoomLeaderboardCard roomId={room.id} members={room.members} />}
    </div>
  );
}

function RoomLeaderboardCard({
  roomId,
  members,
}: {
  roomId: string;
  members: Array<{
    id: string;
    username: string;
    displayName: string;
    role: string;
    totalPoints: number;
    favouriteTeamCode: string | null;
  }>;
}) {
  const { data: lbData } = useQuery<{
    items: Array<{
      rank: number;
      userId: string;
      username: string;
      displayName: string;
      totalPoints: number;
      accuracyPct: number;
    }>;
  }>({
    queryKey: ['leaderboards', 'ROOM', roomId],
    queryFn: () => apiFetch(`/leaderboards?scope=ROOM&scopeId=${roomId}`),
  });

  const roleMap = new Map(members.map((m) => [m.id, m.role]));
  const rows =
    lbData?.items && lbData.items.length > 0
      ? lbData.items
      : members.map((m, idx) => ({
          rank: idx + 1,
          userId: m.id,
          username: m.username,
          displayName: m.displayName,
          totalPoints: 0,
          accuracyPct: 0,
        }));

  return (
    <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold">Room Leaderboard</h2>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted">
          <Shield className="h-3 w-3 text-accent" /> Room-scoped points (isolated from Global)
        </span>
      </div>

      <div className="divide-y divide-border/70">
        {rows.map((m) => (
          <Link
            key={m.userId}
            href={`/profile/${m.username}`}
            className="flex items-center justify-between py-3 hover:opacity-85"
          >
            <div className="flex items-center gap-3">
              <span className="w-5 text-xs font-bold text-muted">#{m.rank}</span>
              <div>
                <p className="text-sm font-medium">
                  {m.displayName}{' '}
                  <span className="text-[11px] text-muted font-normal">@{m.username}</span>
                </p>
                <p className="text-[11px] text-muted">
                  {roleMap.get(m.userId) ?? 'MEMBER'} · {m.accuracyPct}% acc
                </p>
              </div>
            </div>
            <span className="text-sm font-semibold text-accent">{m.totalPoints} room pts</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
