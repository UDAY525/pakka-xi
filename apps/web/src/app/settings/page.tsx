'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { IPL_TEAMS } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { useUiStore } from '@/stores/ui-store';

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: authData, isLoading } = useCurrentUser();
  const user = authData?.user ?? null;
  const { theme, setTheme } = useUiStore();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [favouriteTeamCode, setFavouriteTeamCode] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setUsername(user.username);
      setBio(user.bio ?? '');
      setFavouriteTeamCode(user.favouriteTeam?.code ?? '');
      setIsPrivate(user.isPrivate);
    }
  }, [user]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          username,
          bio,
          favouriteTeamCode: favouriteTeamCode || null,
          isPrivate,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      setStatusMsg('Profile saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' });
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    router.push('/');
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted">Manage your PakkaXI identity, privacy, and appearance.</p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl border border-border bg-surface p-5 flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-sm">Appearance</h2>
          <p className="text-xs text-muted">Dark-first default with optional clean light mode.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-border p-1 bg-surface-muted">
          {(['dark', 'light'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`px-3 py-1 rounded-md text-xs font-semibold capitalize ${
                theme === t ? 'bg-surface text-fg shadow-sm' : 'text-muted'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {isLoading ? (
        <div className="h-48 rounded-xl border border-border bg-surface animate-pulse" />
      ) : !user ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
          <p className="text-sm text-muted">Sign in to update your profile and privacy preferences.</p>
          <Link href="/login" className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg">
            Sign in
          </Link>
        </div>
      ) : (
        <>
          <form onSubmit={handleSave} className="rounded-xl border border-border bg-surface p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-muted">Display Name</label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted">Username</label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted">Favourite IPL Team</label>
              <select
                value={favouriteTeamCode}
                onChange={(e) => setFavouriteTeamCode(e.target.value)}
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
              >
                <option value="">None selected</option>
                {IPL_TEAMS.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted">Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={240}
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent"
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="rounded border-border"
              />
              <span>Private profile (only followers see bio, cards, and rooms)</span>
            </label>

            <div className="flex items-center justify-between pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              {statusMsg && <span className="text-xs text-accent">{statusMsg}</span>}
            </div>
          </form>

          <button
            onClick={handleLogout}
            className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-muted hover:text-red-400 hover:border-red-400/40"
          >
            Sign out
          </button>
        </>
      )}
    </div>
  );
}
