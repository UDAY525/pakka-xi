'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Lock, Plus, Users } from 'lucide-react';
import type { RoomSummaryDto } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';

export default function RoomsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [inviteCode, setInviteCode] = useState('');
  const [joinMsg, setJoinMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const { data: publicRooms } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'public'],
    queryFn: () => apiFetch('/rooms'),
  });

  const { data: myRooms } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'me'],
    queryFn: () => apiFetch('/rooms/me'),
    enabled: Boolean(user),
  });

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    setJoinMsg(null);
    if (!user) {
      router.push('/login');
      return;
    }
    try {
      const res = await apiFetch<{ slug: string; name: string }>(`/rooms/join/${encodeURIComponent(inviteCode.trim())}`, {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
      router.push(`/rooms/${res.slug}`);
    } catch (err) {
      setJoinMsg(err instanceof Error ? err.message : 'Invalid invite code');
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    if (!user) {
      router.push('/login');
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch<RoomSummaryDto>('/rooms', {
        method: 'POST',
        body: JSON.stringify({ name, description, visibility }),
      });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
      setShowCreate(false);
      setName('');
      setDescription('');
      router.push(`/rooms/${res.slug}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create room');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Rooms & Communities</h1>
          <p className="text-sm text-muted">Join public cricket clubs or create an invite-only squad room.</p>
        </div>
        <button
          onClick={() => (user ? setShowCreate((v) => !v) : router.push('/login'))}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Create Room</span>
        </button>
      </div>

      {/* Create Room Drawer/Card */}
      {showCreate && (
        <form onSubmit={handleCreateRoom} className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <h2 className="font-display text-base font-semibold">New Room</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted">Room Name</label>
              <input
                required
                minLength={3}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Hostel Block C Legends"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted">Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
              >
                <option value="PUBLIC">Public (discoverable)</option>
                <option value="PRIVATE">Private (invite code only)</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="House rules, banter tone, or rivalry stakes..."
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
            />
          </div>
          {createError && <p className="text-xs text-red-400">{createError}</p>}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:text-fg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Join by Code */}
      <form onSubmit={handleJoinByCode} className="rounded-xl border border-border bg-surface p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 text-sm text-muted shrink-0">
          <KeyRound className="h-4 w-4 text-accent" />
          <span>Have an invite code?</span>
        </div>
        <input
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
          placeholder="Try HOSTEL27 or OFFICE27"
          className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm uppercase tracking-wider focus:outline-none focus:border-accent"
        />
        <button
          type="submit"
          className="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm font-semibold hover:border-accent/50"
        >
          Join Room
        </button>
      </form>
      {joinMsg && <p className="text-xs text-red-400 -mt-5">{joinMsg}</p>}

      {/* My Rooms */}
      {user && (myRooms?.items ?? []).length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Your Rooms</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myRooms!.items.map((room) => (
              <Link
                key={room.id}
                href={`/rooms/${room.slug}`}
                className="rounded-xl border border-border bg-surface p-4 hover:border-accent/40 transition-colors space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-sm">{room.name}</h3>
                    {room.visibility === 'PRIVATE' && <Lock className="h-3.5 w-3.5 text-muted" />}
                  </div>
                  <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {room.myRole}
                  </span>
                </div>
                <p className="text-xs text-muted line-clamp-2">{room.description || 'Active community room'}</p>
                <p className="text-[11px] text-muted">{room.memberCount} members</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Discover Public Rooms */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold">Discover Public Rooms</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(publicRooms?.items ?? []).map((room) => (
            <Link
              key={room.id}
              href={`/rooms/${room.slug}`}
              className="rounded-xl border border-border bg-surface p-4 hover:border-accent/40 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm">{room.name}</h3>
                <span className="inline-flex items-center gap-1 text-xs text-muted">
                  <Users className="h-3.5 w-3.5" /> {room.memberCount}
                </span>
              </div>
              <p className="text-xs text-muted line-clamp-2">{room.description || 'Public IPL prediction room'}</p>
              <p className="text-[11px] text-muted">Hosted by @{room.owner.username}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
