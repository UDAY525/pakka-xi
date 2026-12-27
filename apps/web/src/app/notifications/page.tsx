'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { formatIST, type NotificationDto, type NotificationPrefsDto } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

const PREF_LABELS: Array<{ key: keyof NotificationPrefsDto; label: string }> = [
  { key: 'notifyMatchStart', label: 'Upcoming match reminders' },
  { key: 'notifyDeadlines', label: 'Prediction deadline alerts' },
  { key: 'notifyPlayingXI', label: 'Playing XI announcements' },
  { key: 'notifyIneligible', label: 'Ineligible player swap warnings' },
  { key: 'notifySettlement', label: 'Prediction results & points settled' },
  { key: 'notifyRankChange', label: 'Leaderboard rank movements' },
  { key: 'notifyAchievements', label: 'Achievement card unlocks' },
  { key: 'notifySocial', label: 'Mentions, replies & chat pings' },
];

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;
  const [showPrefs, setShowPrefs] = useState(false);

  const { data, isLoading } = useQuery<{ unreadCount: number; items: NotificationDto[] }>({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications'),
    enabled: Boolean(user),
  });

  const { data: prefs } = useQuery<NotificationPrefsDto>({
    queryKey: ['notification-prefs'],
    queryFn: () => apiFetch('/notifications/preferences'),
    enabled: Boolean(user) && showPrefs,
  });

  async function markAllRead() {
    await apiFetch('/notifications/read', { method: 'PATCH', body: JSON.stringify({}) });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  async function markOneRead(id: string) {
    await apiFetch('/notifications/read', { method: 'PATCH', body: JSON.stringify({ id }) });
    await queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  async function togglePref(key: keyof NotificationPrefsDto, value: boolean) {
    await apiFetch('/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ [key]: value }),
    });
    await queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
  }

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <Bell className="h-8 w-8 text-muted mx-auto" />
        <h1 className="font-display text-2xl font-bold">Notifications</h1>
        <p className="text-sm text-muted">Sign in to view alerts for Playing XI, settlements, mentions, and replies.</p>
        <Link href="/login" className="inline-block rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-fg">
          Sign in
        </Link>
      </div>
    );
  }

  const items = data?.items ?? [];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Bell className="h-6 w-6 text-accent" />
            Notifications
          </h1>
          <p className="text-xs text-muted">{data?.unreadCount ?? 0} unread</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPrefs((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-accent/40"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Preferences
          </button>
          {(data?.unreadCount ?? 0) > 0 && (
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>
      </div>

      {showPrefs && prefs && (
        <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
          <h2 className="font-display font-semibold text-sm">Notification Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PREF_LABELS.map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={(e) => togglePref(item.key, e.target.checked)}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </section>
      )}

      {isLoading ? (
        <div className="h-40 rounded-xl border border-border bg-surface animate-pulse" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
          You&apos;re all caught up!
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <div
              key={n.id}
              onClick={() => !n.readAt && markOneRead(n.id)}
              className={cn(
                'rounded-xl border p-4 space-y-1 transition-colors cursor-pointer',
                n.readAt ? 'border-border bg-surface/60' : 'border-accent/40 bg-accent/5',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{n.title}</p>
                <span className="text-[11px] text-muted shrink-0">{formatIST(n.createdAt)}</span>
              </div>
              <p className="text-xs text-muted">{n.body}</p>
              {n.linkUrl && (
                <Link href={n.linkUrl} className="inline-block text-xs font-medium text-accent pt-1 hover:underline">
                  View →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
