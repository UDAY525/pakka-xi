'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface DevAccount {
  email: string;
  displayName: string;
  username: string;
  favouriteTeamCode: string;
}

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: providers } = useQuery<{ googleConfigured: boolean; devAuthEnabled: boolean }>({
    queryKey: ['auth', 'providers'],
    queryFn: () => apiFetch('/auth/providers'),
  });

  const { data: devData } = useQuery<{ enabled: boolean; accounts: DevAccount[] }>({
    queryKey: ['auth', 'dev-accounts'],
    queryFn: () => apiFetch('/auth/dev-accounts'),
  });

  async function handleDevLogin(account: DevAccount) {
    setError(null);
    setBusyEmail(account.email);
    try {
      await apiFetch('/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify(account),
      });
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      router.push('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setBusyEmail(null);
    }
  }

  return (
    <div className="max-w-md mx-auto py-10 space-y-6">
      <div className="space-y-2 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-fg font-display font-bold text-lg">
          XI
        </span>
        <h1 className="font-display text-2xl font-bold">Welcome to PakkaXI</h1>
        <p className="text-sm text-muted">
          Sign in to create private rooms, track your accuracy, and collect achievement cards.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <button
          disabled={!providers?.googleConfigured}
          onClick={() => {
            window.location.href = '/api/v1/auth/google';
          }}
          className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-border bg-surface-muted px-4 py-2.5 text-sm font-semibold hover:bg-surface transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <LogIn className="h-4 w-4" />
          <span>
            {providers?.googleConfigured
              ? 'Continue with Google'
              : 'Google OAuth (configure keys in .env)'}
          </span>
        </button>

        {devData?.enabled && (
          <div className="space-y-3 pt-3 border-t border-border">
            <div className="flex items-center gap-2 text-xs text-muted">
              <ShieldCheck className="h-4 w-4 text-accent shrink-0" />
              <span>Dev-only mock login switcher (disabled in production)</span>
            </div>
            <div className="space-y-2">
              {devData.accounts.map((acc) => (
                <button
                  key={acc.email}
                  disabled={busyEmail !== null}
                  onClick={() => handleDevLogin(acc)}
                  className="w-full flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-left hover:border-accent/50 hover:bg-surface-muted/60 transition-colors disabled:opacity-50"
                >
                  <div>
                    <p className="text-sm font-medium">{acc.displayName}</p>
                    <p className="text-xs text-muted">@{acc.username}</p>
                  </div>
                  <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {busyEmail === acc.email ? 'Signing in...' : acc.favouriteTeamCode}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-xs text-red-400 text-center">{error}</p>}
      </div>
    </div>
  );
}
